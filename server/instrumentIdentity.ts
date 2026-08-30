/**
 * One naming scheme for every instrument FinLens can show.
 *
 * Provider symbols are inconsistent by nature: `BBCA.JK`, `^JKSE`, `EURUSD=X`,
 * `GC=F`, `BTC-USD` all mean different kinds of thing and none of them tells a
 * reader what they are looking at. This module turns any of them into one
 * described identity — a stable id, a name a person can read, the venue and
 * currency it trades in, and the aliases a news headline is likely to use.
 *
 * ## The id
 *
 * `finlens:<asset-class>:<venue>:<code>` — lowercase, stable, and safe in a URL
 * or a database key. Examples:
 *
 *   BBCA.JK    -> finlens:equity:idx:bbca
 *   AAPL       -> finlens:equity:us:aapl
 *   ^JKSE      -> finlens:index:idx:jkse
 *   EURUSD=X   -> finlens:fx:spot:eurusd
 *   GC=F       -> finlens:commodity:futures:gc
 *   BTC-USD    -> finlens:crypto:global:btc
 *
 * The provider symbol is always kept alongside it. The id is for FinLens's own
 * identity, matching, and linking; the symbol is what goes back to a provider.
 */

import { MARKETS, type MarketEntry } from "./markets";

export type InstrumentAssetClass = "equity" | "index" | "fx" | "commodity" | "crypto" | "etf" | "bond" | "unknown";

export type InstrumentIdentity = {
  /** `finlens:<asset-class>:<venue>:<code>` */
  id: string;
  /** The provider symbol, unchanged — what requests are made with. */
  symbol: string;
  /** The ticker without venue decoration: `BBCA`, `AAPL`, `EURUSD`, `BTC`. */
  root: string;
  assetClass: InstrumentAssetClass;
  /** Reader-facing asset-class label, in both interface languages. */
  assetLabel: { id: string; en: string };
  /** Best available human name; falls back to the root when none is known. */
  displayName: string;
  /** A compact label for dense tables: "BBCA · IDX". */
  shortLabel: string;
  /** Exchange or venue name. */
  venue: string;
  /** ISO market code where it trades, when that is knowable. */
  market: string | null;
  /** Trading currency, when knowable from the symbol alone. */
  currency: string | null;
  /** For FX pairs only. */
  pair: { base: string; quote: string } | null;
  /**
   * Strings a headline might use for this instrument, lowercased. Used to link
   * news to an instrument; deliberately conservative, because a wrong link is
   * worse than no link.
   */
  aliases: string[];
  /** Everything a search box should match against. */
  searchTerms: string[];
};

const ASSET_LABEL: Record<InstrumentAssetClass, { id: string; en: string }> = {
  equity: { id: "Saham", en: "Equity" },
  index: { id: "Indeks", en: "Index" },
  fx: { id: "Valuta asing", en: "Foreign exchange" },
  commodity: { id: "Komoditas", en: "Commodity" },
  crypto: { id: "Kripto", en: "Crypto" },
  etf: { id: "ETF", en: "ETF" },
  bond: { id: "Obligasi", en: "Bond" },
  unknown: { id: "Instrumen", en: "Instrument" },
};

/** Yahoo suffix to market, built from the market catalogue so the two agree. */
const SUFFIX_TO_MARKET = new Map<string, MarketEntry>(
  MARKETS.flatMap(entry => (entry.tickerSuffix ? [[entry.tickerSuffix.toLowerCase(), entry] as const] : [])),
);

/**
 * Index symbol to the market it measures.
 *
 * An index carries no venue suffix, so the mapping has to be explicit. Built
 * from the catalogue's own benchmarks, plus the well-known US and regional
 * indices that no single catalogue entry owns.
 */
