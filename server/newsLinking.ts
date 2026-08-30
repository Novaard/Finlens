/**
 * Linking headlines to instruments, markets, and topics.
 *
 * The previous linker was an eight-entry lookup table — Apple, Microsoft,
 * Nvidia, Tesla, bitcoin, gold, EUR/USD, USD/JPY — which meant an article about
 * Bank Central Asia or the rupiah was attached to nothing at all. This scores
 * every article against the whole FinLens universe instead, using the identity
 * aliases in `instrumentIdentity`.
 *
 * The bias is deliberately toward *not* linking. A wrong link sends a reader to
 * the wrong instrument and quietly corrupts their reasoning, which is worse than
 * an article carrying no tags.
 */

import { articleRelevance, describeInstrument, type InstrumentIdentity } from "./instrumentIdentity";
import { UNIVERSE } from "./instrumentUniverse";
import { MARKETS } from "./markets";

export type InstrumentLink = {
  /** Canonical FinLens id — `finlens:equity:idx:bbca`. */
  id: string;
  symbol: string;
  name: string;
  assetClass: string;
  /** Higher means a stronger textual match, not a stronger market impact. */
  score: number;
};

/** Identities for the curated universe, built once. */
const IDENTITIES: InstrumentIdentity[] = UNIVERSE.map(entry => describeInstrument(entry.symbol, entry.name));

/**
 * Country and market words a headline uses, mapped to ISO codes.
 *
 * Kept to unambiguous terms. "Turkey" is a bird as often as a country in
 * English text, so the demonym and the market name carry the weight instead.
 */
const MARKET_WORDS: Record<string, string[]> = {
  ID: ["indonesia", "indonesian", "jakarta", "rupiah", "ihsg", "idx composite", "bank indonesia"],
  SG: ["singapore", "singaporean", "straits times", "monetary authority of singapore"],
  MY: ["malaysia", "malaysian", "kuala lumpur", "ringgit", "bursa malaysia"],
  TH: ["thailand", "thai baht", "bangkok", "bank of thailand"],
  PH: ["philippines", "philippine", "manila", "bangko sentral"],
  VN: ["vietnam", "vietnamese", "hanoi", "ho chi minh"],
  JP: ["japan", "japanese", "tokyo", "nikkei", "bank of japan", "yen"],
  HK: ["hong kong", "hang seng", "hkex"],
  CN: ["china", "chinese", "beijing", "shanghai", "shenzhen", "yuan", "renminbi", "pboc"],
  KR: ["south korea", "korean", "seoul", "kospi", "bank of korea"],
  TW: ["taiwan", "taiwanese", "taipei", "taiex"],
  IN: ["india", "indian", "mumbai", "sensex", "nifty", "reserve bank of india", "rupee"],
  AU: ["australia", "australian", "sydney", "asx", "reserve bank of australia"],
  NZ: ["new zealand", "wellington", "nzx"],
  GB: ["united kingdom", "britain", "british", "london", "ftse", "bank of england", "sterling"],
  DE: ["germany", "german", "frankfurt", "dax", "bundesbank", "european central bank", "euro area", "eurozone"],
  FR: ["france", "french", "paris", "cac 40", "european central bank", "euro area", "eurozone"],
  NL: ["netherlands", "dutch", "amsterdam", "euronext", "european central bank", "euro area", "eurozone"],
  ES: ["spain", "spanish", "madrid", "ibex", "european central bank", "euro area", "eurozone"],
  IT: ["italy", "italian", "milan", "ftse mib", "european central bank", "euro area", "eurozone"],
  CH: ["switzerland", "swiss", "zurich", "swiss national bank"],
  SE: ["sweden", "swedish", "stockholm", "riksbank"],
  NO: ["norway", "norwegian", "oslo", "norges bank"],
  PL: ["poland", "polish", "warsaw", "zloty"],
  US: ["united states", "american", "washington", "wall street", "federal reserve", "s&p 500", "nasdaq", "dow jones", "treasury"],
  CA: ["canada", "canadian", "toronto", "bank of canada"],
  BR: ["brazil", "brazilian", "sao paulo", "ibovespa", "banco central do brasil"],
  MX: ["mexico", "mexican", "banxico"],
  AR: ["argentina", "argentine", "buenos aires", "merval"],
  CL: ["chile", "chilean", "santiago"],
  SA: ["saudi arabia", "saudi", "riyadh", "tadawul", "aramco"],
  AE: ["united arab emirates", "emirati", "dubai", "abu dhabi"],
  QA: ["qatar", "qatari", "doha"],
  TR: ["turkiye", "turkish", "istanbul", "borsa istanbul", "turkish lira"],
  ZA: ["south africa", "south african", "johannesburg", "rand"],
  EG: ["egypt", "egyptian", "cairo"],
  IL: ["israel", "israeli", "tel aviv", "shekel"],
};

