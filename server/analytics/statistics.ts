/**
 * Quantitative statistics over a price series.
 *
 * Everything here is deterministic maths on candles FinLens already holds — no
 * provider, no estimate, no model fitted on hidden data. Each function returns
 * `null` when the series is too short to support it rather than producing a
 * number that looks valid.
 */

import type { Candle } from "../technical";

export const mean = (values: number[]): number =>
  values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;

export function standardDeviation(values: number[], sample = true): number | null {
  const n = values.length;
  if (n < (sample ? 2 : 1)) return null;
  const average = mean(values);
  const sumSquares = values.reduce((total, value) => total + (value - average) ** 2, 0);
  return Math.sqrt(sumSquares / (sample ? n - 1 : n));
}

/** Simple period-over-period returns. Length is `closes.length - 1`. */
export function simpleReturns(closes: number[]): number[] {
  return closes.slice(1).flatMap((close, index) => {
    const previous = closes[index];
    return previous ? [close / previous - 1] : [];
  });
}

export function logReturns(closes: number[]): number[] {
  return closes.slice(1).flatMap((close, index) => {
    const previous = closes[index];
    return previous > 0 && close > 0 ? [Math.log(close / previous)] : [];
  });
}

/** Trading days per year, the convention these annualised figures assume. */
const PERIODS_PER_YEAR = 252;

/** Annualised standard deviation of returns, as a percentage. */
export function realisedVolatility(closes: number[], window = 30): number | null {
  const returns = logReturns(closes.slice(-(window + 1)));
  const deviation = standardDeviation(returns);
  return deviation === null ? null : deviation * Math.sqrt(PERIODS_PER_YEAR) * 100;
}

/**
 * Sharpe ratio against a risk-free rate.
 *
 * `riskFreeRate` is annual and in percent; it is de-annualised before use so
 * the comparison is on the same period basis as the returns.
 */
export function sharpeRatio(closes: number[], riskFreeRate = 0): number | null {
  const returns = simpleReturns(closes);
  if (returns.length < 20) return null;
  const deviation = standardDeviation(returns);
  if (deviation === null || deviation === 0) return null;
  const periodRiskFree = riskFreeRate / 100 / PERIODS_PER_YEAR;
  return ((mean(returns) - periodRiskFree) / deviation) * Math.sqrt(PERIODS_PER_YEAR);
}

/** Sortino ratio — like Sharpe but penalising only downside deviation. */
export function sortinoRatio(closes: number[], riskFreeRate = 0): number | null {
  const returns = simpleReturns(closes);
  if (returns.length < 20) return null;
  const periodRiskFree = riskFreeRate / 100 / PERIODS_PER_YEAR;
  const downside = returns.filter(value => value < periodRiskFree);
  if (!downside.length) return null;
  const downsideDeviation = Math.sqrt(mean(downside.map(value => (value - periodRiskFree) ** 2)));
  if (downsideDeviation === 0) return null;
  return ((mean(returns) - periodRiskFree) / downsideDeviation) * Math.sqrt(PERIODS_PER_YEAR);
}

export type DrawdownResult = {
  /** Largest peak-to-trough decline over the window, as a negative percentage. */
  maxDrawdownPercent: number;
  /** Decline from the running peak as of the last bar. */
  currentDrawdownPercent: number;
  peakIndex: number;
  troughIndex: number;
};

export function maxDrawdown(closes: number[]): DrawdownResult | null {
  if (closes.length < 2) return null;
  let peak = closes[0];
  let peakIndex = 0;
  let worst = 0;
  let worstPeak = 0;
  let worstTrough = 0;

  closes.forEach((close, index) => {
    if (close > peak) {
      peak = close;
      peakIndex = index;
    }
    const decline = peak ? (close - peak) / peak : 0;
    if (decline < worst) {
      worst = decline;
      worstPeak = peakIndex;
      worstTrough = index;
    }
  });

  const runningPeak = Math.max(...closes);
  const last = closes.at(-1) ?? 0;
  return {
    maxDrawdownPercent: worst * 100,
    currentDrawdownPercent: runningPeak ? ((last - runningPeak) / runningPeak) * 100 : 0,
    peakIndex: worstPeak,
    troughIndex: worstTrough,
  };
}

/** Pearson correlation over two equal-length series. */
export function pearson(left: number[], right: number[]): number | null {
  if (left.length < 3 || left.length !== right.length) return null;
  const leftMean = mean(left);
  const rightMean = mean(right);
  const numerator = left.reduce((total, value, index) => total + (value - leftMean) * (right[index] - rightMean), 0);
  const leftSpread = Math.sqrt(left.reduce((total, value) => total + (value - leftMean) ** 2, 0));
  const rightSpread = Math.sqrt(right.reduce((total, value) => total + (value - rightMean) ** 2, 0));
  if (!leftSpread || !rightSpread) return null;
  return numerator / (leftSpread * rightSpread);
}