const INDEX_TO_MARKET = new Map<string, { market: string; venue: string; currency: string; name: string }>([
  ...MARKETS.flatMap(entry =>
    entry.benchmark && entry.benchmarkLabel
      ? [[entry.benchmark.toUpperCase(), { market: entry.code, venue: entry.exchange, currency: entry.currency, name: entry.benchmarkLabel }] as const]
      : [],
  ),
  ["^DJI", { market: "US", venue: "NYSE / Nasdaq", currency: "USD", name: "Dow Jones Industrial Average" }],
  ["^IXIC", { market: "US", venue: "Nasdaq", currency: "USD", name: "Nasdaq Composite" }],
  ["^NDX", { market: "US", venue: "Nasdaq", currency: "USD", name: "Nasdaq 100" }],
  ["^RUT", { market: "US", venue: "NYSE / Nasdaq", currency: "USD", name: "Russell 2000" }],
  ["^VIX", { market: "US", venue: "Cboe", currency: "USD", name: "CBOE Volatility Index" }],
  ["^STOXX50E", { market: "DE", venue: "Eurex", currency: "EUR", name: "EURO STOXX 50" }],
  ["^HSCE", { market: "HK", venue: "HKEX", currency: "HKD", name: "Hang Seng China Enterprises" }],
  ["^BSESN", { market: "IN", venue: "BSE", currency: "INR", name: "BSE SENSEX" }],
  ["^KLSE", { market: "MY", venue: "Bursa Malaysia", currency: "MYR", name: "FTSE Bursa Malaysia KLCI" }],
]);

/** Commodity futures roots. Yahoo gives no name, so the mapping is explicit. */
const FUTURES: Record<string, { name: string; currency: string; venue: string; aliases: string[] }> = {
  GC: { name: "Gold futures", currency: "USD", venue: "COMEX", aliases: ["gold", "emas", "bullion"] },
  SI: { name: "Silver futures", currency: "USD", venue: "COMEX", aliases: ["silver", "perak"] },
  HG: { name: "Copper futures", currency: "USD", venue: "COMEX", aliases: ["copper", "tembaga"] },
  PL: { name: "Platinum futures", currency: "USD", venue: "NYMEX", aliases: ["platinum"] },
  PA: { name: "Palladium futures", currency: "USD", venue: "NYMEX", aliases: ["palladium"] },
  CL: { name: "WTI crude oil futures", currency: "USD", venue: "NYMEX", aliases: ["wti", "crude oil", "minyak mentah", "oil price"] },
  BZ: { name: "Brent crude oil futures", currency: "USD", venue: "ICE", aliases: ["brent", "brent crude"] },
  NG: { name: "Natural gas futures", currency: "USD", venue: "NYMEX", aliases: ["natural gas", "gas alam"] },
  ZC: { name: "Corn futures", currency: "USD", venue: "CBOT", aliases: ["corn", "jagung"] },
  ZW: { name: "Wheat futures", currency: "USD", venue: "CBOT", aliases: ["wheat", "gandum"] },
  ZS: { name: "Soybean futures", currency: "USD", venue: "CBOT", aliases: ["soybean", "kedelai"] },
  KC: { name: "Coffee futures", currency: "USD", venue: "ICE", aliases: ["coffee", "kopi"] },
  CT: { name: "Cotton futures", currency: "USD", venue: "ICE", aliases: ["cotton", "kapas"] },
  SB: { name: "Sugar futures", currency: "USD", venue: "ICE", aliases: ["sugar", "gula"] },
  CC: { name: "Cocoa futures", currency: "USD", venue: "ICE", aliases: ["cocoa", "kakao"] },
  FCPO: { name: "Crude palm oil futures", currency: "MYR", venue: "Bursa Malaysia", aliases: ["palm oil", "cpo", "minyak sawit"] },
};

/** Crypto roots worth naming; anything else falls back to the ticker itself. */
const CRYPTO: Record<string, { name: string; aliases: string[] }> = {
  BTC: { name: "Bitcoin", aliases: ["bitcoin", "btc"] },
  ETH: { name: "Ethereum", aliases: ["ethereum", "ether", "eth"] },
  SOL: { name: "Solana", aliases: ["solana"] },
  XRP: { name: "XRP", aliases: ["ripple", "xrp"] },
  BNB: { name: "BNB", aliases: ["binance coin", "bnb"] },
  ADA: { name: "Cardano", aliases: ["cardano"] },
  DOGE: { name: "Dogecoin", aliases: ["dogecoin"] },
  AVAX: { name: "Avalanche", aliases: ["avalanche"] },
  DOT: { name: "Polkadot", aliases: ["polkadot"] },
  MATIC: { name: "Polygon", aliases: ["polygon"] },
  LINK: { name: "Chainlink", aliases: ["chainlink"] },
  TON: { name: "Toncoin", aliases: ["toncoin"] },
  USDT: { name: "Tether", aliases: ["tether", "usdt"] },
  USDC: { name: "USD Coin", aliases: ["usd coin", "usdc"] },
};

