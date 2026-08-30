/**
 * Batch quote retrieval from Yahoo Finance.
 *
 * `/v7/finance/quote` now returns 401 to unauthenticated clients, and
 * `/v8/finance/chart` handles one symbol per request — too slow for a screener
 * over hundreds of instruments. `/v7/finance/spark` still serves batches and
 * carries the full `meta` block plus a short close series, so it backs every
 * multi-symbol surface in FinLens.
 */

import { fetchJson, settledValues } from "./http";

/** Yahoo rejects the request outright above 20 symbols. */
const MAX_SYMBOLS_PER_REQUEST = 20;

export type BatchQuote = {
  symbol: string;
  name: string | null;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string | null;
  exchange: string | null;
  instrumentType: string | null;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  /** Position within the 52-week range, 0..100. */
  rangePercentile: number | null;
  /** Recent closes for a sparkline; oldest first. */
  spark: number[];
  updatedAt: string;
};

type SparkMeta = {
  symbol?: string;
  currency?: string;
  longName?: string;
  shortName?: string;
  fullExchangeName?: string;
  exchangeName?: string;
  instrumentType?: string;
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  chartPreviousClose?: number;
  regularMarketTime?: number;
};

type SparkPayload = {
  spark?: {
    result?: Array<{
      symbol?: string;
      response?: Array<{ meta?: SparkMeta; indicators?: { quote?: Array<{ close?: Array<number | null> }> } }>;
    }>;
  };
};

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function chunk<T>(items: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let index = 0; index < items.length; index += size) output.push(items.slice(index, index + size));
  return output;
}

function toBatchQuote(symbol: string, meta: SparkMeta, closes: Array<number | null>): BatchQuote | null {
  const series = closes.flatMap(value => (num(value) === null ? [] : [value as number]));
  const price = num(meta.regularMarketPrice) ?? series.at(-1) ?? null;
  if (price === null) return null;

  // `chartPreviousClose` is the close before the requested range began. Over a
  // multi-day range the second-to-last close is the true prior session.
  const previousClose = series.length >= 2 ? series.at(-2) ?? null : num(meta.chartPreviousClose);
  const percentFromMeta = num(meta.regularMarketChangePercent);
  const change = previousClose === null ? null : price - previousClose;
  const changePercent =
    percentFromMeta ?? (change !== null && previousClose ? (change / previousClose) * 100 : null);

  const high52 = num(meta.fiftyTwoWeekHigh);
  const low52 = num(meta.fiftyTwoWeekLow);

  return {
    symbol,
    name: meta.longName ?? meta.shortName ?? null,
    price,
    previousClose,
    change,
    changePercent,
    currency: meta.currency ?? null,
    exchange: meta.fullExchangeName ?? meta.exchangeName ?? null,
    instrumentType: meta.instrumentType ?? null,
    dayHigh: num(meta.regularMarketDayHigh),
    dayLow: num(meta.regularMarketDayLow),
    volume: num(meta.regularMarketVolume),
    fiftyTwoWeekHigh: high52,
    fiftyTwoWeekLow: low52,
    rangePercentile:
      high52 !== null && low52 !== null && high52 > low52
        ? Math.min(100, Math.max(0, ((price - low52) / (high52 - low52)) * 100))
        : null,
    spark: series,
    updatedAt: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString(),
  };
}

async function fetchSparkChunk(symbols: string[], range: string, interval: string): Promise<BatchQuote[]> {
  const query = new URLSearchParams({ symbols: symbols.join(","), range, interval });
  const payload = await fetchJson<SparkPayload>(`https://query2.finance.yahoo.com/v7/finance/spark?${query}`, {
    timeoutMs: 15_000,
  });
  return (payload.spark?.result ?? []).flatMap(item => {
    const symbol = item.symbol;
    const response = item.response?.[0];
    if (!symbol || !response?.meta) return [];
    const quote = toBatchQuote(symbol, response.meta, response.indicators?.quote?.[0]?.close ?? []);
    return quote ? [quote] : [];
  });
}

/**
 * Fetches quotes for any number of symbols, chunked to Yahoo's per-request cap.
 *
 * A failed chunk is dropped rather than failing the batch, so a screener over
 * 250 instruments still renders when one chunk times out — the caller can
 * compare `length` against the requested count to report partial coverage.
 */
