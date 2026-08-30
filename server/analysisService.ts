/**
 * Analysis orchestration.
 *
 * Ties the pure analytics in `server/analytics/` to live provider data, and
 * caches each result. Nothing here computes anything itself — that separation
 * is what makes the maths testable without a network.
 */

import { buildFundamentalScorecard, type StatementPeriod } from "./analytics/fundamentalScores";
import { buildAdvancedSnapshot } from "./analytics/advancedIndicators";
import { buildIndicatorSnapshot } from "./analytics/indicators";
import { buildCorrelationMatrix, buildSectorRotation } from "./analytics/marketStructure";
import { buildQuantSnapshot, momentum } from "./analytics/statistics";
import { buildVolumeProfile, detectLiquiditySweeps } from "./analytics/volumeProfile";
import { cached } from "./cache";
import { UNIVERSE_BY_SYMBOL } from "./instrumentUniverse";
import { getFundamentals, getFxRates, getQuote, getYahooCandles } from "./marketData";
import { fetchChainStats, fetchWhaleActivity } from "./providers/onchain";
import { fetchArbitrage, fetchOrderBook, TRACKED_PAIRS } from "./providers/orderBook";
import { fetchCryptoSpotUsd } from "./providers/narrative";
import { computeEquitySentiment, fetchCryptoFearGreed } from "./providers/sentiment";
import { fetchBatchQuotes } from "./providers/yahooBatch";
import { settledValues } from "./providers/http";

// ---------------------------------------------------------------------------
// Per-instrument technical and quantitative analysis
// ---------------------------------------------------------------------------

/**
 * The full analytical picture for one instrument.
 *
 * Uses two years of daily candles: enough for a 252-day momentum reading and a
 * stable Hurst estimate, without pulling history so long that a structural
 * break dominates the statistics.
 */
export async function getInstrumentAnalysis(symbol: string, range = "2y", interval = "1d") {
  return cached(`analysis:instrument:v2:${symbol}:${range}:${interval}`, "finlens-analytics", 15 * 60_000, async () => {
    const candles = await getYahooCandles(symbol, range, interval);
    if (candles.length < 30) {
      throw new Error(`Not enough price history for ${symbol} to run the analysis (${candles.length} bars).`);
    }

    return {
      symbol,
      quant: buildQuantSnapshot(candles),
      indicators: buildIndicatorSnapshot(candles),
      // Trailing-stop systems, pivot and retracement levels, and the
      // trend-quality oscillators. Each entry is null where the history is too
      // short, and `unavailable` names those rather than padding them.
      advanced: buildAdvancedSnapshot(candles),
      volumeProfile: buildVolumeProfile(candles, 40),
      liquidity: detectLiquiditySweeps(candles, 20),
      barCount: candles.length,
      periodStart: new Date(candles[0].timestamp).toISOString(),
      periodEnd: new Date(candles[candles.length - 1].timestamp).toISOString(),
      computedAt: new Date().toISOString(),
    };
  });
}