/** Currency names used when describing an FX pair in prose. */
const CURRENCY_WORDS: Record<string, string[]> = {
  USD: ["dollar", "dolar", "greenback", "us dollar"],
  EUR: ["euro"],
  JPY: ["yen"],
  GBP: ["pound", "sterling"],
  IDR: ["rupiah"],
  CNY: ["yuan", "renminbi"],
  INR: ["rupee"],
  KRW: ["won"],
  AUD: ["aussie dollar", "australian dollar"],
  CHF: ["franc"],
  SGD: ["singapore dollar"],
  MYR: ["ringgit"],
  THB: ["baht"],
  PHP: ["philippine peso"],
  VND: ["dong"],
  TRY: ["lira"],
  BRL: ["real"],
  MXN: ["mexican peso"],
  ZAR: ["rand"],
  RUB: ["ruble", "rouble"],
  CAD: ["canadian dollar", "loonie"],
  NZD: ["kiwi dollar", "new zealand dollar"],
  HKD: ["hong kong dollar"],
  TWD: ["taiwan dollar"],
  SEK: ["swedish krona"],
  NOK: ["norwegian krone"],
  DKK: ["danish krone"],
  PLN: ["zloty"],
  CZK: ["koruna"],
  HUF: ["forint"],
  SAR: ["saudi riyal"],
  AED: ["dirham"],
  QAR: ["qatari riyal"],
  EGP: ["egyptian pound"],
  ILS: ["shekel"],
  ARS: ["argentine peso"],
  CLP: ["chilean peso"],
  COP: ["colombian peso"],
  NGN: ["naira"],
};

const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * Describes any provider symbol.
 *
 * `name` is the provider's own name for the instrument when one is available;
 * passing it in produces a much better `displayName` and better news aliases,
 * but the function works without it.
 */