/** Ordinary least squares slope and intercept of `y` on `x`. */
export function linearRegression(x: number[], y: number[]): { slope: number; intercept: number; r2: number } | null {
  if (x.length < 3 || x.length !== y.length) return null;
  const xMean = mean(x);
  const yMean = mean(y);
  const covariance = x.reduce((total, value, index) => total + (value - xMean) * (y[index] - yMean), 0);
  const variance = x.reduce((total, value) => total + (value - xMean) ** 2, 0);
  if (!variance) return null;
  const slope = covariance / variance;
  const intercept = yMean - slope * xMean;
  const totalSumSquares = y.reduce((total, value) => total + (value - yMean) ** 2, 0);
  const residualSumSquares = y.reduce((total, value, index) => total + (value - (slope * x[index] + intercept)) ** 2, 0);
  return { slope, intercept, r2: totalSumSquares ? 1 - residualSumSquares / totalSumSquares : 0 };
}

/**
 * Beta and alpha of an instrument against a benchmark.
 *
 * Both series must be aligned by date before being passed in; misaligned
 * returns produce a meaningless beta.
 */
export function betaAgainst(assetReturns: number[], benchmarkReturns: number[]): { beta: number; alpha: number } | null {
  const regression = linearRegression(benchmarkReturns, assetReturns);
  if (!regression) return null;
  // Alpha is annualised so it reads as an excess return per year.
  return { beta: regression.slope, alpha: regression.intercept * PERIODS_PER_YEAR * 100 };
}

/**
 * Z-score of the latest close against its own recent history.
 *
 * The core mean-reversion signal: how many standard deviations the price sits
 * from its rolling mean. Beyond ±2 is conventionally "stretched", but that is a
 * description of the distribution, not a prediction.
 */
export function zScore(closes: number[], window = 20): number | null {
  const slice = closes.slice(-window);
  if (slice.length < window) return null;
  const deviation = standardDeviation(slice);
  if (deviation === null || deviation === 0) return null;
  return ((closes.at(-1) as number) - mean(slice)) / deviation;
}

/**
 * Hurst exponent via rescaled range, estimating series memory.
 *
 * H ≈ 0.5 random walk · H < 0.5 mean-reverting · H > 0.5 trending. This is an
 * estimate over a short window and should be read as a tendency, not a fact.
 */
export function hurstExponent(closes: number[]): number | null {
  const returns = logReturns(closes);
  if (returns.length < 64) return null;

  const points: Array<{ x: number; y: number }> = [];
  for (let size = 8; size <= Math.floor(returns.length / 2); size *= 2) {
    const chunks = Math.floor(returns.length / size);
    const rescaledRanges: number[] = [];

    for (let chunk = 0; chunk < chunks; chunk++) {
      const slice = returns.slice(chunk * size, (chunk + 1) * size);
      const sliceMean = mean(slice);
      let cumulative = 0;
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (const value of slice) {
        cumulative += value - sliceMean;
        min = Math.min(min, cumulative);
        max = Math.max(max, cumulative);
      }
      const deviation = standardDeviation(slice, false);
      if (deviation && deviation > 0) rescaledRanges.push((max - min) / deviation);
    }

    if (rescaledRanges.length) points.push({ x: Math.log(size), y: Math.log(mean(rescaledRanges)) });
  }

  if (points.length < 3) return null;
  const regression = linearRegression(points.map(p => p.x), points.map(p => p.y));
  return regression ? regression.slope : null;
}

/**
 * Half-life of mean reversion, in periods, from an Ornstein–Uhlenbeck fit.
 *
 * Regresses the change in price on the prior level; a negative slope means the
 * series pulls back toward its mean, and the half-life is how long that takes.
 * Returns null when the series is trending (non-negative slope), where a
 * half-life has no meaning.
 */
export function meanReversionHalfLife(closes: number[]): number | null {
  if (closes.length < 30) return null;
  const lagged = closes.slice(0, -1);
  const deltas = closes.slice(1).map((close, index) => close - closes[index]);
  const regression = linearRegression(lagged, deltas);
  if (!regression || regression.slope >= 0) return null;

  const halfLife = -Math.log(2) / regression.slope;
  if (!Number.isFinite(halfLife) || halfLife <= 0) return null;

  // A half-life longer than the sample cannot have been observed in it. A
  // trending series produces a slope that is negative only by floating-point
  // noise, which yields an astronomically large and meaningless half-life —
  // rejecting anything beyond the window keeps that out of the UI.
  return halfLife <= closes.length ? halfLife : null;
}