/** Piotroski, Altman, and DuPont for one instrument, from its reported statements. */
export async function getFundamentalScores(symbol: string) {
  return cached(`analysis:fundamental:v1:${symbol}`, "finlens-analytics", 6 * 60 * 60_000, async () => {
    const fundamentals = (await getFundamentals(symbol)) as Record<string, any>;
    const history = (fundamentals.history?.annual ?? []) as StatementPeriod[];

    if (!history.length) {
      throw new Error("No annual statement history is available for this symbol, so the scores cannot be computed.");
    }

    const marketCap = typeof fundamentals.marketCap === "number" ? fundamentals.marketCap : Number(fundamentals.marketCap) || null;
    const scorecard = buildFundamentalScorecard(history, marketCap);
    if (!scorecard) throw new Error("The statement history was present but unusable.");

    return {
      symbol,
      name: fundamentals.name ?? symbol,
      currency: fundamentals.currency ?? null,
      sector: fundamentals.sector ?? null,
      ...scorecard,
      periodsAvailable: history.length,
      source: fundamentals.source ?? null,
      sourceAsOf: fundamentals.sourceAsOf ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Cross-asset structure
// ---------------------------------------------------------------------------

/** The default cross-asset set: one representative per major asset class. */
const DEFAULT_CORRELATION_SET = [
  "^GSPC", "^IXIC", "^JKSE", "^N225", "^FTSE",
  "BTC-USD", "ETH-USD", "GC=F", "CL=F", "^TNX", "EURUSD=X", "USDIDR=X",
];

export async function getCorrelationMatrix(symbols?: string[]) {
  const requested = (symbols?.length ? symbols : DEFAULT_CORRELATION_SET).slice(0, 16);
  const key = `analysis:correlation:v1:${requested.join(",")}`;

  return cached(key, "finlens-analytics", 30 * 60_000, async () => {
    const series = await settledValues(
      requested.map(async symbol => ({
        symbol,
        label: UNIVERSE_BY_SYMBOL.get(symbol)?.name ?? symbol,
        candles: await getYahooCandles(symbol, "6mo", "1d"),
      })),
    );

    const matrix = buildCorrelationMatrix(series, "6-month daily returns");
    if (!matrix) throw new Error("Not enough overlapping history to build a correlation matrix.");
    return { ...matrix, requested: requested.length, resolved: series.length };
  });
}

/** Sector ETFs ranked against the S&P 500. */
const SECTOR_SET = [
  { symbol: "XLK", sector: "Technology sector" },
  { symbol: "XLF", sector: "Financials sector" },
  { symbol: "XLE", sector: "Energy sector" },
  { symbol: "XLV", sector: "Health care sector" },
  { symbol: "TLT", sector: "Bonds" },
  { symbol: "GLD", sector: "Gold" },
  { symbol: "IWM", sector: "US small cap" },
  { symbol: "QQQ", sector: "US growth" },
];

export async function getSectorRotation() {
  return cached("analysis:sector-rotation:v2", "finlens-analytics", 30 * 60_000, async () => {
    const [sectors, benchmarkCandles] = await Promise.all([
      settledValues(
        SECTOR_SET.map(async entry => ({
          symbol: entry.symbol,
          name: UNIVERSE_BY_SYMBOL.get(entry.symbol)?.name ?? entry.symbol,
          sector: entry.sector,
          candles: await getYahooCandles(entry.symbol, "1y", "1d"),
        })),
      ),
      getYahooCandles("^GSPC", "1y", "1d"),
    ]);

    const rotation = buildSectorRotation(sectors, { symbol: "^GSPC", name: "S&P 500", candles: benchmarkCandles });
    if (!rotation) throw new Error("Not enough sector history to rank rotation.");
    return rotation;
  });
}

// ---------------------------------------------------------------------------
// Sentiment
// ---------------------------------------------------------------------------

export async function getCryptoSentiment() {
  return cached("sentiment:crypto-fng:v2", "alternative-me", 60 * 60_000, () => fetchCryptoFearGreed(30));
}

/**
 * FinLens's equity sentiment gauge, computed from its own universe.
 *
 * Breadth and participation are measured across the curated universe rather
 * than a published index, so the inputs are the same instruments the rest of
 * the app shows.
 */
export async function getEquitySentiment() {
  return cached("sentiment:equity:v2", "finlens-analytics", 15 * 60_000, async () => {
    const equitySymbols = Array.from(UNIVERSE_BY_SYMBOL.values())
      .filter(entry => entry.assetClass === "equity" || entry.assetClass === "index")
      .map(entry => entry.symbol)
      .slice(0, 120);

    const [quotes, vixQuote] = await Promise.all([
      fetchBatchQuotes(equitySymbols, { range: "3mo", interval: "1d" }),
      getQuote("^VIX").catch(() => null),
    ]);

    const priced = quotes.filter(quote => quote.changePercent !== null);
    const advancing = priced.filter(quote => (quote.changePercent ?? 0) > 0).length;
    const declining = priced.filter(quote => (quote.changePercent ?? 0) < 0).length;

    // "Above average" is approximated from the spark series each batch quote
    // carries, which avoids a second round of per-symbol requests.
    const withSpark = quotes.filter(quote => quote.spark.length >= 20 && quote.price !== null);
    const aboveAverage = withSpark.filter(quote => {
      const average = quote.spark.reduce((total, value) => total + value, 0) / quote.spark.length;
      return (quote.price as number) > average;
    }).length;

    const momentumValues = withSpark
      .map(quote => momentum(quote.spark, Math.min(21, quote.spark.length - 1)))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    const medianMomentum = momentumValues.length
      ? momentumValues[Math.floor(momentumValues.length / 2)]
      : null;

    return {
      ...computeEquitySentiment({
        advancing,
        declining,
        vix: vixQuote?.price ?? null,
        percentAboveAverage: withSpark.length ? (aboveAverage / withSpark.length) * 100 : null,
        medianMomentum,
      }),
      universeSize: equitySymbols.length,
      priced: priced.length,
    };
  });
}

// ---------------------------------------------------------------------------
// Flow: order book, arbitrage, on-chain
// ---------------------------------------------------------------------------

export async function getOrderBook(pair: string) {
  // Depth changes constantly; a short TTL keeps it meaningful without hammering
  // the exchange on every page view.
  return cached(`flow:orderbook:v2:${pair}`, "indodax", 30_000, () => fetchOrderBook(pair, 50));
}

export async function getArbitrage() {
  return cached("flow:arbitrage:v2", "indodax", 60_000, async () => {
    const bases = TRACKED_PAIRS.map(pair => pair.base);
    const [spot, fx] = await Promise.all([
      fetchCryptoSpotUsd(bases),
      getFxRates("USD"),
    ]);
    const usdIdr = fx.rates.IDR;
    if (typeof usdIdr !== "number") throw new Error("A USD/IDR rate is required to compare local and global prices.");
    return fetchArbitrage(spot, usdIdr);
  });
}

export async function getOnchainOverview() {
  return cached("onchain:overview:v2", "blockchain-info", 5 * 60_000, async () => {
    const stats = await fetchChainStats();
    const whales = await fetchWhaleActivity(10, stats.marketPriceUsd);
    return { stats, whales };
  });
}

// ---------------------------------------------------------------------------
// Corporate actions
// ---------------------------------------------------------------------------

export type CorporateAction = {
  type: "dividend" | "split";
  date: string;
  /** Dividend amount per share, in the instrument's currency. */
  amount: number | null;
  /** Split ratio as reported, e.g. "4:1". */
  ratio: string | null;
};

type YahooEventsPayload = {
  chart?: {
    result?: Array<{
      events?: {
        dividends?: Record<string, { amount?: number; date?: number }>;
        splits?: Record<string, { date?: number; numerator?: number; denominator?: number; splitRatio?: string }>;
      };
    }>;
  };
};

/**
 * Dividend and split history from Yahoo's chart events.
 *
 * These are announced facts, not forecasts — the basis for the corporate-action
 * leg of event-driven analysis. Yahoo does not publish forward-dated actions on
 * this endpoint, so it is history only.
 */
export async function getCorporateActions(symbol: string) {
  return cached(`market:corporate-actions:v1:${symbol}`, "yahoo-finance", 12 * 60 * 60_000, async () => {
    const { fetchJson } = await import("./providers/http");
    const payload = await fetchJson<YahooEventsPayload>(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d&events=div%2Csplit`,
      { timeoutMs: 15_000 },
    );
    const events = payload.chart?.result?.[0]?.events ?? {};

    const dividends = Object.values(events.dividends ?? {}).flatMap<CorporateAction>(entry =>
      entry.date
        ? [{ type: "dividend", date: new Date(entry.date * 1000).toISOString().slice(0, 10), amount: entry.amount ?? null, ratio: null }]
        : [],
    );

    const splits = Object.values(events.splits ?? {}).flatMap<CorporateAction>(entry =>
      entry.date
        ? [{
            type: "split",
            date: new Date(entry.date * 1000).toISOString().slice(0, 10),
            amount: null,
            ratio: entry.splitRatio ?? (entry.numerator && entry.denominator ? `${entry.numerator}:${entry.denominator}` : null),
          }]
        : [],
    );

    const actions = [...dividends, ...splits].sort((left, right) => right.date.localeCompare(left.date));

    // Trailing dividend yield needs a current price, which is a separate call.
    const quote = await getQuote(symbol).catch(() => null);
    const trailingDividends = dividends
      .filter(action => Date.now() - new Date(action.date).getTime() < 365 * 86_400_000)
      .reduce((total, action) => total + (action.amount ?? 0), 0);

    return {
      symbol,
      actions: actions.slice(0, 40),
      dividendCount: dividends.length,
      splitCount: splits.length,
      trailingTwelveMonthDividend: trailingDividends || null,
      trailingYieldPercent: quote?.price && trailingDividends ? (trailingDividends / quote.price) * 100 : null,
      currency: quote?.currency ?? null,
      source: "Yahoo Finance chart events",
      note: "Announced history only. This endpoint does not publish forward-dated corporate actions.",
      computedAt: new Date().toISOString(),
    };
  });
}
