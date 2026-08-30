import { ENV } from "./_core/env";
import { cached } from "./cache";
import { getCachedValue, setCachedValue } from "./db";
import { fetchFxRates } from "./providers/fx";
import { settledValues } from "./providers/http";
import { dedupeAndSort, fetchSyndicatedNews, MARKETS_WITHOUT_LOCAL_FEED, selectFeeds, type AssetTag, type NewsCategory, type RawArticle } from "./providers/news";
import { buildFundamentalMatrix } from "./analytics/derivedMetrics";
import { isFinanciallyRelevant, linkInstruments, linkMarkets, linkTopics, readerRelevance, type InstrumentLink } from "./newsLinking";
import { annualGrowth, deriveRatios, fetchSecFundamentals } from "./providers/sec";
import { fetchGlobalMacro } from "./providers/worldBank";
import { fetchYahooFundamentals, type YahooFundamentals } from "./providers/yahooFundamentals";
import { buildTechnicalSnapshot, Candle } from "./technical";

export type MarketQuote = {
  symbol: string;
  name: string;
  price: number;
  change: number | null;
  changePercent: number | null;
  currency: string;
  marketState: string;
  updatedAt: string;
  /** Session and range context from the provider; null when the provider omits it. */
  previousClose: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  exchange: string | null;
  instrumentType: string | null;
  /** Where in the 52-week range the price sits, 0..100; null when the range is unavailable. */
  rangePercentile: number | null;
};

export type MarketNews = {
  title: string;
  description: string | null;
  source: string;
  url: string;
  publishedAt: string;
  category: "macro" | "geopolitics" | "central-bank" | "earnings";
  sentiment: "positive" | "negative" | "neutral";
  relevance: number;
  /** Provider symbols, kept for existing callers and deep links. */
  linkedSymbols: string[];
  /** Full instrument links, each carrying the canonical FinLens id. */
  linkedInstruments: InstrumentLink[];
  /** ISO market codes the story concerns. */
  markets: string[];
  /** Topic tags: interest-rates, earnings, commodities, and so on. */
  topics: string[];
  /** Publication language of the source feed, when known. */
  language: string | null;
  whyItMatters: string;
};

type NewsSourceArticle = {
  title?: string;
  description?: string | null;
  url?: string;
  publishedAt?: string;
  source?: { name?: string };
  /** Present on syndicated articles; absent on NewsAPI ones. */
  feed?: { id: string; markets: string[]; assets: AssetTag[]; language: string };
};
export type NewsFeed = {
  items: MarketNews[];
  refreshedAt: string;
  sources?: string[];
  /** What FinLens actually read, and which markets it has no local feed for. */
  coverage?: { feedsRead: number; feedsSelected?: number; marketsWithoutLocalFeed: string[] };
  /** The ordering these items were returned in. */
  sort?: NewsSort;
};
export type MacroMetric = { id: string; label: string; unit: string; date: string; current: number; change1m: number | null; change1y: number | null; description: string };
export type MacroSnapshot = { updatedAt: string; metrics: MacroMetric[]; regime: { label: { id: string; en: string }; tone: "calm" | "watch" | "stress"; explanation: { id: string; en: string } }; sources: string[] };

type YahooChart = {
  chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[]; indicators?: { quote?: Array<{ open?: number[]; high?: number[]; low?: number[]; close?: number[]; volume?: number[] }> } }> };
};

type YahooQuoteResponse = { quoteResponse?: { result?: Array<{ symbol?: string; regularMarketPrice?: number; regularMarketPreviousClose?: number; currency?: string; marketState?: string; longName?: string; shortName?: string }> } };

const asNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const asString = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;

// Several free providers reject requests that do not look like a browser.
// Yahoo Finance in particular answers 429 "Edge: Too Many Requests" to every
// endpoint when no User-Agent is sent, which silently blanks the whole app.
const BROWSER_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export async function textRequest(url: string, headers: Record<string, string> = {}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": BROWSER_USER_AGENT, "Accept-Language": "en-US,en;q=0.9", ...headers },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Upstream request failed (${response.status})`);
    return response.text();
  } finally { clearTimeout(timer); }
}

async function jsonRequest<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": BROWSER_USER_AGENT, "Accept-Language": "en-US,en;q=0.9", ...headers },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Upstream request failed (${response.status})`);
    return response.json() as Promise<T>;
  } finally { clearTimeout(timer); }
}

async function yahooRequest<T>(path: string): Promise<T> {
  try { return await jsonRequest<T>(`https://query1.finance.yahoo.com${path}`); }
  catch { return jsonRequest<T>(`https://query2.finance.yahoo.com${path}`); }
}

async function getAlphaIdxQuote(symbol: string): Promise<MarketQuote | null> {
  if (!ENV.alphaVantageApiKey) return null;
  try {
    const payload = await jsonRequest<{ "Global Quote"?: Record<string, string> }>(`https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`);
    const quote = payload["Global Quote"] ?? {}; const price = Number(quote["05. price"]); const prior = Number(quote["08. previous close"]); const change = Number(quote["09. change"]); const changePercent = Number((quote["10. change percent"] ?? "").replace("%", ""));
    if (!Number.isFinite(price)) return null;
    const high = Number(quote["03. high"]); const low = Number(quote["04. low"]); const volume = Number(quote["06. volume"]);
    return {
      symbol: quote["01. symbol"] || symbol, name: symbol, price,
      change: Number.isFinite(change) ? change : Number.isFinite(prior) ? price - prior : null,
      changePercent: Number.isFinite(changePercent) ? changePercent : Number.isFinite(prior) && prior !== 0 ? ((price - prior) / prior) * 100 : null,
      currency: "IDR", marketState: "DELAYED", updatedAt: new Date().toISOString(),
      previousClose: Number.isFinite(prior) ? prior : null,
      dayHigh: Number.isFinite(high) ? high : null,
      dayLow: Number.isFinite(low) ? low : null,
      volume: Number.isFinite(volume) ? volume : null,
      fiftyTwoWeekHigh: null, fiftyTwoWeekLow: null,
      exchange: "IDX", instrumentType: "EQUITY", rangePercentile: null,
    };
  } catch { return null; }
}

async function getAlphaIdxCandles(symbol: string): Promise<Candle[]> {
  if (!ENV.alphaVantageApiKey) throw new Error("Alpha Vantage is not configured");
  const payload = await jsonRequest<{ "Time Series (Daily)"?: Record<string, Record<string, string>> }>(`https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=full&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`);
  const rows = payload["Time Series (Daily)"]; if (!rows) throw new Error("Alpha Vantage returned no daily IDX candles");
  return Object.entries(rows).flatMap(([date, values]) => { const open = Number(values["1. open"]), high = Number(values["2. high"]), low = Number(values["3. low"]), close = Number(values["4. close"]), volume = Number(values["5. volume"]); if (![open, high, low, close].every(Number.isFinite)) return []; return [{ timestamp: new Date(`${date}T00:00:00Z`).getTime(), open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 }]; }).sort((left, right) => left.timestamp - right.timestamp);
}


