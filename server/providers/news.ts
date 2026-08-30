/**
 * Keyless financial news aggregation.
 *
 * FinLens previously depended entirely on NewsAPI, whose Developer plan is
 * licensed for development only and needs a key. These feeds are publisher- and
 * institution-published RSS intended for syndication, need no key, and cover
 * every market in the FinLens catalogue that has a reachable free feed, plus
 * central banks, statistical agencies, and each asset class. NewsAPI is still
 * used as an additional source when a key happens to be configured.
 *
 * Every URL in this file was fetched and parsed before being listed; feeds that
 * returned 403/404 or no items were dropped rather than shipped as dead
 * entries. Where a country has no reachable free feed at all — currently South
 * Korea and Taiwan — it is listed in `MARKETS_WITHOUT_LOCAL_FEED` so the UI can
 * say so instead of silently showing a reader nothing from their own market.
 *
 * Deliberately excluded: Google News RSS, whose terms restrict it to personal
 * feed readers rather than application use.
 */

import { readFeed, type FeedEntry } from "./rss";
import { settledValues } from "./http";

export type NewsCategory = "all" | "macro" | "geopolitics" | "central-bank" | "earnings";

/** What a feed is *about*, so an instrument can pull the right sources. */
export type AssetTag = "equity" | "fx" | "commodity" | "crypto" | "bond" | "macro";

export type RawArticle = {
  title: string;
  description: string | null;
  url: string;
  publishedAt: string;
  source: { name: string };
  /**
   * Which feed produced this. Downstream relevance filtering needs it: an
   * article from a markets-only feed is financial by construction, even when
   * its headline is in a language the keyword filter does not read.
   */
  feed?: { id: string; markets: string[]; assets: AssetTag[]; language: string };
};

type FeedSource = {
  id: string;
  url: string;
  publisher: string;
  /** Categories this feed contributes to; `all` always includes every feed. */
  categories: Exclude<NewsCategory, "all">[];
  /**
   * ISO market codes this feed reports on directly. An empty list means the
   * feed is global — relevant to every reader, tied to no single country.
   */
  markets: string[];
  /** Asset classes the feed is specifically about. */
  assets: AssetTag[];
  /** Publication language, so the UI can say when a source is not in English. */
  language: string;
};

const feed = (
  id: string,
  url: string,
  publisher: string,
  categories: Exclude<NewsCategory, "all">[],
  markets: string[],
  assets: AssetTag[],
  language = "en",
): FeedSource => ({ id, url, publisher, categories, markets, assets, language });