/** Topics a reader can filter by; each is a small, high-precision vocabulary. */
const TOPIC_WORDS: Record<string, string[]> = {
  "interest-rates": ["interest rate", "rate cut", "rate hike", "policy rate", "suku bunga", "monetary policy", "fomc", "basis points"],
  inflation: ["inflation", "cpi", "consumer price", "inflasi", "deflation", "price index"],
  employment: ["unemployment", "payrolls", "jobless", "labour market", "labor market", "ketenagakerjaan"],
  growth: ["gdp", "growth forecast", "recession", "pertumbuhan ekonomi", "economic growth"],
  earnings: ["earnings", "quarterly results", "profit", "revenue", "guidance", "laba", "pendapatan", "kinerja keuangan", "kuartal", "semester i", "semester ii", "rugi"],
  dividends: ["dividend", "dividen", "buyback", "share repurchase", "pembelian kembali saham"],
  "mergers-acquisitions": ["acquisition", "merger", "takeover", "akuisisi", "buyout"],
  ipo: ["ipo", "initial public offering", "listing debut", "penawaran umum perdana", "pencatatan perdana"],
  regulation: ["regulator", "regulation", "sanction", "antitrust", "investigation", "regulasi", "otoritas jasa keuangan", "ojk", "bapepam", "sanksi"],
  commodities: ["oil price", "crude", "opec", "gold price", "copper", "harga minyak", "harga emas", "emas", "batu bara", "coal", "nickel", "nikel", "komoditas", "commodity"],
  crypto: ["bitcoin", "ethereum", "crypto", "blockchain", "stablecoin", "kripto"],
  currency: ["exchange rate", "currency", "devaluation", "nilai tukar", "kurs", "forex", "valas", "rupiah melemah", "rupiah menguat"],
  "trade-tariffs": ["tariff", "trade war", "export ban", "import", "tarif", "perdagangan"],
  energy: ["energy", "electricity", "renewable", "lng", "energi", "listrik", "ebt", "pltu"],
  "supply-chain": ["supply chain", "shipping", "freight", "rantai pasok", "logistics"],
};

/**
 * Financial relevance, across languages.
 *
 * The previous test was English-only, which silently dropped almost everything
 * from the Indonesian, Spanish, German, French, Italian, Dutch, Polish,
 * Swedish, Norwegian, and Portuguese feeds.
 *
 * Two vocabularies, because they need different matching. Stems may appear
 * inside a longer word ("econom" in "economy", "economic", "ekonomi"), while
 * short common words must match whole: "euro" inside "Europe" and "bank" inside
 * "power bank" are exactly the false positives this filter exists to prevent.
 */
const FINANCIAL_STEMS =
  /(econom|ekonomi|inflasi|inflation|inflaci|inflazione|monetar|finance|financ|finans|finanz|financi|invest|earnings|revenue|dividend|deviden|bursa|bours|bolsa|borsa|saham|obligasi|obbligazioni|anleihe|treasur|recession|resesi|tariff|sanction|sanksi|geopolit|valuation|valuasi|equity|ekuitas|likuiditas|liquidity|kapitalisasi|capitalisation|capitalization)/i;

const FINANCIAL_WORDS = [
  // English
  // "bank" alone is excluded: it matches "power bank" and every other product
  // name. The financial senses are covered by the inflected and compound forms.
  "banks", "banking", "central bank", "market", "markets", "stock", "stocks", "share", "shares",
  "profit", "profits", "loss", "losses", "trade", "trading", "currency", "currencies",
  "dollar", "euro", "yen", "yuan", "pound", "sterling", "oil", "gold", "crude", "crypto",
  "bitcoin", "gdp", "bond", "bonds", "rate", "rates", "yield", "yields", "fund", "funds",
  "debt", "tax", "taxes", "budget", "deficit", "exports", "imports",
  // Indonesian and Malay
  "pasar", "laba", "rugi", "pendapatan", "utang", "kurs", "rupiah", "ringgit", "emas",
  "minyak", "pajak", "anggaran", "modal", "kripto", "perdagangan", "harga",
  // Spanish and Portuguese
  "mercado", "mercados", "acciones", "beneficio", "empresa", "empresas", "deuda", "juros",
  // German and Dutch
  "markt", "markten", "aktie", "aktien", "gewinn", "umsatz", "zinsen", "beurs", "koers",
  // French and Italian
  "marche", "marches", "bourse", "action", "actions", "taux", "benefice", "mercato",
  "azioni", "utile", "tasso",
  // Nordic and Polish
  "marknad", "marked", "rynek", "gielda", "aksje", "kurs",
];

/**
 * Whole-word membership, built once.
 *
 * Word boundaries use Unicode classes rather than `\b`, so an accented
 * neighbour still counts as a boundary.
 */