export async function getYahooCandles(symbol: string, range = "1mo", interval = "1d"): Promise<Candle[]> {
  return cached(`market:candles:v2:${symbol}:${range}:${interval}`, "market-data", 5 * 60_000, async () => {
    if (symbol.endsWith(".JK") && interval !== "1m" && interval !== "5m" && interval !== "30m") {
      try {
        const alphaCandles = await getAlphaIdxCandles(symbol);
        if (alphaCandles.length) return alphaCandles;
      } catch {
        // Free-tier IDX coverage can be incomplete or rate-limited. Continue to the secondary provider.
      }
    }
    const payload = await yahooRequest<YahooChart>(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&events=history`);
    const result = payload.chart?.result?.[0];
    const quote = result?.indicators?.quote?.[0];
    if (!result?.timestamp || !quote?.close) throw new Error("Yahoo Finance returned no chart data");
    return result.timestamp.flatMap((timestamp, index) => {
      const close = asNumber(quote.close?.[index]);
      if (close === null) return [];
      const open = asNumber(quote.open?.[index]) ?? close;
      const high = asNumber(quote.high?.[index]) ?? Math.max(open, close);
      const low = asNumber(quote.low?.[index]) ?? Math.min(open, close);
      return [{ timestamp: timestamp * 1000, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close, volume: asNumber(quote.volume?.[index]) ?? 0 }];
    });
  });
}

export async function getQuote(symbol: string): Promise<MarketQuote> {
  return cached(`yahoo:quote:v3:${symbol}`, "yahoo-finance", 60_000, async () => {
    if (symbol.endsWith(".JK")) { const alphaQuote = await getAlphaIdxQuote(symbol); if (alphaQuote) return alphaQuote; }
    // Yahoo's /v7/finance/quote now answers 401 for unauthenticated clients, so the
    // chart endpoint's `meta` block is the only quote surface that still works.
    const payload = await yahooRequest<YahooChart>(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d&events=history`);
    const result = payload.chart?.result?.[0];
    const meta = result?.meta ?? {};
    const chartClose = result?.indicators?.quote?.[0]?.close ?? [];
    const validCloses = chartClose.map(asNumber).filter((value): value is number => value !== null);
    const price = asNumber(meta.regularMarketPrice) ?? validCloses.at(-1) ?? null;
    // `meta.previousClose` is absent on this endpoint and `chartPreviousClose` is the
    // close before the *range* started, so the prior daily close comes from the series.
    const priorClose = validCloses.at(-2) ?? asNumber(meta.chartPreviousClose) ?? null;
    if (price === null) throw new Error("Yahoo Finance returned no quote");
    const change = priorClose === null ? null : price - priorClose;
    const high52 = asNumber(meta.fiftyTwoWeekHigh);
    const low52 = asNumber(meta.fiftyTwoWeekLow);
    return {
      symbol: asString(meta.symbol, symbol),
      name: asString(meta.longName, asString(meta.shortName, symbol)),
      price,
      change,
      changePercent: change === null || priorClose === null || priorClose === 0 ? null : (change / priorClose) * 100,
      currency: asString(meta.currency, "USD"),
      marketState: asString(meta.marketState, "UNKNOWN"),
      updatedAt: new Date().toISOString(),
      previousClose: priorClose,
      dayHigh: asNumber(meta.regularMarketDayHigh),
      dayLow: asNumber(meta.regularMarketDayLow),
      volume: asNumber(meta.regularMarketVolume),
      fiftyTwoWeekHigh: high52,
      fiftyTwoWeekLow: low52,
      exchange: asString(meta.fullExchangeName, asString(meta.exchangeName, "")) || null,
      instrumentType: asString(meta.instrumentType, "") || null,
      rangePercentile: high52 !== null && low52 !== null && high52 > low52 ? Math.min(100, Math.max(0, ((price - low52) / (high52 - low52)) * 100)) : null,
    };
  });
}

export async function getTechnical(symbol: string, range = "6mo", interval = "1d") {
  const candles = await getYahooCandles(symbol, range, interval);
  return { candles, analysis: buildTechnicalSnapshot(candles), computedAt: new Date().toISOString() };
}

/**
 * Shapes a Yahoo fundamentals payload into the contract the client renders.
 *
 * Used for every non-US issuer, where Yahoo is the only free source with
 * company financials — Indonesian, Japanese, and European listings all arrive
 * through here.
 */
function buildFromYahoo(symbol: string, yahoo: YahooFundamentals) {
  const latest = yahoo.annual[0];
  // The prior period is what every year-on-year derivation compares against.
  const previous = yahoo.annual[1] ?? null;
  const equity = latest?.shareholderEquity ?? null;
  return {
    symbol: yahoo.symbol,
    name: yahoo.name ?? symbol,
    currency: yahoo.currency,
    sector: yahoo.sector,
    industry: yahoo.industry,
    country: yahoo.country,
    employees: yahoo.employees,
    summary: yahoo.summary,
    website: yahoo.website,
    marketCap: yahoo.marketCap,
    pe: yahoo.trailingPe,
    forwardPe: yahoo.forwardPe,
    priceToBook: yahoo.priceToBook,
    eps: yahoo.eps,
    beta: yahoo.beta,
    dividendYield: yahoo.dividendYield,
    analystTargetPrice: yahoo.targetMeanPrice,
    recommendationKey: yahoo.recommendationKey,
    numberOfAnalystOpinions: yahoo.numberOfAnalystOpinions,
    fiscalYearEnd: latest?.end ?? null,
    // Already in percent units: `yahooFundamentals.ts` normalises at the parser.
    profitMargin: yahoo.profitMargin,
    operatingMargin: yahoo.operatingMargin,
    returnOnEquity: yahoo.returnOnEquity,
    revenueGrowthYoY: yahoo.revenueGrowth,
    annual: {
      fiscalDateEnding: latest?.end ?? null,
      revenue: latest?.revenue ?? yahoo.totalRevenue,
      revenueGrowthYoY: yahoo.revenueGrowth,
      grossProfit: latest?.grossProfit ?? null,
      operatingIncome: latest?.operatingIncome ?? null,
      netIncome: latest?.netIncome ?? null,
      operatingCashFlow: latest?.operatingCashFlow ?? null,
      capitalExpenditures: latest?.capitalExpenditures ?? null,
      freeCashFlow: latest?.freeCashFlow ?? yahoo.freeCashFlow,
      cash: latest?.cash ?? yahoo.totalCash,
      totalDebt: latest?.totalDebt ?? yahoo.totalDebt,
      totalAssets: latest?.totalAssets ?? null,
      totalLiabilities: latest?.totalLiabilities ?? null,
      shareholderEquity: equity,
      // Yahoo's own debtToEquity is a percentage; convert it to a ratio so it
      // matches the SEC path, which divides liabilities by equity directly.
      debtToEquity:
        latest?.totalLiabilities !== null && latest?.totalLiabilities !== undefined && equity !== null && equity > 0
          ? latest.totalLiabilities / equity
          : yahoo.debtToEquity === null
            ? null
            : yahoo.debtToEquity / 100,
    },
    history: { annual: yahoo.annual, quarterly: [] as unknown[] },
    periodIsQuarterly: false,
    /**
     * Every ratio FinLens can state, reported or computed.
     *
     * Providers leave different holes for different issuers, so the matrix
     * fills what it can from the statement lines and marks each figure with
     * where it came from.
     */
    matrix: buildFundamentalMatrix({
      currency: yahoo.currency,
      price: yahoo.price,
      sharesOutstanding: yahoo.sharesOutstanding,
      marketCap: yahoo.marketCap,
      revenue: latest?.revenue ?? yahoo.totalRevenue,
      previousRevenue: previous?.revenue ?? null,
      grossProfit: latest?.grossProfit ?? null,
      operatingIncome: latest?.operatingIncome ?? null,
      netIncome: latest?.netIncome ?? null,
      previousNetIncome: previous?.netIncome ?? null,
      interestExpense: latest?.interestExpense ?? null,
      depreciationAmortisation: latest?.depreciationAmortisation ?? null,
      ebitda: latest?.ebitda ?? null,
      taxExpense: latest?.taxExpense ?? null,
      pretaxIncome: latest?.pretaxIncome ?? null,
      totalAssets: latest?.totalAssets ?? null,
      previousTotalAssets: previous?.totalAssets ?? null,
      totalLiabilities: latest?.totalLiabilities ?? null,
      shareholderEquity: equity,
      cash: latest?.cash ?? yahoo.totalCash,
      totalDebt: latest?.totalDebt ?? yahoo.totalDebt,
      currentAssets: latest?.currentAssets ?? null,
      currentLiabilities: latest?.currentLiabilities ?? null,
      inventory: latest?.inventory ?? null,
      receivables: latest?.receivables ?? null,
      operatingCashFlow: latest?.operatingCashFlow ?? null,
      capitalExpenditures: latest?.capitalExpenditures ?? null,
      freeCashFlow: latest?.freeCashFlow ?? yahoo.freeCashFlow,
      dividendsPaid: latest?.dividendsPaid ?? null,
      reported: {
        pe: yahoo.trailingPe,
        forwardPe: yahoo.forwardPe,
        priceToBook: yahoo.priceToBook,
        priceToSales: yahoo.priceToSales,
        eps: yahoo.eps,
        beta: yahoo.beta,
        dividendYield: yahoo.dividendYield,
        profitMargin: yahoo.profitMargin,
        operatingMargin: yahoo.operatingMargin,
        returnOnEquity: yahoo.returnOnEquity,
        returnOnAssets: yahoo.returnOnAssets,
        debtToEquity: yahoo.debtToEquity === null ? null : yahoo.debtToEquity / 100,
        currentRatio: yahoo.currentRatio,
        quickRatio: yahoo.quickRatio,
        revenueGrowthYoY: yahoo.revenueGrowth,
        earningsGrowthYoY: yahoo.earningsGrowth,
      },
    }),
    sourceAsOf: yahoo.sourceAsOf,
    source: yahoo.source,
  };
}

/**
 * Company fundamentals.
 *
 * SEC EDGAR is tried first for US-listed issuers: it is official filing data,
 * needs no key, and has no daily quota — unlike Alpha Vantage's free tier,
 * which allows 25 requests per day. Alpha Vantage still covers non-US symbols
 * and supplies the profile fields SEC does not publish (sector, industry, beta,
 * market cap, analyst target).
 */
