/**
 * The reader's own markets.
 *
 * FinLens asks which country the reader is in and which other countries they
 * follow, then builds this snapshot from that answer: each market's benchmark,
 * the exchange session in the reader's terms, and the rate between that
 * market's currency and the US dollar.
 *
 * Everything numeric here comes from a provider. Where a market has no free
 * index quote, the entry is returned with an explicit reason rather than being
 * dropped — a reader in Doha should still see their country listed and be told
 * plainly what FinLens cannot source.
 */

import { cached } from "./cache";
import { getFxRates, getQuote } from "./marketData";
import { MARKETS, marketOf, type MarketEntry } from "./markets";

export type MarketSessionState = "open" | "closed" | "weekend";

export type MarketSession = {
  state: MarketSessionState;
  /** Local exchange time when this snapshot was taken, e.g. "14:32". */
  localTime: string;
  localDate: string;
  /** Minutes until the next open, or until the close when already open. */
  minutesToChange: number | null;
  /**
   * Session windows are the exchange's normal hours. FinLens has no free
   * holiday calendar, so a market can read "open" on a public holiday.
   */
  caveat: string;
};

const MINUTES = (hhmm: string) => {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Reads wall-clock time and weekday inside an exchange's own time zone. */
function localClock(timeZone: string, now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const field = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  const hour = Number(field("hour")) % 24;
  const minute = Number(field("minute"));
  return {
    weekday: field("weekday"),
    date: `${field("year")}-${field("month")}-${field("day")}`,
    time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutes: hour * 60 + minute,
  };
}

export function sessionStateOf(entry: MarketEntry, now = new Date()): MarketSession {
  const clock = localClock(entry.timeZone, now);
  const caveat =
    "Normal exchange hours. FinLens has no free public-holiday calendar, so a market may show as open on a holiday.";

  // Most exchanges in this catalogue trade Monday–Friday. The Gulf exchanges
  // trade Sunday–Thursday, which is a real difference, not a rounding error.
  const gulfWeek = entry.code === "SA" || entry.code === "QA" || entry.code === "AE" || entry.code === "EG";
  const weekend = gulfWeek
    ? clock.weekday === "Fri" || clock.weekday === "Sat"
    : clock.weekday === "Sat" || clock.weekday === "Sun";
  if (weekend) {
    return { state: "weekend", localTime: clock.time, localDate: clock.date, minutesToChange: null, caveat };
  }

  const open = MINUTES(entry.session.open);
  const close = MINUTES(entry.session.close);
  const isOpen = clock.minutes >= open && clock.minutes < close;
  return {
    state: isOpen ? "open" : "closed",
    localTime: clock.time,
    localDate: clock.date,
    minutesToChange: isOpen ? close - clock.minutes : clock.minutes < open ? open - clock.minutes : null,
    caveat,
  };
}

export type MarketProfileEntry = {
  market: MarketEntry;
  session: MarketSession;
  benchmark: {
    symbol: string;
    label: string;
    price: number | null;
    changePercent: number | null;
    /** The exchange's currency, which FinLens knows from the catalogue. */
    currency: string;
    unavailable: string | null;
  } | null;
  /** How many units of the local currency one US dollar buys, or null. */
  usdRate: number | null;
  notes: string[];
};

/**
 * Builds the reader's market board.
 *
 * The home market comes first; the rest keep the order the reader chose them
 * in, because that ordering is their own priority, not ours to re-sort.
 */
export async function getMarketProfileSnapshot(codes: string[]) {
  const wanted = Array.from(new Set(codes.map(code => code.trim().toUpperCase()).filter(Boolean))).slice(0, 12);
  const entries = wanted.flatMap(code => {
    const entry = marketOf(code);
    return entry ? [entry] : [];
  });
  if (!entries.length) throw new Error("No recognised markets were selected");

  return cached(`markets:profile:v1:${entries.map(entry => entry.code).join(",")}`, "yahoo-finance", 3 * 60_000, async () => {
    const fx = await getFxRates("USD").catch(() => null);
    const now = new Date();

    const markets = await Promise.all(
      entries.map(async (entry): Promise<MarketProfileEntry> => {
        const notes: string[] = [];
        let benchmark: MarketProfileEntry["benchmark"] = null;

        if (!entry.benchmark || !entry.benchmarkLabel) {
          notes.push(
            `No free provider quotes a ${entry.name.en} benchmark index. Individual ${entry.exchange} listings may still be searchable.`,
          );
        } else {
          try {
            const quote = await getQuote(entry.benchmark);
            benchmark = {
              symbol: entry.benchmark,
              label: entry.benchmarkLabel,
              price: quote.price,
              changePercent: quote.changePercent,
              // Some index feeds return a blank currency. The exchange's own
              // currency is the reliable answer, so it wins over the provider's
              // "USD" default rather than mislabelling a local index.
              currency: entry.currency,
              unavailable: null,
            };
          } catch {
            benchmark = {
              symbol: entry.benchmark,
              label: entry.benchmarkLabel,
              price: null,
              changePercent: null,
              currency: entry.currency,
              unavailable: "Index price unavailable on this refresh",
            };
          }
        }

        const usdRate = entry.currency === "USD" ? 1 : (fx?.rates?.[entry.currency] ?? null);
        if (usdRate === null) {
          notes.push(`No free FX provider publishes a USD/${entry.currency} rate, so amounts stay in ${entry.currency}.`);
        }

        return { market: entry, session: sessionStateOf(entry, now), benchmark, usdRate, notes };
      }),
    );

    return {
      markets,
      fx: fx ? { updatedAt: fx.updatedAt, source: fx.source } : null,
      updatedAt: new Date().toISOString(),
      source: "Yahoo Finance index quotes; FX from the FinLens keyless FX chain",
    };
  });
}

/** The full catalogue, for the country picker. Metadata only — no requests. */
export function listMarkets() {
  return {
    markets: MARKETS.map(entry => ({
      code: entry.code,
      name: entry.name,
      region: entry.region,
      currency: entry.currency,
      exchange: entry.exchange,
      timeZone: entry.timeZone,
      session: entry.session,
      benchmark: entry.benchmark,
      benchmarkLabel: entry.benchmarkLabel,
      tickerSuffix: entry.tickerSuffix,
      /** False where FinLens cannot source an index from a free provider. */
      benchmarkAvailable: entry.benchmark !== null,
    })),
    source: "FinLens market catalogue",
  };
}