export const FEEDS: FeedSource[] = [
  // ------------------------------------------------------- global market wire
  feed("cnbc-top", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", "CNBC", ["macro", "geopolitics", "earnings"], [], ["equity", "macro"]),
  feed("cnbc-markets", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", "CNBC Markets", ["macro", "earnings"], ["US"], ["equity"]),
  feed("yahoo-finance", "https://finance.yahoo.com/news/rssindex", "Yahoo Finance", ["macro", "earnings"], [], ["equity", "macro"]),
  feed("marketwatch-top", "https://feeds.content.dowjones.io/public/rss/mw_topstories", "MarketWatch", ["macro", "earnings"], ["US"], ["equity", "macro"]),
  feed("marketwatch-pulse", "https://feeds.content.dowjones.io/public/rss/mw_marketpulse", "MarketWatch Market Pulse", ["macro", "earnings"], ["US"], ["equity"]),
  feed("nasdaq-markets", "https://www.nasdaq.com/feed/rssoutbound?category=Markets", "Nasdaq", ["macro", "earnings"], ["US"], ["equity"]),
  feed("seekingalpha", "https://seekingalpha.com/market_currents.xml", "Seeking Alpha", ["earnings", "macro"], ["US"], ["equity"]),
  feed("businessinsider-markets", "https://markets.businessinsider.com/rss/news", "Business Insider Markets", ["macro", "earnings"], [], ["equity"]),
  feed("ft-companies", "https://www.ft.com/companies?format=rss", "Financial Times", ["earnings", "geopolitics"], [], ["equity"]),
  feed("economist-finance", "https://www.economist.com/finance-and-economics/rss.xml", "The Economist", ["macro", "geopolitics"], [], ["macro"]),
  feed("investing-news", "https://www.investing.com/rss/news.rss", "Investing.com", ["macro", "geopolitics", "earnings"], [], ["equity", "macro"]),
  feed("investing-stock", "https://www.investing.com/rss/news_25.rss", "Investing.com Stocks", ["earnings"], [], ["equity"]),
  feed("investing-economy", "https://www.investing.com/rss/news_14.rss", "Investing.com Economy", ["macro"], [], ["macro"]),

  // ------------------------------------------ central banks and public agencies
  feed("fed-press", "https://www.federalreserve.gov/feeds/press_all.xml", "Federal Reserve", ["central-bank", "macro"], ["US"], ["macro", "bond"]),
  feed("fed-speeches", "https://www.federalreserve.gov/feeds/speeches.xml", "Federal Reserve speeches", ["central-bank"], ["US"], ["macro"]),
  feed("ecb-press", "https://www.ecb.europa.eu/rss/press.html", "European Central Bank", ["central-bank", "macro"], ["DE", "FR", "NL", "ES", "IT"], ["macro", "bond"]),
  feed("ecb-blog", "https://www.ecb.europa.eu/rss/blog.html", "ECB Blog", ["central-bank"], ["DE", "FR", "NL", "ES", "IT"], ["macro"]),
  feed("boe", "https://www.bankofengland.co.uk/rss/news", "Bank of England", ["central-bank", "macro"], ["GB"], ["macro", "bond"]),
  feed("boj", "https://www.boj.or.jp/en/rss/whatsnew.xml", "Bank of Japan", ["central-bank", "macro"], ["JP"], ["macro", "bond"]),
  feed("rba", "https://www.rba.gov.au/rss/rss-cb-media-releases.xml", "Reserve Bank of Australia", ["central-bank", "macro"], ["AU"], ["macro"]),
  feed("boc", "https://www.bankofcanada.ca/content_type/press-releases/feed/", "Bank of Canada", ["central-bank", "macro"], ["CA"], ["macro"]),
  feed("snb", "https://www.snb.ch/public/en/rss/news", "Swiss National Bank", ["central-bank", "macro"], ["CH"], ["macro", "fx"]),
  feed("snb-speeches", "https://www.snb.ch/public/en/rss/speeches", "SNB speeches", ["central-bank"], ["CH"], ["macro"]),
  feed("riksbank", "https://www.riksbank.se/en-gb/rss/press-releases/", "Sveriges Riksbank", ["central-bank", "macro"], ["SE"], ["macro"]),
  feed("sec-press", "https://www.sec.gov/news/pressreleases.rss", "US Securities and Exchange Commission", ["macro", "earnings"], ["US"], ["equity"]),
  feed("bls", "https://www.bls.gov/feed/bls_latest.rss", "US Bureau of Labor Statistics", ["macro"], ["US"], ["macro"]),
  feed("bea", "https://apps.bea.gov/rss/rss.xml", "US Bureau of Economic Analysis", ["macro"], ["US"], ["macro"]),
  feed("eia", "https://www.eia.gov/rss/todayinenergy.xml", "US Energy Information Administration", ["macro"], ["US"], ["commodity"]),

  // ------------------------------------------------------------------ Indonesia
  feed("kontan-investasi", "https://investasi.kontan.co.id/rss", "Kontan", ["macro", "earnings"], ["ID"], ["equity", "macro"], "id"),
  feed("cnbc-indonesia", "https://www.cnbcindonesia.com/market/rss", "CNBC Indonesia", ["macro", "earnings"], ["ID"], ["equity", "macro"], "id"),
  feed("detik-finance", "https://finance.detik.com/rss", "detikFinance", ["macro", "earnings"], ["ID"], ["equity", "macro"], "id"),
  feed("antara-ekonomi", "https://www.antaranews.com/rss/ekonomi.xml", "Antara", ["macro", "geopolitics"], ["ID"], ["macro"], "id"),
  feed("tempo-bisnis", "https://rss.tempo.co/bisnis", "Tempo Bisnis", ["macro", "earnings"], ["ID"], ["equity", "macro"], "id"),
  feed("katadata", "https://katadata.co.id/rss", "Katadata", ["macro"], ["ID"], ["macro"], "id"),

  // ----------------------------------------------------------------- Asia-Pacific
  feed("nikkei-asia", "https://asia.nikkei.com/rss/feed/nar", "Nikkei Asia", ["macro", "geopolitics", "earnings"], ["JP", "CN", "HK", "KR", "TW", "SG", "MY", "TH", "PH", "VN", "IN"], ["equity", "macro"]),
  feed("scmp-business", "https://www.scmp.com/rss/92/feed", "South China Morning Post", ["macro", "earnings"], ["HK", "CN"], ["equity", "macro"]),
  feed("straitstimes-business", "https://www.straitstimes.com/news/business/rss.xml", "The Straits Times", ["macro", "earnings"], ["SG"], ["equity", "macro"]),
  feed("businesstimes-sg", "https://www.businesstimes.com.sg/rss/companies-markets", "The Business Times", ["earnings", "macro"], ["SG"], ["equity"]),
  feed("malaymail-money", "https://www.malaymail.com/feed/rss/money", "Malay Mail", ["macro", "earnings"], ["MY"], ["equity", "macro"]),
  feed("bangkokpost-business", "https://www.bangkokpost.com/rss/data/business.xml", "Bangkok Post", ["macro", "earnings"], ["TH"], ["equity", "macro"]),
  feed("inquirer-business", "https://business.inquirer.net/feed", "Philippine Daily Inquirer", ["macro", "earnings"], ["PH"], ["equity", "macro"]),
  feed("vnexpress-business", "https://e.vnexpress.net/rss/business.rss", "VnExpress International", ["macro", "earnings"], ["VN"], ["equity", "macro"]),
  feed("et-markets", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", "The Economic Times", ["macro", "earnings"], ["IN"], ["equity"]),
  feed("livemint-markets", "https://www.livemint.com/rss/markets", "Mint", ["macro", "earnings"], ["IN"], ["equity"]),
  feed("business-standard", "https://www.business-standard.com/rss/markets-106.rss", "Business Standard", ["macro", "earnings"], ["IN"], ["equity"]),
  feed("abc-au-business", "https://www.abc.net.au/news/feed/51892/rss.xml", "ABC News Australia", ["macro", "earnings"], ["AU"], ["equity", "macro"]),
  feed("rnz-business", "https://www.rnz.co.nz/rss/business.xml", "RNZ", ["macro", "earnings"], ["NZ"], ["equity", "macro"]),

  // ----------------------------------------------------------------------- Europe
  feed("bbc-business", "https://feeds.bbci.co.uk/news/business/rss.xml", "BBC Business", ["macro", "geopolitics"], ["GB"], ["macro", "equity"]),
  feed("guardian-business", "https://www.theguardian.com/uk/business/rss", "The Guardian", ["macro", "geopolitics"], ["GB"], ["macro", "equity"]),
  feed("dw-business", "https://rss.dw.com/rdf/rss-en-bus", "Deutsche Welle", ["macro", "geopolitics"], ["DE"], ["macro"]),
  feed("handelsblatt", "https://www.handelsblatt.com/contentexport/feed/finanzen", "Handelsblatt", ["macro", "earnings"], ["DE"], ["equity"], "de"),
  feed("france24-business", "https://www.france24.com/en/business/rss", "France 24", ["macro", "geopolitics"], ["FR"], ["macro"]),
  feed("lesechos", "https://services.lesechos.fr/rss/les-echos-finance-marches.xml", "Les Echos", ["macro", "earnings"], ["FR"], ["equity"], "fr"),
  feed("euronews-business", "https://www.euronews.com/rss?level=theme&name=business", "Euronews", ["macro", "geopolitics"], ["DE", "FR", "NL", "ES", "IT", "PL"], ["macro"]),
  feed("nu-nl-economie", "https://www.nu.nl/rss/Economie", "NU.nl", ["macro"], ["NL"], ["macro"], "nl"),
  feed("expansion-es", "https://e00-expansion.uecdn.es/rss/portada.xml", "Expansion", ["macro", "earnings"], ["ES"], ["equity"], "es"),
  feed("elpais-economia", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada", "El Pais Economia", ["macro"], ["ES"], ["macro"], "es"),
  feed("ilsole24ore", "https://www.ilsole24ore.com/rss/economia.xml", "Il Sole 24 Ore", ["macro", "earnings"], ["IT"], ["equity"], "it"),
  feed("repubblica-economia", "https://www.repubblica.it/rss/economia/rss2.0.xml", "la Repubblica", ["macro"], ["IT"], ["macro"], "it"),
  feed("di-se", "https://www.di.se/rss", "Dagens Industri", ["macro", "earnings"], ["SE"], ["equity"], "sv"),
  feed("e24-no", "https://e24.no/rss2", "E24", ["macro", "earnings"], ["NO"], ["equity", "commodity"], "no"),
  feed("bankier-pl", "https://www.bankier.pl/rss/wiadomosci.xml", "Bankier.pl", ["macro", "earnings"], ["PL"], ["equity"], "pl"),
  feed("notesfrompoland", "https://notesfrompoland.com/feed/", "Notes from Poland", ["macro", "geopolitics"], ["PL"], ["macro"]),

  // --------------------------------------------------------------------- Americas
  feed("cbc-business", "https://www.cbc.ca/webfeed/rss/rss-business", "CBC Business", ["macro"], ["CA"], ["macro", "equity"]),
  feed("financialpost", "https://financialpost.com/feed", "Financial Post", ["macro", "earnings"], ["CA"], ["equity"]),
  feed("infomoney", "https://www.infomoney.com.br/feed/", "InfoMoney", ["macro", "earnings"], ["BR"], ["equity"], "pt"),
  feed("moneytimes-br", "https://www.moneytimes.com.br/feed/", "Money Times", ["macro", "earnings"], ["BR"], ["equity"], "pt"),
  feed("mexiconewsdaily", "https://mexiconewsdaily.com/feed/", "Mexico News Daily", ["macro"], ["MX"], ["macro"]),
  feed("df-cl", "https://www.df.cl/noticias/site/list/port/rss.xml", "Diario Financiero", ["macro", "earnings"], ["CL"], ["equity"], "es"),

  // ------------------------------------------------------- Middle East and Africa
  feed("arabnews-business", "https://www.arabnews.com/rss.xml", "Arab News", ["macro", "geopolitics"], ["SA", "AE", "QA", "EG"], ["macro", "commodity"]),
  feed("arabianbusiness", "https://www.arabianbusiness.com/feed", "Arabian Business", ["macro", "earnings"], ["AE", "SA", "QA"], ["equity", "macro"]),
  feed("hurriyet-economy", "https://www.hurriyetdailynews.com/rss/economy", "Hurriyet Daily News", ["macro"], ["TR"], ["macro", "equity"]),
  feed("news24-business", "https://feeds.capi24.com/v1/Search/articles/news24/Business/rss", "News24 Business", ["macro", "earnings"], ["ZA"], ["equity", "macro"]),
  feed("dailynewsegypt", "https://www.dailynewsegypt.com/feed/", "Daily News Egypt", ["macro"], ["EG"], ["macro"]),
  feed("ynet-business", "https://www.ynetnews.com/Integration/StoryRss3084.xml", "Ynetnews", ["macro"], ["IL"], ["macro", "equity"]),

  // ------------------------------------------------------------------ asset class
  feed("coindesk", "https://www.coindesk.com/arc/outboundfeeds/rss/", "CoinDesk", ["macro"], [], ["crypto"]),
  feed("cointelegraph", "https://cointelegraph.com/rss", "Cointelegraph", ["macro"], [], ["crypto"]),
  feed("decrypt", "https://decrypt.co/feed", "Decrypt", ["macro"], [], ["crypto"]),
  feed("bitcoinmagazine", "https://bitcoinmagazine.com/feed", "Bitcoin Magazine", ["macro"], [], ["crypto"]),
  feed("investing-crypto", "https://www.investing.com/rss/news_301.rss", "Investing.com Crypto", ["macro"], [], ["crypto"]),
  feed("oilprice", "https://oilprice.com/rss/main", "OilPrice.com", ["macro", "geopolitics"], [], ["commodity"]),
  feed("mining-com", "https://www.mining.com/feed/", "MINING.COM", ["macro"], [], ["commodity"]),
  feed("investing-commodities", "https://www.investing.com/rss/news_11.rss", "Investing.com Commodities", ["macro"], [], ["commodity"]),
  feed("investing-forex", "https://www.investing.com/rss/news_1.rss", "Investing.com Forex", ["macro"], [], ["fx"]),
];

/**
 * Markets in the catalogue with no reachable free local feed.
 *
 * These readers still get regional coverage (Nikkei Asia, SCMP), but saying so
 * is more useful than letting the panel look thin for no stated reason.
 */
export const MARKETS_WITHOUT_LOCAL_FEED = ["KR", "TW"];

const toArticle = (entry: FeedEntry, source: FeedSource): RawArticle => ({
  title: entry.title,
  description: entry.summary,
  url: entry.link,
  publishedAt: entry.publishedAt,
  source: { name: entry.publisher || source.publisher },
  feed: { id: source.id, markets: source.markets, assets: source.assets, language: source.language },
});

export type FeedSelection = {
  category?: NewsCategory;
  /** ISO market codes the reader cares about; global feeds are always kept. */
  markets?: string[];
  /** Restrict to feeds covering these asset classes. */
  assets?: AssetTag[];
  /** Hard cap, so a wide profile does not turn into a hundred HTTP requests. */
  limit?: number;
};

/**
 * Chooses which feeds to read for a request.
 *
 * Ordering matters more than it looks: the reader's own markets come first, so
 * when the cap bites it is always foreign coverage that is dropped, never the
 * reader's home market.
 */
export function selectFeeds({ category = "all", markets = [], assets = [], limit = 26 }: FeedSelection): FeedSource[] {
  const wanted = markets.map(code => code.toUpperCase());
  const byCategory = category === "all" ? FEEDS : FEEDS.filter(source => source.categories.includes(category));
  const byAsset = assets.length
    ? byCategory.filter(source => source.assets.some(tag => assets.includes(tag)))
    : byCategory;

  const local: FeedSource[] = [];
  const regional: FeedSource[] = [];
  const global: FeedSource[] = [];
  for (const source of byAsset) {
    if (!source.markets.length) global.push(source);
    else if (wanted.length && source.markets.some(code => wanted.includes(code))) {
      // A feed naming one market is that market's own press; one naming a dozen
      // is regional coverage, which is useful but shouldn't crowd out the local
      // press it sits alongside.
      (source.markets.length <= 3 ? local : regional).push(source);
    }
  }

  const ordered = wanted.length ? [...local, ...global, ...regional] : [...global, ...regional, ...local];
  return ordered.slice(0, limit);
}

/**
 * Reads every feed relevant to the selection, in parallel.
 *
 * A feed that is unreachable is dropped rather than failing the request, so the
 * news panel degrades one publisher at a time instead of going blank.
 */
export type SyndicatedNews = {
  articles: RawArticle[];
  /** How many feeds were selected for this request. */
  selected: number;
  /** How many of them actually returned at least one article. */
  answered: number;
};

export async function fetchSyndicatedNews(
  category: NewsCategory,
  options: Omit<FeedSelection, "category"> = {},
): Promise<SyndicatedNews> {
  const selected = selectFeeds({ category, ...options });
  const batches = await settledValues(
    selected.map(async source => (await readFeed(source.url, source.publisher)).map(entry => toArticle(entry, source))),
  );
  // `settledValues` drops rejected legs, so a feed that failed contributes no
  // batch at all; a feed that answered with nothing contributes an empty one.
  return {
    articles: batches.flat(),
    selected: selected.length,
    answered: batches.filter(batch => batch.length > 0).length,
  };
}

/**
 * Per-symbol headlines from Yahoo Finance's syndication feed.
 *
 * Used to attach company-specific catalysts to an instrument, which the
 * general market feeds cannot reliably provide.
 */
export async function fetchSymbolNews(symbol: string): Promise<RawArticle[]> {
  try {
    const entries = await readFeed(
      `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`,
      "Yahoo Finance",
    );
    return entries.map(entry => ({
      title: entry.title,
      description: entry.summary,
      url: entry.link,
      publishedAt: entry.publishedAt,
      source: { name: entry.publisher || "Yahoo Finance" },
      // A per-symbol feed is about that instrument by construction.
      feed: { id: "yahoo-symbol", markets: [], assets: ["equity"] as AssetTag[], language: "en" },
    }));
  } catch {
    return [];
  }
}

/**
 * Strips the parts of a URL that vary without changing the article.
 *
 * Several publishers emit the same story repeatedly with different campaign
 * parameters, which sailed straight through a raw-URL comparison: one Tempo
 * tender notice appeared seven times in a twenty-item feed.
 */
function canonicalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    parsed.search = "";
    parsed.hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return url.split(/[?#]/)[0].replace(/\/$/, "");
  }
}

/** Titles differing only in punctuation or spacing are the same headline. */
const titleKey = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Newest first, one entry per article.
 *
 * Deduplicates on both the canonical URL and the headline, because syndication
 * produces the same story under several URLs and the same URL with several
 * timestamps.
 */
export function dedupeAndSort(articles: RawArticle[]): RawArticle[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: RawArticle[] = [];

  // Newest first before deduplicating, so the copy that survives is the one
  // with the most recent timestamp rather than whichever feed answered first.
  const sorted = [...articles].sort(
    (left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime(),
  );

  for (const article of sorted) {
    if (!article.title || !article.url) continue;
    const url = canonicalUrl(article.url);
    const title = titleKey(article.title);
    if (seenUrls.has(url) || (title.length > 12 && seenTitles.has(title))) continue;
    seenUrls.add(url);
    seenTitles.add(title);
    unique.push(article);
  }
  return unique;
}

export const NEWS_SOURCE_LABELS = Array.from(new Set(FEEDS.map(source => source.publisher)));

/** Which markets have at least one dedicated feed, for the UI to report. */
export const MARKETS_WITH_LOCAL_FEED = Array.from(
  new Set(FEEDS.flatMap(source => (source.markets.length <= 3 ? source.markets : []))),
).sort();