export async function getFundamentals(symbol: string) {
  return cached(`fundamentals:v10:${symbol}`, "sec-edgar", 12 * 60 * 60_000, async () => {
    const sec = await fetchSecFundamentals(symbol).catch(error => {
      console.warn(`[Fundamentals] SEC lookup failed for ${symbol}:`, error instanceof Error ? error.message : error);
      return null;
    });

    // Yahoo covers fundamentals for every market it lists, so it fills the
    // profile fields SEC does not publish and carries non-US issuers entirely.
    const yahoo = await fetchYahooFundamentals(symbol).catch(error => {
      console.warn(`[Fundamentals] Yahoo lookup failed for ${symbol}:`, error instanceof Error ? error.message : error);
      return null;
    });

    // Neither primary source had anything: fall back to Alpha Vantage, which
    // still covers a few symbols the others miss, before declaring it absent.
    if (!sec && !yahoo) {
      const full = await getAlphaVantageFundamentals(symbol).catch(() => null);
      if (full) return full;
      throw new Error(
        "No fundamental data is published for this symbol by SEC EDGAR, Yahoo Finance, or Alpha Vantage. " +
          "Indices, currency pairs, and futures have no company financials by nature.",
      );
    }

    // Yahoo alone: a non-US issuer such as BBCA.JK or 7203.T.
    if (!sec) return buildFromYahoo(symbol, yahoo!);

    // Fall back to the newest quarterly period when a registrant has filed no
    // annual report yet, so a recently reorganised or newly listed company
    // still shows its reported figures instead of an empty panel.
    const latest = sec.annual[0] ?? sec.quarterly[0];
    const usingQuarterly = !sec.annual.length && Boolean(sec.quarterly.length);
    const ratios = deriveRatios(latest);
    const growth = annualGrowth(sec.annual);
    const overview = yahoo;

    return {
      symbol: sec.symbol,
      name: sec.name,
      currency: sec.currency,
      // Profile fields come from Alpha Vantage when a key is configured.
      sector: yahoo?.sector ?? null,
      industry: yahoo?.industry ?? null,
      country: yahoo?.country ?? null,
      employees: yahoo?.employees ?? null,
      summary: yahoo?.summary ?? null,
      website: yahoo?.website ?? null,
      marketCap: yahoo?.marketCap ?? null,
      pe: yahoo?.trailingPe ?? null,
      forwardPe: yahoo?.forwardPe ?? null,
      priceToBook: yahoo?.priceToBook ?? null,
      dividendYield: yahoo?.dividendYield ?? null,
      recommendationKey: yahoo?.recommendationKey ?? null,
      numberOfAnalystOpinions: yahoo?.numberOfAnalystOpinions ?? null,
      eps: latest?.eps ?? yahoo?.eps ?? null,
      beta: yahoo?.beta ?? null,
      analystTargetPrice: yahoo?.targetMeanPrice ?? null,
      fiscalYearEnd: latest?.end ?? null,
      // Percentages, in percent units, matching every other provider path.
      profitMargin: ratios.netMargin,
      operatingMargin: ratios.operatingMargin,
      returnOnEquity: ratios.returnOnEquity,
      returnOnAssets: ratios.returnOnAssets,
      revenueGrowthYoY: growth.revenue,
      annual: {
        fiscalDateEnding: latest?.end ?? null,
        revenue: latest?.revenue ?? null,
        revenueGrowthYoY: growth.revenue,
        grossProfit: latest?.grossProfit ?? null,
        operatingIncome: latest?.operatingIncome ?? null,
        netIncome: latest?.netIncome ?? null,
        operatingCashFlow: latest?.operatingCashFlow ?? null,
        capitalExpenditures: latest?.capitalExpenditures ?? null,
        freeCashFlow: latest?.freeCashFlow ?? null,
        cash: latest?.cash ?? null,
        totalDebt: latest?.longTermDebt ?? null,
        totalAssets: latest?.totalAssets ?? null,
        totalLiabilities: latest?.totalLiabilities ?? null,
        shareholderEquity: latest?.shareholderEquity ?? null,
        debtToEquity: ratios.debtToEquity,
      },
      /**
       * Every ratio FinLens can state for this issuer.
       *
       * SEC EDGAR publishes statement lines and no ratios at all, so almost
       * everything here is a FinLens calculation over filed figures, with the
       * profile numbers Yahoo supplies filling the market-price side.
       */
      matrix: buildFundamentalMatrix({
        currency: sec.currency,
        price: yahoo?.price ?? null,
        sharesOutstanding: yahoo?.sharesOutstanding ?? null,
        marketCap: yahoo?.marketCap ?? null,
        revenue: latest?.revenue ?? null,
        previousRevenue: sec.annual[1]?.revenue ?? null,
        grossProfit: latest?.grossProfit ?? null,
        operatingIncome: latest?.operatingIncome ?? null,
        netIncome: latest?.netIncome ?? null,
        previousNetIncome: sec.annual[1]?.netIncome ?? null,
        totalAssets: latest?.totalAssets ?? null,
        previousTotalAssets: sec.annual[1]?.totalAssets ?? null,
        totalLiabilities: latest?.totalLiabilities ?? null,
        shareholderEquity: latest?.shareholderEquity ?? null,
        cash: latest?.cash ?? null,
        totalDebt: latest?.longTermDebt ?? null,
        operatingCashFlow: latest?.operatingCashFlow ?? null,
        capitalExpenditures: latest?.capitalExpenditures ?? null,
        freeCashFlow: latest?.freeCashFlow ?? null,
        reported: {
          pe: yahoo?.trailingPe ?? null,
          forwardPe: yahoo?.forwardPe ?? null,
          priceToBook: yahoo?.priceToBook ?? null,
          priceToSales: yahoo?.priceToSales ?? null,
          eps: latest?.eps ?? yahoo?.eps ?? null,
          beta: yahoo?.beta ?? null,
          dividendYield: yahoo?.dividendYield ?? null,
          quickRatio: yahoo?.quickRatio ?? null,
          currentRatio: yahoo?.currentRatio ?? null,
        },
      }),
      /** Full reported history, which the Alpha Vantage path cannot provide. */
      history: { annual: sec.annual, quarterly: sec.quarterly },
      /** True when the headline figures come from a quarter, not a full year. */
      periodIsQuarterly: usingQuarterly,
      sourceAsOf: sec.sourceAsOf ?? new Date().toISOString(),
      source: sec.source,
    };
  });
}