export function describeInstrument(symbol: string, name?: string | null): InstrumentIdentity {
  const raw = symbol.trim();
  const upper = raw.toUpperCase();

  const build = (parts: {
    assetClass: InstrumentAssetClass;
    venueKey: string;
    code: string;
    root: string;
    displayName: string;
    venue: string;
    market: string | null;
    currency: string | null;
    pair?: { base: string; quote: string } | null;
    aliases?: string[];
  }): InstrumentIdentity => {
    // The ticker is deliberately NOT an alias. Aliases are matched
    // case-insensitively, and a lowercase ticker collides with ordinary words:
    // `BUKA` matched the Indonesian verb "buka" ("opens") and filed a Pertamina
    // tender notice under Bukalapak. The ticker is matched separately, and
    // case-sensitively, in `articleRelevance`.
    const aliases = Array.from(
      new Set(
        [parts.displayName, ...(parts.aliases ?? [])]
          .filter(Boolean)
          .map(value => value.toLowerCase().trim())
          .filter(value => value.length >= 4),
      ),
    );
    return {
      id: `finlens:${parts.assetClass}:${parts.venueKey}:${parts.code}`,
      symbol: raw,
      root: parts.root,
      assetClass: parts.assetClass,
      assetLabel: ASSET_LABEL[parts.assetClass],
      displayName: parts.displayName,
      shortLabel: `${parts.root} · ${parts.venue}`,
      venue: parts.venue,
      market: parts.market,
      currency: parts.currency,
      pair: parts.pair ?? null,
      aliases,
      searchTerms: Array.from(new Set([raw, upper, parts.root, parts.displayName, parts.venue, ...aliases])),
    };
  };

  // ------------------------------------------------------------------- index
  if (upper.startsWith("^")) {
    const known = INDEX_TO_MARKET.get(upper);
    const root = upper.slice(1);
    const displayName = name?.trim() || known?.name || `${root} index`;
    return build({
      assetClass: "index",
      venueKey: known ? clean(known.market) : "global",
      code: clean(root),
      root,
      displayName,
      venue: known?.venue ?? "Index provider",
      market: known?.market ?? null,
      currency: known?.currency ?? null,
      aliases: [displayName],
    });
  }

  // ---------------------------------------------------------------------- FX
  if (upper.endsWith("=X")) {
    const body = upper.slice(0, -2);
    // Yahoo writes a USD-base pair as `IDR=X` and a cross as `EURIDR=X`.
    const base = body.length > 3 ? body.slice(0, 3) : "USD";
    const quote = body.length > 3 ? body.slice(3, 6) : body;
    const displayName = name?.trim() || `${base}/${quote}`;
    return build({
      assetClass: "fx",
      venueKey: "spot",
      code: clean(`${base}${quote}`),
      root: `${base}${quote}`,
      displayName,
      venue: "Spot FX",
      market: null,
      currency: quote,
      pair: { base, quote },
      // Only the explicit pair forms. A bare currency word like "dollar"
      // appears in nearly every FX story and would link one Canadian-dollar
      // headline to EUR/USD, GBP/USD, USD/JPY and four others at once. The
      // currency words are still used, but only when BOTH sides appear -- see
      // `articleRelevance`.
      aliases: [`${base}/${quote}`, `${base}${quote}`],
    });
  }

  // ---------------------------------------------------------------- futures
  if (upper.endsWith("=F")) {
    const root = upper.slice(0, -2).replace(/[0-9]+$/, "");
    const known = FUTURES[root];
    const displayName = name?.trim() || known?.name || `${root} futures`;
    return build({
      assetClass: "commodity",
      venueKey: "futures",
      code: clean(root),
      root,
      displayName,
      venue: known?.venue ?? "Futures exchange",
      market: null,
      currency: known?.currency ?? "USD",
      aliases: [displayName, ...(known?.aliases ?? [])],
    });
  }

  // ----------------------------------------------------------------- crypto
  const cryptoMatch = upper.match(/^([A-Z0-9]{2,10})-([A-Z]{3,4})$/);
  if (cryptoMatch) {
    const [, root, quote] = cryptoMatch;
    const known = CRYPTO[root];
    const displayName = name?.trim() || known?.name || root;
    return build({
      assetClass: "crypto",
      venueKey: "global",
      code: clean(root),
      root,
      displayName,
      venue: "Crypto aggregate",
      market: null,
      currency: quote,
      aliases: [displayName, ...(known?.aliases ?? [])],
    });
  }

  // ----------------------------------------------------------------- equity
  const dot = upper.lastIndexOf(".");
  if (dot > 0) {
    const suffix = upper.slice(dot).toLowerCase();
    const entry = SUFFIX_TO_MARKET.get(suffix);
    const root = upper.slice(0, dot);
    if (entry) {
      const displayName = name?.trim() || root;
      return build({
        assetClass: "equity",
        venueKey: clean(entry.code),
        code: clean(root),
        root,
        displayName,
        venue: entry.exchange.replace(/\s*\(.*\)$/, ""),
        market: entry.code,
        currency: entry.currency,
        aliases: [displayName, ...companyAliases(displayName)],
      });
    }
    // An unrecognised suffix is still a venue-qualified listing; keep it whole
    // rather than pretending it is a US ticker.
    const displayName = name?.trim() || root;
    return build({
      assetClass: "equity",
      venueKey: clean(suffix.slice(1)) || "other",
      code: clean(root),
      root,
      displayName,
      venue: suffix.slice(1).toUpperCase(),
      market: null,
      currency: null,
      aliases: [displayName, ...companyAliases(displayName)],
    });
  }

  // A bare ticker with no suffix is a US listing by provider convention.
  const displayName = name?.trim() || upper;
  return build({
    assetClass: "equity",
    venueKey: "us",
    code: clean(upper),
    root: upper,
    displayName,
    venue: "NYSE / Nasdaq",
    market: "US",
    currency: "USD",
    aliases: [displayName, ...companyAliases(displayName)],
  });
}

/**
 * Extra names a headline might use for a company.
 *
 * Strips the legal-form noise that appears in registry names but never in
 * prose — "PT Bank Central Asia Tbk." is written "Bank Central Asia" or "BCA".
 * Anything under four characters is discarded: short fragments match far too
 * much text to be safe.
 */