/** Skewness and kurtosis of the return distribution. */
export function returnDistribution(closes: number[]): { skewness: number; kurtosis: number } | null {
  const returns = simpleReturns(closes);
  if (returns.length < 30) return null;
  const average = mean(returns);
  const deviation = standardDeviation(returns, false);
  if (!deviation) return null;
  const n = returns.length;
  const skewness = returns.reduce((total, value) => total + ((value - average) / deviation) ** 3, 0) / n;
  // Excess kurtosis: 0 for a normal distribution, positive for fat tails.
  const kurtosis = returns.reduce((total, value) => total + ((value - average) / deviation) ** 4, 0) / n - 3;
  return { skewness, kurtosis };
}

/**
 * Historical Value at Risk — the loss the worst `1 - confidence` of days exceed.
 *
 * Empirical, not parametric: it reads the actual return distribution rather
 * than assuming normality, which understates tail risk in markets.
 */
export function valueAtRisk(closes: number[], confidence = 0.95): number | null {
  const returns = simpleReturns(closes);
  if (returns.length < 30) return null;
  const sorted = [...returns].sort((a, b) => a - b);
  const index = Math.floor((1 - confidence) * sorted.length);
  return sorted[Math.max(0, index)] * 100;
}

/** Average of the losses beyond VaR — expected shortfall. */
export function conditionalValueAtRisk(closes: number[], confidence = 0.95): number | null {
  const returns = simpleReturns(closes);
  if (returns.length < 30) return null;
  const sorted = [...returns].sort((a, b) => a - b);
  const cutoff = Math.max(1, Math.floor((1 - confidence) * sorted.length));
  return mean(sorted.slice(0, cutoff)) * 100;
}

/** Cumulative return over the last `periods` bars, as a percentage. */
export function momentum(closes: number[], periods: number): number | null {
  if (closes.length <= periods) return null;
  const start = closes[closes.length - 1 - periods];
  const end = closes.at(-1) as number;
  return start ? ((end - start) / start) * 100 : null;
}

export type QuantSnapshot = {
  realisedVolatility30d: number | null;
  realisedVolatility90d: number | null;
  sharpe: number | null;
  sortino: number | null;
  maxDrawdownPercent: number | null;
  currentDrawdownPercent: number | null;
  zScore20: number | null;
  hurst: number | null;
  halfLifeDays: number | null;
  skewness: number | null;
  excessKurtosis: number | null;
  var95: number | null;
  cvar95: number | null;
  momentum1m: number | null;
  momentum3m: number | null;
  momentum6m: number | null;
  momentum12m: number | null;
  /** How the numbers above read together, in plain terms. */
  regime: "mean-reverting" | "trending" | "random-walk" | "insufficient-data";
  sampleSize: number;
};

/** Builds the full quantitative profile for one instrument. */
export function buildQuantSnapshot(candles: Candle[], riskFreeRate = 0): QuantSnapshot {
  const closes = candles.map(candle => candle.close).filter(Number.isFinite);
  const drawdown = maxDrawdown(closes);
  const distribution = returnDistribution(closes);
  const hurst = hurstExponent(closes);

  const regime: QuantSnapshot["regime"] =
    hurst === null
      ? "insufficient-data"
      : hurst < 0.45
        ? "mean-reverting"
        : hurst > 0.55
          ? "trending"
          : "random-walk";

  return {
    realisedVolatility30d: realisedVolatility(closes, 30),
    realisedVolatility90d: realisedVolatility(closes, 90),
    sharpe: sharpeRatio(closes, riskFreeRate),
    sortino: sortinoRatio(closes, riskFreeRate),
    maxDrawdownPercent: drawdown?.maxDrawdownPercent ?? null,
    currentDrawdownPercent: drawdown?.currentDrawdownPercent ?? null,
    zScore20: zScore(closes, 20),
    hurst,
    halfLifeDays: meanReversionHalfLife(closes),
    skewness: distribution?.skewness ?? null,
    excessKurtosis: distribution?.kurtosis ?? null,
    var95: valueAtRisk(closes),
    cvar95: conditionalValueAtRisk(closes),
    momentum1m: momentum(closes, 21),
    momentum3m: momentum(closes, 63),
    momentum6m: momentum(closes, 126),
    momentum12m: momentum(closes, 252),
    regime,
    sampleSize: closes.length,
  };
}