async function getAlphaVantageFundamentals(symbol: string) {
  return cached(`alpha:fundamentals:v4:${symbol}`, "alpha-vantage", 12 * 60 * 60_000, async () => {
    if (!ENV.alphaVantageApiKey) throw new Error("Alpha Vantage is not configured");
    const endpoint = (fn: string) => `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`;
    const waitForAlpha = () => new Promise(resolve => setTimeout(resolve, 350));
    const overview = await jsonRequest<Record<string, string>>(endpoint("OVERVIEW"));
    await waitForAlpha();
    const incomeStatement = await jsonRequest<{ annualReports?: Array<Record<string, string>>; Note?: string; Information?: string }>(endpoint("INCOME_STATEMENT"));
    await waitForAlpha();
    const balanceSheet = await jsonRequest<{ annualReports?: Array<Record<string, string>>; Note?: string; Information?: string }>(endpoint("BALANCE_SHEET"));
    await waitForAlpha();
    const cashFlow = await jsonRequest<{ annualReports?: Array<Record<string, string>>; Note?: string; Information?: string }>(endpoint("CASH_FLOW"));
    if (overview.Note || overview.Information || overview["Error Message"]) throw new Error("Alpha Vantage fundamental data is unavailable");
    // A 200 with no Symbol means the ticker has no company behind it — an index,
    // an FX pair, a future. Without this guard an all-null object was cached and
    // then rendered as a company with every field blank.
    if (!overview.Symbol || !overview.Name) throw new Error("Alpha Vantage has no company profile for this symbol");
    if (incomeStatement.Note || incomeStatement.Information || balanceSheet.Note || balanceSheet.Information || cashFlow.Note || cashFlow.Information) throw new Error("Alpha Vantage statements are temporarily unavailable");
    const latestIncome = incomeStatement.annualReports?.[0] ?? {};
    const previousIncome = incomeStatement.annualReports?.[1] ?? {};
    const latestBalance = balanceSheet.annualReports?.[0] ?? {};
    const latestCashFlow = cashFlow.annualReports?.[0] ?? {};
    const numberFrom = (record: Record<string, string>, field: string) => {
      const value = Number(record[field]);
      return Number.isFinite(value) ? value : null;
    };
    const revenue = numberFrom(latestIncome, "totalRevenue");
    const previousRevenue = numberFrom(previousIncome, "totalRevenue");
    const operatingCashFlow = numberFrom(latestCashFlow, "operatingCashflow");
    const capex = numberFrom(latestCashFlow, "capitalExpenditures");
    // Absent components must not sum to a confident zero: an issuer with no
    // reported debt lines is unknown, not debt-free.
    const shortTermDebt = numberFrom(latestBalance, "shortLongTermDebtTotal");
    const longTermDebt = numberFrom(latestBalance, "longTermDebt");
    const totalDebt =
      shortTermDebt === null && longTermDebt === null ? null : (shortTermDebt ?? 0) + (longTermDebt ?? 0);
    /** Alpha Vantage returns fractions as strings; FinLens speaks percentages. */
    const percentFrom = (field: string) => {
      const value = Number(overview[field]);
      return Number.isFinite(value) ? value * 100 : null;
    };
    const cash = numberFrom(latestBalance, "cashAndCashEquivalentsAtCarryingValue");
    return {
      symbol,
      name: overview.Name ?? symbol,
      sector: overview.Sector ?? null,
      industry: overview.Industry ?? null,
      marketCap: overview.MarketCapitalization ?? null,
      pe: overview.PERatio ?? null,
      eps: overview.EPS ?? null,
      revenueTTM: overview.RevenueTTM ?? null,
      revenueGrowthYoY: percentFrom("QuarterlyRevenueGrowthYOY"),
      earningsGrowthYoY: percentFrom("QuarterlyEarningsGrowthYOY"),
      profitMargin: percentFrom("ProfitMargin"),
      operatingMargin: percentFrom("OperatingMarginTTM"),
      returnOnEquity: percentFrom("ReturnOnEquityTTM"),
      beta: overview.Beta ?? null,
      analystTargetPrice: overview.AnalystTargetPrice ?? null,
      fiscalYearEnd: overview.FiscalYearEnd ?? null,
      annual: {
        fiscalDateEnding: latestIncome.fiscalDateEnding ?? null,
        revenue,
        revenueGrowthYoY: revenue !== null && previousRevenue && previousRevenue !== 0 ? ((revenue / previousRevenue) - 1) * 100 : null,
        grossProfit: numberFrom(latestIncome, "grossProfit"),
        operatingIncome: numberFrom(latestIncome, "operatingIncome"),
        netIncome: numberFrom(latestIncome, "netIncome"),
        operatingCashFlow,
        capitalExpenditures: capex,
        freeCashFlow: operatingCashFlow !== null && capex !== null ? operatingCashFlow - Math.abs(capex) : null,
        cash,
        totalDebt: totalDebt || null,
        totalAssets: numberFrom(latestBalance, "totalAssets"),
        totalLiabilities: numberFrom(latestBalance, "totalLiabilities"),
        shareholderEquity: numberFrom(latestBalance, "totalShareholderEquity"),
        debtToEquity: totalDebt && numberFrom(latestBalance, "totalShareholderEquity") ? totalDebt / (numberFrom(latestBalance, "totalShareholderEquity") as number) : null,
      },
      sourceAsOf: new Date().toISOString(),
    };
  });
}

export async function getPeerComparison(symbols: string[]) {
  const normalized = Array.from(new Set(symbols.map(symbol => symbol.trim().toUpperCase()).filter(Boolean))).slice(0, 5);
  if (normalized.length < 2) throw new Error("Choose at least two peer symbols");
  return cached(`alpha:peers:v4:${normalized.join(",")}`, "alpha-vantage", 12 * 60 * 60_000, async () => {
    if (!ENV.alphaVantageApiKey) throw new Error("Alpha Vantage is not configured");
    const peers = [] as Array<{ symbol: string; name: string; currency: string | null; sector: string | null; industry: string | null; marketCap: number | null; pe: number | null; profitMargin: number | null; returnOnEquity: number | null; revenueGrowthYoY: number | null; beta: number | null; sourceAsOf: string; unavailable: boolean; status: string | null }>;
    for (const symbol of normalized) {
      try {
        const overview = await jsonRequest<Record<string, string>>(`https://www.alphavantage.co/query?function=OVERVIEW&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`);
        if (overview.Note || overview.Information || overview["Error Message"]) throw new Error("Provider response unavailable");
        const numeric = (field: string) => {
          const value = Number(overview[field]);
          return Number.isFinite(value) ? value : null;
        };
        const asPercent = (field: string) => { const value = numeric(field); return value === null ? null : value * 100; };
        peers.push({ symbol, name: overview.Name ?? symbol, currency: overview.Currency ?? null, sector: overview.Sector ?? null, industry: overview.Industry ?? null, marketCap: numeric("MarketCapitalization"), pe: numeric("PERatio"), profitMargin: asPercent("ProfitMargin"), returnOnEquity: asPercent("ReturnOnEquityTTM"), revenueGrowthYoY: asPercent("QuarterlyRevenueGrowthYOY"), beta: numeric("Beta"), sourceAsOf: new Date().toISOString(), unavailable: false, status: null });
      } catch {
        peers.push({ symbol, name: symbol, currency: null, sector: null, industry: null, marketCap: null, pe: null, profitMargin: null, returnOnEquity: null, revenueGrowthYoY: null, beta: null, sourceAsOf: new Date().toISOString(), unavailable: true, status: "Free-provider data unavailable on this refresh" });
      }
      await new Promise(resolve => setTimeout(resolve, 800));
    }
    return { peers, updatedAt: new Date().toISOString(), source: "Alpha Vantage company overview" };
  });
}

type FredObservation = { date?: string; value?: string };
type FredPayload = { observations?: FredObservation[] };

const macroDefinitions = [
  { id: "CPIAUCSL", label: "CPI (all urban consumers)", unit: "index", description: "Indeks harga konsumen AS; perubahan YoY membantu membaca tekanan harga." },
  { id: "UNRATE", label: "Unemployment rate", unit: "%", description: "Persentase pengangguran AS; naik tajam dapat mengindikasikan pelemahan pasar tenaga kerja." },
  { id: "FEDFUNDS", label: "Federal funds rate", unit: "%", description: "Suku bunga kebijakan efektif AS; menjadi konteks biaya modal dan kondisi likuiditas." },
  { id: "DGS10", label: "10-year Treasury yield", unit: "%", description: "Yield Treasury AS 10 tahun; referensi tingkat diskonto dan kondisi obligasi." },
  { id: "T10Y2Y", label: "10Y–2Y Treasury spread", unit: "% pts", description: "Selisih yield 10 tahun dan 2 tahun; digunakan sebagai konteks bentuk kurva yield." },
] as const;