export function companyAliases(fullName: string): string[] {
  const base = fullName
    .replace(/^PT\.?\s+/i, "")
    .replace(/\b(Tbk|Inc|Corp|Corporation|Co|Ltd|Limited|PLC|N\.?V\.?|S\.?A\.?|AG|SE|GmbH|Holdings?|Group|Company|Class [A-C])\b\.?/gi, "")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const aliases = new Set<string>();
  if (base.length >= 4) aliases.add(base);

  // The leading two words are how most companies are named in a headline
  // ("Bank Central Asia" -> "Bank Central" is wrong, so only take it when the
  // full name is longer than three words).
  const words = base.split(" ");
  if (words.length > 3) aliases.add(words.slice(0, 3).join(" "));

  return Array.from(aliases).filter(alias => alias.length >= 4);
}

/**
 * Scores how strongly an article refers to an instrument.
 *
 * Returns 0 when there is no defensible link. Matching is word-boundary based
 * and case-insensitive; a bare ticker only counts when it appears in upper case
 * in the original text, because lowercase three-letter sequences appear inside
 * ordinary words constantly.
 */
export function articleRelevance(
  identity: InstrumentIdentity,
  article: { title: string; description?: string | null },
): number {
  const title = article.title ?? "";
  const body = `${title} ${article.description ?? ""}`;
  const haystack = body.toLowerCase();
  let score = 0;

  for (const alias of identity.aliases) {
    if (alias.length < 4) continue;
    if (mentions(alias, haystack, true)) score += title.toLowerCase().includes(alias) ? 3 : 2;
  }

  // A bare ticker only counts inside ticker-shaped context. Case alone is not
  // enough: `BUKA` is also the Indonesian verb "buka" ("opens"), which filed a
  // Pertamina tender notice under Bukalapak, and headline case is unreliable.
  if (identity.root.length >= 3 && tickerMentioned(identity.root, body)) score += 3;

  // An FX pair needs both sides named. "Dollar" on its own appears in nearly
  // every currency story ever written and identifies nothing.
  if (identity.pair) {
    const baseWords = [identity.pair.base.toLowerCase(), ...(CURRENCY_WORDS[identity.pair.base] ?? [])];
    const quoteWords = [identity.pair.quote.toLowerCase(), ...(CURRENCY_WORDS[identity.pair.quote] ?? [])];
    const hasBase = baseWords.some(word => mentions(word, haystack, true));
    const hasQuote = quoteWords.some(word => mentions(word, haystack, true));
    if (hasBase && hasQuote) score += 3;
  }

  return score;
}

const escapeForRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether a ticker appears as a ticker, rather than as a word that happens to
 * be spelled the same.
 *
 * Accepted forms: `(BBCA)`, `$AAPL`, `BBCA.JK`, `BBCA:IJ`, and a ticker
 * introduced by a market word ("saham BBCA", "shares of AAPL", "ticker NVDA").
 * A bare capitalised word is rejected, because plenty of tickers are ordinary
 * words in some language and headlines capitalise freely.
 */
function tickerMentioned(root: string, text: string): boolean {
  const ticker = escapeForRegExp(root);
  // Every case-sensitive occurrence of the ticker, so the context around each
  // one can be judged separately.
  const occurrences = new RegExp(`(^|[^\\p{L}\\p{N}])${ticker}([^\\p{L}\\p{N}]|$)`, "gu");

  for (let match = occurrences.exec(text); match !== null; match = occurrences.exec(text)) {
    const before = text.slice(Math.max(0, match.index - 24), match.index + match[1].length);
    const after = text.slice(match.index + match[0].length - match[2].length);

    // (BBCA) or $AAPL
    if (/[($]\s*$/.test(before)) return true;
    // BBCA.JK or BBCA:IJ
    if (/^[.:][A-Z]{1,3}\b/.test(after)) return true;
    // "saham BBCA", "shares of AAPL", "ticker NVDA" -- the introducing word is
    // matched case-insensitively because headlines capitalise it freely.
    if (/\b(saham|emiten|kode|ticker|stock|shares of|listed as)\s*$/i.test(before)) return true;
  }
  return false;
}

/**
 * Whole-word containment.
 *
 * The boundaries are Unicode letter/number classes rather than `\b`, so an
 * accented or non-Latin neighbour still counts as a word boundary.
 */
function mentions(needle: string, text: string, caseInsensitive: boolean): boolean {
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escapeForRegExp(needle)}([^\\p{L}\\p{N}]|$)`,
    caseInsensitive ? "iu" : "u",
  );
  return pattern.test(text);
}

/** The canonical id for a symbol, without building the whole description. */
export const instrumentIdOf = (symbol: string): string => describeInstrument(symbol).id;