const FINANCIAL_WORD_PATTERN = new RegExp(
  `(^|[^\\p{L}\\p{N}])(${FINANCIAL_WORDS.join("|")})([^\\p{L}\\p{N}]|$)`,
  "iu",
);

export function isFinanciallyRelevant(text: string, feedAssets?: string[]): boolean {
  // A feed that only publishes markets or macro coverage is relevant by
  // construction -- no keyword test beats the publisher's own scoping.
  if (feedAssets && feedAssets.length > 0) return true;
  return FINANCIAL_STEMS.test(text) || FINANCIAL_WORD_PATTERN.test(text);
}

/**
 * Instruments an article is about.
 *
 * `minScore` of 3 means at least one full-name or capitalised-ticker match; two
 * weak partial matches will not qualify on their own.
 */
export function linkInstruments(
  article: { title: string; description?: string | null },
  { limit = 6, minScore = 3 }: { limit?: number; minScore?: number } = {},
): InstrumentLink[] {
  const scored: InstrumentLink[] = [];
  for (const identity of IDENTITIES) {
    const score = articleRelevance(identity, article);
    if (score >= minScore) {
      scored.push({
        id: identity.id,
        symbol: identity.symbol,
        name: identity.displayName,
        assetClass: identity.assetClass,
        score,
      });
    }
  }
  return scored.sort((left, right) => right.score - left.score).slice(0, limit);
}

/** ISO market codes an article concerns, from its own text and its feed. */
export function linkMarkets(
  article: { title: string; description?: string | null },
  feedMarkets: string[] = [],
): string[] {
  const haystack = `${article.title} ${article.description ?? ""}`.toLowerCase();
  const found = new Set<string>(feedMarkets.map(code => code.toUpperCase()));
  for (const [code, words] of Object.entries(MARKET_WORDS)) {
    if (words.some(word => haystack.includes(word))) found.add(code);
  }
  return Array.from(found);
}

/** Topic tags an article carries. */
export function linkTopics(article: { title: string; description?: string | null }): string[] {
  const haystack = `${article.title} ${article.description ?? ""}`.toLowerCase();
  return Object.entries(TOPIC_WORDS)
    .filter(([, words]) => words.some(word => haystack.includes(word)))
    .map(([topic]) => topic);
}

/**
 * Ranks an article for a reader.
 *
 * Relevance here means "relevant to *this* reader", so their own markets weigh
 * heaviest — a rupiah story matters more to a Jakarta reader than a broadly
 * important Wall Street story does, and the ordering should say so.
 */
export function readerRelevance(
  links: { instruments: InstrumentLink[]; markets: string[]; topics: string[] },
  readerMarkets: string[] = [],
): number {
  const wanted = readerMarkets.map(code => code.toUpperCase());
  let score = 50;
  if (links.instruments.length) score += Math.min(20, links.instruments.length * 7);
  if (links.topics.length) score += Math.min(10, links.topics.length * 4);
  // The reader's home market is the first entry, so it counts for more.
  const homeHit = wanted.length > 0 && links.markets.includes(wanted[0]);
  const otherHit = links.markets.some(code => wanted.slice(1).includes(code));
  if (homeHit) score += 20;
  else if (otherHit) score += 10;
  return Math.max(0, Math.min(100, score));
}

/** Every market code the linker can recognise, for the UI's filter list. */
export const LINKABLE_MARKETS = MARKETS.map(entry => entry.code).filter(code => code in MARKET_WORDS);

/** Every topic tag, for the UI's filter list. */
/**
 * Reader-facing labels for the topic vocabulary.
 *
 * The UI used to title-case the slug, which produced English in an
 * Indonesian-first interface and mangled acronyms -- "Ipo" for IPO and
 * "Mergers Acquisitions" for what is normally written M&A.
 */
export const NEWS_TOPIC_LABELS: Record<string, { id: string; en: string }> = {
  "interest-rates": { id: "Suku bunga", en: "Interest rates" },
  inflation: { id: "Inflasi", en: "Inflation" },
  employment: { id: "Ketenagakerjaan", en: "Employment" },
  growth: { id: "Pertumbuhan", en: "Growth" },
  earnings: { id: "Laba emiten", en: "Earnings" },
  dividends: { id: "Dividen", en: "Dividends" },
  "mergers-acquisitions": { id: "Merger & akuisisi", en: "M&A" },
  ipo: { id: "IPO", en: "IPO" },
  regulation: { id: "Regulasi", en: "Regulation" },
  commodities: { id: "Komoditas", en: "Commodities" },
  crypto: { id: "Kripto", en: "Crypto" },
  currency: { id: "Mata uang", en: "Currency" },
  "trade-tariffs": { id: "Perdagangan & tarif", en: "Trade & tariffs" },
  energy: { id: "Energi", en: "Energy" },
  "supply-chain": { id: "Rantai pasok", en: "Supply chain" },
};

export const NEWS_TOPICS = Object.keys(TOPIC_WORDS);