async function getFredObservations(seriesId: string) {
  if (!ENV.fredApiKey) throw new Error("FRED API is not configured");
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(ENV.fredApiKey)}&file_type=json&sort_order=desc&limit=400`;
  const payload = await jsonRequest<FredPayload>(url);
  return (payload.observations ?? []).flatMap(observation => {
    const value = Number(observation.value);
    return observation.date && Number.isFinite(value) ? [{ date: observation.date, value }] : [];
  }).reverse();
}

function buildMacroMetric(definition: typeof macroDefinitions[number], observations: Array<{ date: string; value: number }>): MacroMetric {
  const latest = observations.at(-1);
  if (!latest) throw new Error(`FRED returned no usable observations for ${definition.id}`);
  const prior = observations.at(-2)?.value ?? null;
  const annualOffset = definition.id === "DGS10" || definition.id === "T10Y2Y" ? 252 : 12;
  const yearAgo = observations.at(-annualOffset - 1)?.value ?? null;
  const change1m = prior === null ? null : latest.value - prior;
  const change1y = yearAgo === null || yearAgo === 0 ? null : definition.id === "CPIAUCSL" ? ((latest.value / yearAgo) - 1) * 100 : latest.value - yearAgo;
  return { ...definition, date: latest.date, current: latest.value, change1m, change1y };
}

export async function getMacroSnapshot(): Promise<MacroSnapshot> {
  return cached("fred:macro:v2", "fred", 6 * 60 * 60_000, async () => {
    const metrics = await Promise.all(macroDefinitions.map(async definition => buildMacroMetric(definition, await getFredObservations(definition.id))));
    const byId = Object.fromEntries(metrics.map(metric => [metric.id, metric]));
    const inflation = byId.CPIAUCSL?.change1y ?? null;
    const policyRate = byId.FEDFUNDS?.current ?? null;
    const unemployment = byId.UNRATE?.current ?? null;
    const stress = (inflation !== null && inflation >= 3 && policyRate !== null && policyRate >= 4) || (unemployment !== null && unemployment >= 5);
    const watch = (inflation !== null && inflation >= 2.5) || (policyRate !== null && policyRate >= 3) || (unemployment !== null && unemployment >= 4.5);
    // Both halves in both languages. The label used to be English and the
    // explanation Indonesian, so every reader got a mixed-language card.
    const regime = stress
      ? {
          label: { id: "Sensitivitas makro meningkat", en: "Elevated macro sensitivity" },
          tone: "stress" as const,
          explanation: {
            id: "Kombinasi inflasi, suku bunga, atau pengangguran berada pada ambang sensitivitas yang telah ditentukan. Pantau rilis berikutnya dan perubahan lintas-aset.",
            en: "Inflation, the policy rate, or unemployment sits at the predefined sensitivity threshold. Watch the next releases and cross-asset moves.",
          },
        }
      : watch
        ? {
            label: { id: "Pemantauan makro", en: "Macro watch" },
            tone: "watch" as const,
            explanation: {
              id: "Setidaknya satu indikator makro berada pada zona yang memerlukan pemantauan. Baca perubahan bersama yield, FX, dan aset berisiko.",
              en: "At least one macro indicator sits in a zone that warrants monitoring. Read the change alongside yields, FX, and risk assets.",
            },
          }
        : {
            label: { id: "Kondisi makro relatif stabil", en: "Macro conditions broadly stable" },
            tone: "calm" as const,
            explanation: {
              id: "Indikator terpilih belum melewati ambang heuristik yang digunakan laporan ini. Ini bukan prediksi kondisi berikutnya.",
              en: "The selected indicators have not crossed the heuristic thresholds this brief uses. That is not a prediction of what comes next.",
            },
          };
    return { updatedAt: new Date().toISOString(), metrics, regime, sources: ["FRED / Federal Reserve Bank of St. Louis"] };
  });
}

type EarningsEvent = { symbol: string; name: string; reportDate: string; fiscalDateEnding: string | null; estimate: string | null; currency: string | null };

/**
 * Cross-country macro snapshot from the World Bank.
 *
 * Complements the FRED snapshot, which covers the United States only. World
 * Bank series are annual and lag, so they describe structural conditions rather
 * than this month's reading — the UI labels them accordingly.
 */
export async function getGlobalMacroSnapshot() {
  return cached("worldbank:macro:v1", "world-bank", 24 * 60 * 60_000, () => fetchGlobalMacro());
}

export async function getEarningsCalendar(): Promise<{ events: EarningsEvent[]; updatedAt: string; source: string }> {
  return cached("alpha:earnings-calendar:v1", "alpha-vantage", 12 * 60 * 60_000, async () => {
    if (!ENV.alphaVantageApiKey) throw new Error("Alpha Vantage is not configured");
    const response = await fetch(`https://www.alphavantage.co/query?function=EARNINGS_CALENDAR&horizon=3month&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`);
    if (!response.ok) throw new Error(`Alpha Vantage earnings calendar failed (${response.status})`);
    const csv = await response.text();
    if (csv.includes("Information") || csv.includes("Note")) throw new Error("Alpha Vantage earnings calendar is unavailable");
    const [headerLine, ...lines] = csv.trim().split(/\r?\n/);
    const headers = headerLine.split(",");
    const indexOf = (field: string) => headers.indexOf(field);
    const events = lines.slice(0, 30).flatMap(line => {
      const values = line.split(",");
      const symbol = values[indexOf("symbol")]?.trim();
      const reportDate = values[indexOf("reportDate")]?.trim();
      return symbol && reportDate ? [{ symbol, name: values[indexOf("name")]?.trim() || symbol, reportDate, fiscalDateEnding: values[indexOf("fiscalDateEnding")]?.trim() || null, estimate: values[indexOf("estimate")]?.trim() || null, currency: values[indexOf("currency")]?.trim() || null }] : [];
    });
    return { events, updatedAt: new Date().toISOString(), source: "Alpha Vantage earnings calendar" };
  });
}

type FredReleaseDate = { release_id?: number; release_name?: string; date?: string };
type InstrumentEarnings = { fiscalDateEnding: string | null; reportedDate: string | null; reportedEPS: string | null; estimatedEPS: string | null; surprise: string | null; surprisePercentage: string | null };

export async function getInstrumentEarnings(symbol: string): Promise<{ upcoming: EarningsEvent | null; recent: InstrumentEarnings[]; updatedAt: string; source: string }> {
  return cached(`alpha:earnings:${symbol}`, "alpha-vantage", 12 * 60 * 60_000, async () => {
    if (!ENV.alphaVantageApiKey) throw new Error("Alpha Vantage is not configured");
    const payload = await jsonRequest<{ annualEarnings?: Array<Record<string, string>>; quarterlyEarnings?: Array<Record<string, string>>; Note?: string; Information?: string }>(`https://www.alphavantage.co/query?function=EARNINGS&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(ENV.alphaVantageApiKey)}`);
    if (payload.Note || payload.Information) throw new Error("Alpha Vantage earnings history is unavailable");
    const calendar = await getEarningsCalendar().catch(() => ({ events: [], updatedAt: new Date().toISOString(), source: "Alpha Vantage earnings calendar unavailable" }));
    const recent = (payload.quarterlyEarnings ?? []).slice(0, 4).map(item => ({ fiscalDateEnding: item.fiscalDateEnding ?? null, reportedDate: item.reportedDate ?? null, reportedEPS: item.reportedEPS ?? null, estimatedEPS: item.estimatedEPS ?? null, surprise: item.surprise ?? null, surprisePercentage: item.surprisePercentage ?? null }));
    return { upcoming: calendar.events.find(event => event.symbol === symbol) ?? null, recent, updatedAt: new Date().toISOString(), source: "Alpha Vantage earnings history and calendar" };
  });
}

type FredReleaseDatesPayload = { release_dates?: FredReleaseDate[] };
type EconomicEvent = { id: number; title: string; date: string; category: "inflation" | "labor" | "growth" | "rates" | "macro"; impact: string };

function economicEventContext(title: string): Pick<EconomicEvent, "category" | "impact"> {
  const value = title.toLowerCase();
  if (/(consumer price|cpi|inflation|producer price)/.test(value)) return { category: "inflation", impact: "Rilis inflasi dapat mengubah ekspektasi suku bunga, yield obligasi, USD, valuasi growth, dan sentimen emas." };
  if (/(employment|labor|unemployment|payroll|jobs)/.test(value)) return { category: "labor", impact: "Rilis tenaga kerja dapat mengubah pandangan atas pertumbuhan, kebijakan moneter, yield, dan aset berisiko." };
  if (/(gross domestic product|gdp|national income|retail sales|industrial production)/.test(value)) return { category: "growth", impact: "Data pertumbuhan dapat memengaruhi ekspektasi laba, siklus ekonomi, komoditas, dan indeks saham." };
  if (/(interest rate|monetary|federal reserve|treasury)/.test(value)) return { category: "rates", impact: "Rilis terkait suku bunga dan Treasury dapat memengaruhi biaya modal, FX, obligasi, dan multiple valuasi." };
  return { category: "macro", impact: "Rilis makro dapat memperbarui ekspektasi pertumbuhan, inflasi, atau kebijakan dan perlu dibaca bersama perubahan lintas-aset." };
}

export async function getEconomicCalendar(): Promise<{ events: EconomicEvent[]; updatedAt: string; source: string }> {
  return cached("fred:economic-calendar:v1", "fred", 12 * 60 * 60_000, async () => {
    if (!ENV.fredApiKey) throw new Error("FRED API is not configured");
    const url = `https://api.stlouisfed.org/fred/releases/dates?api_key=${encodeURIComponent(ENV.fredApiKey)}&file_type=json&include_release_dates_with_no_data=true&limit=100`;
    const payload = await jsonRequest<FredReleaseDatesPayload>(url);
    const now = new Date().toISOString().slice(0, 10);
    const horizon = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
    const events = (payload.release_dates ?? []).flatMap(item => {
      const title = item.release_name?.trim();
      if (!title || !item.date || item.date < now || item.date > horizon || item.release_id === undefined) return [];
      return [{ id: item.release_id, title, date: item.date, ...economicEventContext(title) }];
    }).slice(0, 20);
    return { events, updatedAt: new Date().toISOString(), source: "FRED release calendar" };
  });
}

/** Regime shown when FRED is unconfigured, so the brief degrades instead of failing. */
const UNAVAILABLE_MACRO: MacroSnapshot = {
  updatedAt: new Date(0).toISOString(),
  metrics: [],
  regime: {
    label: { id: "Indikator makro tidak tersedia", en: "Macro indicators unavailable" },
    tone: "watch",
    explanation: {
      id: "Snapshot makro memerlukan kunci FRED. Bagian harga, berita, dan kalender pada laporan ini tetap bersumber dan dapat digunakan.",
      en: "The macro snapshot needs a FRED key. The price, news, and calendar sections of this brief remain sourced and usable.",
    },
  },
  sources: [],
};