export async function fetchBatchQuotes(
  symbols: string[],
  { range = "5d", interval = "1d" }: { range?: string; interval?: string } = {},
): Promise<BatchQuote[]> {
  if (!symbols.length) return [];
  const chunks = chunk(symbols, MAX_SYMBOLS_PER_REQUEST);
  const batches = await settledValues(chunks.map(group => fetchSparkChunk(group, range, interval)));
  return batches.flat();
}

// ---------------------------------------------------------------------------
// Yahoo's predefined screeners. Keyless, and each returns up to 250 rows with
// ~89 fields including market cap, trailing/forward P/E, price-to-book, and
// average volume — data the spark endpoint does not carry.
// ---------------------------------------------------------------------------

export const PREDEFINED_SCREENS = [
  { id: "day_gainers", label: { id: "Penguat harian", en: "Day gainers" } },
  { id: "day_losers", label: { id: "Pelemah harian", en: "Day losers" } },
  { id: "most_actives", label: { id: "Paling aktif", en: "Most active" } },
  { id: "growth_technology_stocks", label: { id: "Teknologi bertumbuh", en: "Growth technology" } },
  { id: "undervalued_growth_stocks", label: { id: "Growth undervalued", en: "Undervalued growth" } },
  { id: "undervalued_large_caps", label: { id: "Large cap undervalued", en: "Undervalued large caps" } },
  { id: "aggressive_small_caps", label: { id: "Small cap agresif", en: "Aggressive small caps" } },
  { id: "most_shorted_stocks", label: { id: "Paling banyak di-short", en: "Most shorted" } },
] as const;

export type PredefinedScreenId = (typeof PREDEFINED_SCREENS)[number]["id"];

export type ScreenerRow = {
  symbol: string;
  name: string | null;
  price: number | null;
  changePercent: number | null;
  volume: number | null;
  averageVolume3Month: number | null;
  marketCap: number | null;
  trailingPe: number | null;
  forwardPe: number | null;
  priceToBook: number | null;
  eps: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  fiftyDayAverage: number | null;
  twoHundredDayAverage: number | null;
  currency: string | null;
  exchange: string | null;
  quoteType: string | null;
};

type PredefinedPayload = {
  finance?: { result?: Array<{ total?: number; quotes?: Array<Record<string, unknown>> }> };
};

const asNum = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const asStr = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export async function fetchPredefinedScreen(
  screenId: string,
  count = 100,
): Promise<{ rows: ScreenerRow[]; total: number }> {
  const query = new URLSearchParams({ scrIds: screenId, count: String(Math.min(count, 250)) });
  const payload = await fetchJson<PredefinedPayload>(
    `https://query2.finance.yahoo.com/v1/finance/screener/predefined/saved?${query}`,
    { timeoutMs: 15_000 },
  );
  const result = payload.finance?.result?.[0];
  if (!result?.quotes) throw new Error(`Yahoo screener returned no rows for "${screenId}"`);

  const rows = result.quotes.flatMap<ScreenerRow>(quote => {
    const symbol = asStr(quote.symbol);
    if (!symbol) return [];
    return [{
      symbol,
      name: asStr(quote.longName) ?? asStr(quote.shortName),
      price: asNum(quote.regularMarketPrice),
      changePercent: asNum(quote.regularMarketChangePercent),
      volume: asNum(quote.regularMarketVolume),
      averageVolume3Month: asNum(quote.averageDailyVolume3Month),
      marketCap: asNum(quote.marketCap),
      trailingPe: asNum(quote.trailingPE),
      forwardPe: asNum(quote.forwardPE),
      priceToBook: asNum(quote.priceToBook),
      eps: asNum(quote.epsTrailingTwelveMonths),
      fiftyTwoWeekHigh: asNum(quote.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: asNum(quote.fiftyTwoWeekLow),
      fiftyDayAverage: asNum(quote.fiftyDayAverage),
      twoHundredDayAverage: asNum(quote.twoHundredDayAverage),
      currency: asStr(quote.currency),
      exchange: asStr(quote.fullExchangeName) ?? asStr(quote.exchange),
      quoteType: asStr(quote.quoteType),
    }];
  });

  return { rows, total: result.total ?? rows.length };
}