export async function getSummaryReport() {
  // Every leg degrades independently: the brief aggregates four providers, and
  // one unconfigured source must not blank the entire report.
  const [dashboard, macro, calendar, economicCalendar] = await Promise.all([
    getDashboardSnapshot(),
    getMacroSnapshot().catch(() => UNAVAILABLE_MACRO),
    getEarningsCalendar().catch(() => ({ events: [], updatedAt: new Date().toISOString(), source: "Alpha Vantage earnings calendar unavailable" })),
    getEconomicCalendar().catch(() => ({ events: [], updatedAt: new Date().toISOString(), source: "FRED release calendar unavailable" })),
  ]);
  const change = (symbol: string) => dashboard.quotes.find(quote => quote.symbol === symbol)?.changePercent ?? null;
  const assetMoves = [
    { label: "US equities", symbol: "^GSPC", change: change("^GSPC"), explanation: { id: "S&P 500 dipakai sebagai referensi luas saham Amerika Serikat.", en: "The S&P 500 stands in for broad US equities." } },
    { label: "Technology equities", symbol: "^IXIC", change: change("^IXIC"), explanation: { id: "Nasdaq Composite dipakai sebagai konteks saham teknologi dan growth.", en: "The Nasdaq Composite stands in for technology and growth equities." } },
    { label: "Bitcoin", symbol: "BTC-USD", change: change("BTC-USD"), explanation: { id: "Bitcoin dipakai sebagai konteks aset kripto berisiko tinggi.", en: "Bitcoin stands in for high-risk crypto assets." } },
    { label: "Gold", symbol: "GC=F", change: change("GC=F"), explanation: { id: "Gold futures dipakai sebagai konteks aset defensif dan sensitivitas real yield.", en: "Gold futures stand in for defensive assets and real-yield sensitivity." } },
    { label: "EUR/USD", symbol: "EURUSD=X", change: change("EURUSD=X"), explanation: { id: "EUR/USD dipakai sebagai referensi pergerakan dolar terhadap euro.", en: "EUR/USD is the reference for the dollar against the euro." } },
  ];
  const positive = assetMoves.filter(item => item.change !== null && item.change > 0).length;
  const negative = assetMoves.filter(item => item.change !== null && item.change < 0).length;

  const marketTone =
    positive > negative
      ? { id: "Breadth positif di snapshot lintas-aset", en: "Positive breadth in the cross-asset snapshot" }
      : negative > positive
        ? { id: "Breadth defensif di snapshot lintas-aset", en: "Defensive breadth in the cross-asset snapshot" }
        : { id: "Breadth lintas-aset bercampur", en: "Mixed cross-asset breadth" };

  // Every line is a pair. The regime label and explanation are objects, so they
  // are indexed rather than interpolated -- doing the latter is what put
  // "[object Object]" in the brief.
  const highlights = [
    {
      id: `${marketTone.id}; lihat detail perubahan pada setiap instrumen sebelum menarik kesimpulan.`,
      en: `${marketTone.en}; read each instrument's change before drawing a conclusion.`,
    },
    {
      id: `Rezim makro: ${macro.regime.label.id}. ${macro.regime.explanation.id}`,
      en: `Macro regime: ${macro.regime.label.en}. ${macro.regime.explanation.en}`,
    },
    calendar.events.length
      ? {
          id: `${calendar.events.length} entri earnings tersedia dari kalender sumber; perhatikan tanggal laporan dan basis fiskal sebelum membandingkan metrik.`,
          en: `${calendar.events.length} earnings entries are available from the source calendar; check the report date and fiscal basis before comparing metrics.`,
        }
      : {
          id: "Kalender earnings belum tersedia pada pembaruan ini; gunakan panel fundamental bersama konteks berita.",
          en: "No earnings calendar was available on this refresh; use the fundamentals panel alongside the news context.",
        },
    economicCalendar.events.length
      ? {
          id: `${economicCalendar.events.length} rilis ekonomi mendatang tersedia dari kalender sumber; baca dampak lintas-aset tiap peristiwa sebelum rilis.`,
          en: `${economicCalendar.events.length} upcoming economic releases are available from the source calendar; read each event's cross-asset impact before it lands.`,
        }
      : {
          id: "Kalender rilis ekonomi belum tersedia pada pembaruan ini; gunakan snapshot makro dan berita bersumber untuk konteks.",
          en: "No economic release calendar was available on this refresh; use the macro snapshot and sourced news for context.",
        },
  ];

  const methodology = [
    {
      id: "Harga dan perubahan berasal dari snapshot Yahoo Finance yang di-cache.",
      en: "Prices and changes come from a cached Yahoo Finance snapshot.",
    },
    {
      id: "Indikator dan kalender makro berasal dari observasi serta tanggal rilis FRED; perubahan 1 tahun CPI dihitung sebagai perubahan persentase, sedangkan seri suku bunga dan yield memakai perubahan level.",
      en: "Macro indicators and the release calendar come from FRED observations and release dates; the CPI one-year change is a percentage change, while rate and yield series use a level change.",
    },
    {
      id: "Rezim risiko adalah heuristik transparan atas ambang indikator yang terlihat, bukan rekomendasi investasi.",
      en: "The risk regime is a transparent heuristic over visible indicator thresholds, not an investment recommendation.",
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    marketTone,
    highlights,
    assetMoves,
    macro,
    calendar,
    economicCalendar,
    methodology,
    disclaimer: {
      id: "Hanya riset dan analisis \\u2014 bukan nasihat keuangan yang dipersonalisasi.",
      en: "Research and analysis only \\u2014 not personalised financial advice.",
    },
  };
}


export async function getFxRates(base = "USD") {
  return cached(`fx:rates:v2:${base}`, "fx-providers", 60 * 60_000, () => fetchFxRates(base));
}

const fxCorrelationPairs = ["EURUSD=X", "GBPUSD=X", "USDJPY=X", "AUDUSD=X", "USDCAD=X"];

/**
 * Pearson correlation, or `null` when it cannot be computed.
 *
 * Returning 0 for "not enough overlap" or "no variance" was a substantive false
 * claim: 0.000 in a correlation matrix reads as "these two assets are
 * genuinely uncorrelated", which is very different from "we could not tell".
 */
function pearson(left: number[], right: number[]): number | null {
  if (left.length < 3 || right.length !== left.length) return null;
  const leftMean = left.reduce((sum, value) => sum + value, 0) / left.length;
  const rightMean = right.reduce((sum, value) => sum + value, 0) / right.length;
  const numerator = left.reduce((sum, value, index) => sum + (value - leftMean) * (right[index] - rightMean), 0);
  const leftVariance = Math.sqrt(left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0));
  const rightVariance = Math.sqrt(right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0));
  if (!leftVariance || !rightVariance) return null;
  const value = numerator / (leftVariance * rightVariance);
  return Number.isFinite(value) ? value : null;
}

export async function getFxCorrelation() {
  return cached("fx:correlation:daily:6mo:v2", "yahoo-finance", 15 * 60_000, async () => {
    const series = await Promise.all(fxCorrelationPairs.map(async symbol => {
      const candles = await getYahooCandles(symbol, "6mo", "1d");
      const returns = new Map<number, number>();
      candles.slice(1).forEach((candle, index) => {
        const prior = candles[index].close;
        if (prior) returns.set(candle.timestamp, candle.close / prior - 1);
      });
      return { symbol, returns };
    }));
    const labels = series.map(item => item.symbol.replace("=X", ""));
    const matrix = series.map(left => series.map(right => {
      // Only sessions both pairs actually traded; a missing return is dropped,
      // never substituted with 0.
      const timestamps = Array.from(left.returns.keys()).filter(timestamp => right.returns.has(timestamp));
      const value = pearson(
        timestamps.map(timestamp => left.returns.get(timestamp) as number),
        timestamps.map(timestamp => right.returns.get(timestamp) as number),
      );
      return value === null ? null : Number(value.toFixed(3));
    }));
    return { labels, matrix, window: "6mo daily returns", updatedAt: new Date().toISOString() };
  });
}

/**
 * Whole-word matching for the headline classifiers.
 *
 * Substring matching mislabelled ordinary text: "war" fired on *Warsaw* and
 * *toward*, "fed" on *federal* and *FedEx*, "gain" on *against*, and "ease" on
 * *increase*, *disease*, and *please* -- so a story could be filed under
 * geopolitics and tagged negative purely by coincidence.
 */
const anyWord = (words: string[]) =>
  new RegExp(`(^|[^\p{L}\p{N}])(${words.join("|")})([^\p{L}\p{N}]|$)`, "iu");

const GEOPOLITICS = anyWord(["war", "wars", "sanction", "sanctions", "tariff", "tariffs", "trade tension", "trade tensions", "missile", "missiles", "conflict", "election", "elections", "invasion", "embargo"]);
const CENTRAL_BANK = anyWord(["central bank", "central banks", "fed", "fomc", "ecb", "boe", "boj", "pboc", "interest rate", "interest rates", "monetary policy", "rate cut", "rate hike", "bank indonesia", "the federal reserve", "federal reserve"]);
const EARNINGS = anyWord(["earnings", "revenue", "revenues", "guidance", "quarterly results", "profit", "profits", "laba", "pendapatan", "kinerja"]);

const classifyNews = (text: string): MarketNews["category"] => {
  if (GEOPOLITICS.test(text)) return "geopolitics";
  if (CENTRAL_BANK.test(text)) return "central-bank";
  if (EARNINGS.test(text)) return "earnings";
  return "macro";
};

const POSITIVE_WORDS = ["gain", "gains", "gained", "rally", "rallies", "rallied", "growth", "grew", "beat", "beats", "surge", "surged", "eases", "eased", "rebound", "rebounded", "record high", "naik", "menguat", "tumbuh", "melonjak"];
const NEGATIVE_WORDS = ["fall", "falls", "fell", "drop", "drops", "dropped", "loss", "losses", "risk", "risks", "war", "cut", "cuts", "recession", "slump", "slumped", "plunge", "plunged", "turun", "melemah", "anjlok", "rugi"];

const countWords = (text: string, words: string[]) =>
  (text.match(new RegExp(`(?<![\p{L}\p{N}])(${words.join("|")})(?![\p{L}\p{N}])`, "giu")) ?? []).length;

const sentimentOf = (text: string): MarketNews["sentiment"] => {
  const positive = countWords(text, POSITIVE_WORDS);
  const negative = countWords(text, NEGATIVE_WORDS);
  return positive > negative ? "positive" : negative > positive ? "negative" : "neutral";
};



const whyNewsMatters = (category: MarketNews["category"], symbols: string[]) => {
  const linked = symbols.length ? ` Instrumen terkait: ${symbols.join(", ")}.` : "";
  if (category === "central-bank") return `Perubahan kebijakan moneter dapat memengaruhi yield, valuasi aset berisiko, dan nilai tukar.${linked}`;
  if (category === "geopolitics") return `Perkembangan geopolitik dapat mengubah premi risiko, arus safe haven, komoditas, dan mata uang.${linked}`;
  if (category === "earnings") return `Earnings dan panduan manajemen membantu menilai perubahan ekspektasi pendapatan, margin, dan valuasi perusahaan.${linked}`;
  return `Data atau berita makro dapat memengaruhi ekspektasi pertumbuhan, inflasi, dan kebijakan suku bunga.${linked}`;
};



/**
 * Turns raw provider articles into the FinLens news shape.
 *
 * `readerMarkets` is the reader's home market followed by the others they
 * track. It affects ordering and the relevance score only, never which articles
 * survive, so nobody is walled into their own region.
 */
export function normalizeNewsArticles(articles: NewsSourceArticle[], readerMarkets: string[] = []): MarketNews[] {
  const normalized = articles
    .filter(article => article.title && article.url)
    .flatMap(article => {
      const title = article.title as string;
      const description = article.description ?? null;
      const text = `${title} ${description ?? ""}`;
      if (!isFinanciallyRelevant(text, article.feed?.assets)) return [];

      const shaped = { title, description };
      const instruments = linkInstruments(shaped);
      const markets = linkMarkets(shaped, article.feed?.markets ?? []);
      const topics = linkTopics(shaped);
      const category = classifyNews(text);

      return [{
        title,
        description,
        source: article.source?.name ?? "Unknown source",
        url: article.url as string,
        publishedAt: article.publishedAt ?? new Date().toISOString(),
        category,
        sentiment: sentimentOf(text),
        relevance: readerRelevance({ instruments, markets, topics }, readerMarkets),
        linkedSymbols: instruments.map(link => link.symbol),
        linkedInstruments: instruments,
        markets,
        topics,
        language: article.feed?.language ?? null,
        whyItMatters: whyNewsMatters(category, instruments.map(link => link.name)),
      }];
    });
  // Keep the FIRST copy of a repeated delivery, not the last. A Map built by
  // assignment keeps the last, which meant a syndication repeat carrying a
  // stub description overwrote the full original and lost its market tags.
  const unique = new Map<string, MarketNews>();
  for (const article of normalized) {
    const key = `${article.url}:${article.publishedAt}`;
    if (!unique.has(key)) unique.set(key, article);
  }
  return Array.from(unique.values());
}

/**
 * Optional NewsAPI leg. Returns nothing rather than throwing when the key is
 * absent, so the keyless syndication feeds remain the dependable baseline.
 */
async function getNewsApiArticles(category: string): Promise<NewsSourceArticle[]> {
  if (!ENV.newsApiKey) return [];
  const queries: Record<string, string> = { all: "economy OR markets OR geopolitics OR central bank", macro: "economy OR inflation OR markets", geopolitics: "geopolitics OR sanctions OR trade", "central-bank": "central bank OR interest rate OR monetary policy", earnings: "earnings OR revenue OR guidance" };
  try {
    const payload = await jsonRequest<{ status?: string; articles?: NewsSourceArticle[] }>(`https://newsapi.org/v2/everything?q=${encodeURIComponent(queries[category] ?? queries.all)}&language=en&sortBy=publishedAt&pageSize=25&apiKey=${encodeURIComponent(ENV.newsApiKey)}`);
    return payload.status === "ok" ? payload.articles ?? [] : [];
  } catch (error) {
    console.warn("[News] NewsAPI leg failed:", error instanceof Error ? error.message : error);
    return [];
  }
}

export type NewsSort = "newest" | "relevance";

export type NewsRequest = {
  /** Feed ordering. Defaults to newest first. */
  sort?: NewsSort;
  category?: string;
  /** Reader markets, home first. Drives feed selection and ordering. */
  markets?: string[];
  /** Restricts the feeds read to those about these asset classes. */
  assets?: AssetTag[];
  /** Restricts the results to articles linked to these markets. */
  filterMarkets?: string[];
  /** Restricts the results to articles carrying these topic tags. */
  topics?: string[];
  limit?: number;
};

export async function getNews(request: string | NewsRequest = "all"): Promise<NewsFeed> {
  const options: NewsRequest = typeof request === "string" ? { category: request } : request;
  const category = options.category ?? "all";
  const markets = (options.markets ?? []).map(code => code.toUpperCase());
  const assets = options.assets ?? [];
  const limit = options.limit ?? 60;
  const key = `news:v11:${category}:${markets.join("-") || "global"}:${assets.join("-") || "any"}`;

  const feed = await cached(key, "news-providers", 15 * 60_000, async () => {
    const [syndicated, newsApi] = await Promise.all([
      fetchSyndicatedNews(category as NewsCategory, { markets, assets }),
      getNewsApiArticles(category),
    ]);
    const merged = dedupeAndSort([...syndicated.articles, ...(newsApi as RawArticle[])]);
    if (!merged.length) throw new Error("No news provider returned articles on this refresh");

    // Cached in publication order, newest first. The reader's chosen ordering
    // is applied after the cache so switching it costs no provider requests.
    const items = normalizeNewsArticles(merged, markets);
    items.sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime());

    return {
      items,
      refreshedAt: new Date().toISOString(),
      sources: Array.from(new Set(items.map(item => item.source))),
      coverage: {
        // Feeds that actually answered on this refresh. Reporting the number
        // *selected* meant the figure never moved even when every source was
        // down, which is precisely when a reader needs to know.
        feedsRead: syndicated.answered,
        feedsSelected: syndicated.selected,
        marketsWithoutLocalFeed: markets.filter(code => MARKETS_WITHOUT_LOCAL_FEED.includes(code)),
      },
    };
  });

  // Filters run after the cache, so changing one is instant and costs no extra
  // provider requests.
  const wantedMarkets = (options.filterMarkets ?? []).map(code => code.toUpperCase());
  const wantedTopics = options.topics ?? [];
  const filtered = feed.items.filter(item =>
    (!wantedMarkets.length || item.markets.some(code => wantedMarkets.includes(code))) &&
    (!wantedTopics.length || item.topics.some(topic => wantedTopics.includes(topic))));

  const published = (item: MarketNews) => new Date(item.publishedAt).getTime();
  const ordered =
    options.sort === "relevance"
      ? // Relevance first, recency as the tie-break -- this is what lifts the
        // reader's home market above an equally recent foreign story.
        [...filtered].sort((left, right) => right.relevance - left.relevance || published(right) - published(left))
      : // Default: strictly newest first, so "what just happened" is the top row.
        [...filtered].sort((left, right) => published(right) - published(left));

  return { ...feed, items: ordered.slice(0, limit), sort: options.sort ?? "newest" };
}

export async function getDashboardSnapshot() {
  const tracked = ["^GSPC", "^IXIC", "BTC-USD", "GC=F", "EURUSD=X"];
  // Each panel degrades independently: an unavailable provider must not blank
  // the whole dashboard, which is what a bare Promise.all used to do here.
  const [quotes, fx, news] = await Promise.all([
    settledValues(tracked.map(symbol => getQuote(symbol))),
    getFxRates("USD").catch(() => null),
    getNews("all").catch(() => null),
  ]);
  return {
    quotes,
    fx,
    news: news?.items.slice(0, 6) ?? [],
    unavailable: {
      quotes: quotes.length < tracked.length ? `${tracked.length - quotes.length} of ${tracked.length} instruments unavailable on this refresh` : null,
      fx: fx ? null : "FX reference rates unavailable on this refresh",
      news: news ? null : "News providers unavailable on this refresh",
    },
    refreshedAt: new Date().toISOString(),
  };
}

const globalWatchRegions = [
  { id: "americas", label: "Americas", session: "New York", instruments: [{ symbol: "^GSPC", label: "S&P 500" }, { symbol: "^DJI", label: "Dow Jones" }, { symbol: "^BVSP", label: "Ibovespa" }] },
  { id: "europe", label: "Europe", session: "London / Frankfurt", instruments: [{ symbol: "^FTSE", label: "FTSE 100" }, { symbol: "^GDAXI", label: "DAX" }, { symbol: "^FCHI", label: "CAC 40" }] },
  { id: "asia", label: "Asia-Pacific", session: "Tokyo / Hong Kong / Sydney", instruments: [{ symbol: "^N225", label: "Nikkei 225" }, { symbol: "^HSI", label: "Hang Seng" }, { symbol: "^AXJO", label: "S&P/ASX 200" }] },
  { id: "cross-asset", label: "Cross-asset references", session: "24-hour / futures", instruments: [{ symbol: "EURUSD=X", label: "EUR/USD" }, { symbol: "GC=F", label: "Gold futures" }, { symbol: "CL=F", label: "WTI crude" }] },
] as const;

export async function getGlobalMarketSnapshot() {
  return cached("yahoo:global-watch:v3", "yahoo-finance", 3 * 60_000, async () => {
    const regions = await Promise.all(globalWatchRegions.map(async region => {
      const instruments = await Promise.all(region.instruments.map(async instrument => {
        try { return { ...instrument, quote: await getQuote(instrument.symbol), unavailable: null as string | null }; }
        catch { return { ...instrument, quote: null, unavailable: "Price unavailable on this refresh" }; }
      }));
      return { ...region, instruments };
    }));
    // A region whose quotes all failed has an UNKNOWN average, not a flat one.
    // Summing missing quotes as 0 and dividing by max(count, 1) produced a
    // confident "0.00%" that read as "the region was flat today".
    const regionalMoves = regions
      .filter(region => region.id !== "cross-asset")
      .map(region => {
        const priced = region.instruments
          .map(item => item.quote?.changePercent)
          .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
        return {
          label: region.label,
          averageChange: priced.length ? priced.reduce((sum, value) => sum + value, 0) / priced.length : null,
          pricedCount: priced.length,
          instrumentCount: region.instruments.length,
        };
      });

    const measured = regionalMoves.filter(region => region.averageChange !== null);
    const globalAverage = measured.length
      ? measured.reduce((sum, region) => sum + (region.averageChange as number), 0) / measured.length
      : null;
    const positiveRegions = measured.filter(region => (region.averageChange as number) > 0).length;
    // With nothing priced there is no tone to report, so the label is withheld
    // rather than defaulting to "Mixed".
    const riskLabel =
      globalAverage === null
        ? null
        : globalAverage > 0.35
          ? { id: "Momentum positif secara luas", en: "Broad positive momentum" }
          : globalAverage < -0.35
            ? { id: "Nada defensif secara luas", en: "Broad defensive tone" }
            : { id: "Nada risiko antar-wilayah bercampur", en: "Mixed regional risk tone" };
    const crossAsset = regions.find(region => region.id === "cross-asset")?.instruments.map(item => ({ symbol: item.symbol, changePercent: item.quote?.changePercent ?? null })) ?? [];
    return {
      regions,
      riskContext: {
        label: riskLabel,
        globalAverage,
        positiveRegions,
        /** Regions that actually priced, which is what the ratio is out of. */
        totalRegions: measured.length,
        regionalMoves,
        crossAsset,
      },
      updatedAt: new Date().toISOString(),
      source: "Yahoo Finance global symbols",
    };
  });
}

export type InstrumentSearchResult = { symbol: string; name: string; exchange: string; assetType: string; currency: string | null; region: string | null; isIndonesia: boolean };
type YahooSearchPayload = { quotes?: Array<{ symbol?: string; shortname?: string; longname?: string; exchange?: string; exchDisp?: string; quoteType?: string; currency?: string; region?: string }> };

const idxSearchCatalog: InstrumentSearchResult[] = [
  ["BBCA.JK", "Bank Central Asia Tbk.", "IDX", "EQUITY", "IDR"], ["BBRI.JK", "Bank Rakyat Indonesia Tbk.", "IDX", "EQUITY", "IDR"], ["BMRI.JK", "Bank Mandiri Tbk.", "IDX", "EQUITY", "IDR"], ["TLKM.JK", "Telkom Indonesia Tbk.", "IDX", "EQUITY", "IDR"], ["ASII.JK", "Astra International Tbk.", "IDX", "EQUITY", "IDR"], ["GOTO.JK", "GoTo Gojek Tokopedia Tbk.", "IDX", "EQUITY", "IDR"], ["ICBP.JK", "Indofood CBP Sukses Makmur Tbk.", "IDX", "EQUITY", "IDR"], ["SMGR.JK", "Semen Indonesia Tbk.", "IDX", "EQUITY", "IDR"], ["UNTR.JK", "United Tractors Tbk.", "IDX", "EQUITY", "IDR"], ["^JKSE", "IDX Composite", "IDX", "INDEX", "IDR"],
].map(([symbol, name, exchange, assetType, currency]) => ({ symbol, name, exchange, assetType, currency, region: "Indonesia", isIndonesia: true }));

export type InstrumentSearchResponse = {
  results: InstrumentSearchResult[];
  /** Set when the upstream lookup failed, so the UI can say so explicitly. */
  unavailable: string | null;
};

export async function searchInstruments(query: string): Promise<InstrumentSearchResponse> {
  const normalized = query.trim().toUpperCase();
  // The empty query is a browse default, not a search result.
  if (normalized.length < 1) return { results: idxSearchCatalog.slice(0, 6), unavailable: null };

  const idxMatches = idxSearchCatalog.filter(item => `${item.symbol} ${item.name}`.toUpperCase().includes(normalized));

  try {
    // Only a successful lookup is cached. Caching the catch branch meant one
    // transient failure pinned the fallback for the next thirty minutes.
    const results = await cached(`yahoo:search:v2:${normalized}`, "yahoo-finance", 30 * 60_000, async () => {
      const payload = await yahooRequest<YahooSearchPayload>(`/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0`);
      const yahooMatches = (payload.quotes ?? []).flatMap(item => {
        const symbol = asString(item.symbol); if (!symbol) return [];
        const isIndonesia = Boolean(symbol.endsWith(".JK") || item.region === "ID" || item.exchDisp?.toLowerCase().includes("jakarta"));
        return [{ symbol, name: asString(item.longname, asString(item.shortname, symbol)), exchange: asString(item.exchDisp, asString(item.exchange, "Unknown exchange")), assetType: asString(item.quoteType, "OTHER"), currency: item.currency ?? null, region: item.region ?? null, isIndonesia }];
      });
      return Array.from(new Map([...idxMatches, ...yahooMatches].map(item => [item.symbol, item])).values()).slice(0, 12);
    });
    return { results, unavailable: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Search provider did not respond";
    console.warn(`[Search] lookup failed for "${query}": ${reason}`);
    // Local matches are still real matches. What is never returned is a list of
    // unrelated tickers dressed up as results.
    return { results: idxMatches, unavailable: reason };
  }
}
