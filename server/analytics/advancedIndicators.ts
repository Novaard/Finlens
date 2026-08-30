/**
 * The second layer of technical indicators.
 *
 * `technical.ts` covers the classics (SMA, EMA, RSI, MACD, Bollinger,
 * stochastic, ATR, OBV, Ichimoku) and `indicators.ts` covers the common
 * secondary set (ADX, CCI, MFI, Williams %R, Aroon, VWAP, CMF, Keltner,
 * Donchian, ROC, StochRSI, relative volume). This module adds what a reader
 * comparing FinLens to a professional terminal would still find missing:
 * trailing-stop systems, pivot and retracement levels, and the oscillators that
 * measure trend quality rather than direction.
 *
 * Every function returns `null` rather than a padded or partial value when the
 * series is too short. A moving average of four candles labelled as a 20-period
 * average is a lie, and the whole point of these panels is that a reader can
 * trust the label.
 */

export type Candle = { high: number; low: number; close: number; open?: number; volume?: number };

const last = <T,>(values: T[]): T | null => (values.length ? values[values.length - 1] : null);

const finite = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** True range for one candle against the previous close. */
const trueRange = (candle: Candle, previousClose: number): number =>
  Math.max(
    candle.high - candle.low,
    Math.abs(candle.high - previousClose),
    Math.abs(candle.low - previousClose),
  );

/** Wilder's smoothing, the averaging every one of these indicators assumes. */
function wilder(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const output: number[] = [];
  let running = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  output.push(running);
  for (let index = period; index < values.length; index += 1) {
    running = (running * (period - 1) + values[index]) / period;
    output.push(running);
  }
  return output;
}

// ------------------------------------------------------------ trend systems

export type ParabolicSar = {
  value: number;
  /** Which side of price the stop currently sits on. */
  trend: "rising" | "falling";
  /** Distance from the close, as a percentage of price. */
  distancePercent: number;
};

/**
 * Parabolic SAR — a trailing stop that accelerates as a trend extends.
 *
 * Standard Wilder parameters: step 0.02, maximum 0.2. The value is where the
 * stop sits *now*; it says nothing about whether the trend will continue.
 */
export function parabolicSar(candles: Candle[], step = 0.02, maximum = 0.2): ParabolicSar | null {
  if (candles.length < 5) return null;

  let rising = candles[1].close >= candles[0].close;
  let sar = rising ? candles[0].low : candles[0].high;
  let extreme = rising ? candles[1].high : candles[1].low;
  let acceleration = step;

  for (let index = 2; index < candles.length; index += 1) {
    const candle = candles[index];
    sar = sar + acceleration * (extreme - sar);

    if (rising) {
      // The stop may never move above the last two lows.
      sar = Math.min(sar, candles[index - 1].low, candles[index - 2].low);
      if (candle.low < sar) {
        rising = false;
        sar = extreme;
        extreme = candle.low;
        acceleration = step;
      } else if (candle.high > extreme) {
        extreme = candle.high;
        acceleration = Math.min(acceleration + step, maximum);
      }
    } else {
      sar = Math.max(sar, candles[index - 1].high, candles[index - 2].high);
      if (candle.high > sar) {
        rising = true;
        sar = extreme;
        extreme = candle.high;
        acceleration = step;
      } else if (candle.low < extreme) {
        extreme = candle.low;
        acceleration = Math.min(acceleration + step, maximum);
      }
    }
  }

  const close = candles[candles.length - 1].close;
  return {
    value: sar,
    trend: rising ? "rising" : "falling",
    distancePercent: close === 0 ? 0 : ((close - sar) / close) * 100,
  };
}

export type Supertrend = {
  value: number;
  trend: "up" | "down";
  /** The band the stop is currently tracking. */
  band: "lower" | "upper";
};

/**
 * Supertrend — an ATR-banded trailing stop.
 *
 * The band only ever ratchets in the direction of the trend, which is what
 * separates it from a plain ATR envelope.
 */
export function supertrend(candles: Candle[], period = 10, multiplier = 3): Supertrend | null {
  if (candles.length < period + 2) return null;

  const ranges: number[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    ranges.push(trueRange(candles[index], candles[index - 1].close));
  }
  const atrSeries = wilder(ranges, period);
  if (!atrSeries.length) return null;

  // Align the ATR series with its candles: the first ATR value covers the
  // candle at `period` (one offset for the range series, one for the window).
  const offset = candles.length - atrSeries.length;
  let upper = 0;
  let lower = 0;
  let trendUp = true;

  for (let index = 0; index < atrSeries.length; index += 1) {
    const candle = candles[offset + index];
    const mid = (candle.high + candle.low) / 2;
    const basicUpper = mid + multiplier * atrSeries[index];
    const basicLower = mid - multiplier * atrSeries[index];
    const previousClose = candles[offset + index - 1]?.close ?? candle.close;

    upper = index === 0 || basicUpper < upper || previousClose > upper ? basicUpper : upper;
    lower = index === 0 || basicLower > lower || previousClose < lower ? basicLower : lower;

    if (candle.close > upper) trendUp = true;
    else if (candle.close < lower) trendUp = false;
  }

  return { value: trendUp ? lower : upper, trend: trendUp ? "up" : "down", band: trendUp ? "lower" : "upper" };
}

// ------------------------------------------------------- levels and ranges

export type PivotLevels = {
  method: "classic" | "fibonacci";
  pivot: number;
  resistance: [number, number, number];
  support: [number, number, number];
  /** Where the last close sits relative to the pivot. */
  position: "above-pivot" | "below-pivot" | "at-pivot";
};

/**
 * Pivot points from the previous complete period.
 *
 * Both variants are computed from the same prior high/low/close; they differ
 * only in the multipliers applied to the range.
 */
export function pivotPoints(previous: Candle, lastClose: number, method: "classic" | "fibonacci" = "classic"): PivotLevels {
  const pivot = (previous.high + previous.low + previous.close) / 3;
  const range = previous.high - previous.low;

  const resistance: [number, number, number] =
    method === "classic"
      ? [2 * pivot - previous.low, pivot + range, previous.high + 2 * (pivot - previous.low)]
      : [pivot + 0.382 * range, pivot + 0.618 * range, pivot + range];
  const support: [number, number, number] =
    method === "classic"
      ? [2 * pivot - previous.high, pivot - range, previous.low - 2 * (previous.high - pivot)]
      : [pivot - 0.382 * range, pivot - 0.618 * range, pivot - range];

  return {
    method,
    pivot,
    resistance,
    support,
    position: lastClose > pivot ? "above-pivot" : lastClose < pivot ? "below-pivot" : "at-pivot",
  };
}

export type FibonacciLevels = {
  high: number;
  low: number;
  direction: "retracement-from-high" | "retracement-from-low";
  levels: Array<{ ratio: number; price: number }>;
  /** Which two levels the last close sits between, if any. */
  between: { lower: number; upper: number } | null;
};

/**
 * Fibonacci retracement over the lookback window's own high and low.
 *
 * The direction is taken from which extreme came last: retracing a rally is a
 * different reading from retracing a decline, and mixing them up inverts every
 * level.
 */
export function fibonacciRetracement(candles: Candle[], lookback = 120): FibonacciLevels | null {
  const window = candles.slice(-lookback);
  if (window.length < 10) return null;

  let highIndex = 0;
  let lowIndex = 0;
  for (let index = 1; index < window.length; index += 1) {
    if (window[index].high > window[highIndex].high) highIndex = index;
    if (window[index].low < window[lowIndex].low) lowIndex = index;
  }

  const high = window[highIndex].high;
  const low = window[lowIndex].low;
  if (!(high > low)) return null;

  const fromHigh = highIndex > lowIndex;
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const levels = ratios.map(ratio => ({
    ratio,
    price: fromHigh ? high - (high - low) * ratio : low + (high - low) * ratio,
  }));

  const close = window[window.length - 1].close;
  const sorted = [...levels].sort((left, right) => left.price - right.price);
  let between: FibonacciLevels["between"] = null;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    if (close >= sorted[index].price && close <= sorted[index + 1].price) {
      between = { lower: sorted[index].ratio, upper: sorted[index + 1].ratio };
      break;
    }
  }

  return { high, low, direction: fromHigh ? "retracement-from-high" : "retracement-from-low", levels, between };
}

// --------------------------------------------------------------- oscillators

/** TRIX — the rate of change of a triple-smoothed EMA, in percent. */
export function trix(closes: number[], period = 15): number | null {
  if (closes.length < period * 3 + 1) return null;
  const smooth = (values: number[]) => {
    const multiplier = 2 / (period + 1);
    const output: number[] = [values.slice(0, period).reduce((sum, value) => sum + value, 0) / period];
    for (let index = period; index < values.length; index += 1) {
      output.push((values[index] - output[output.length - 1]) * multiplier + output[output.length - 1]);
    }
    return output;
  };
  const triple = smooth(smooth(smooth(closes)));
  if (triple.length < 2) return null;
  const previous = triple[triple.length - 2];
  return previous === 0 ? null : ((triple[triple.length - 1] - previous) / previous) * 100;
}

/**
 * Ultimate Oscillator — momentum across three horizons at once.
 *
 * Weighted 4:2:1 toward the shortest window, which is what stops it whipsawing
 * the way a single-period oscillator does.
 */
export function ultimateOscillator(candles: Candle[], short = 7, medium = 14, long = 28): number | null {
  if (candles.length < long + 1) return null;

  const buyingPressure: number[] = [];
  const ranges: number[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    const previousClose = candles[index - 1].close;
    const trueLow = Math.min(candles[index].low, previousClose);
    buyingPressure.push(candles[index].close - trueLow);
    ranges.push(trueRange(candles[index], previousClose));
  }

  const average = (period: number): number | null => {
    if (buyingPressure.length < period) return null;
    const bp = buyingPressure.slice(-period).reduce((sum, value) => sum + value, 0);
    const tr = ranges.slice(-period).reduce((sum, value) => sum + value, 0);
    return tr === 0 ? null : bp / tr;
  };

  const a = average(short);
  const b = average(medium);
  const c = average(long);
  if (a === null || b === null || c === null) return null;
  return ((4 * a + 2 * b + c) / 7) * 100;
}

export type VortexReading = { positive: number; negative: number; trend: "up" | "down" | "flat" };

/** Vortex indicator — competing up and down movement over the same window. */
export function vortex(candles: Candle[], period = 14): VortexReading | null {
  if (candles.length < period + 1) return null;

  let positiveMovement = 0;
  let negativeMovement = 0;
  let range = 0;
  for (let index = candles.length - period; index < candles.length; index += 1) {
    const current = candles[index];
    const previous = candles[index - 1];
    positiveMovement += Math.abs(current.high - previous.low);
    negativeMovement += Math.abs(current.low - previous.high);
    range += trueRange(current, previous.close);
  }
  if (range === 0) return null;

  const positive = positiveMovement / range;
  const negative = negativeMovement / range;
  const gap = Math.abs(positive - negative);
  return { positive, negative, trend: gap < 0.05 ? "flat" : positive > negative ? "up" : "down" };
}

/**
 * Choppiness Index — 0 to 100, where high means range-bound.
 *
 * This measures trend *quality*, not direction, which is why it pairs with ADX
 * rather than replacing it.
 */
export function choppinessIndex(candles: Candle[], period = 14): number | null {
  if (candles.length < period + 1) return null;

  let rangeSum = 0;
  for (let index = candles.length - period; index < candles.length; index += 1) {
    rangeSum += trueRange(candles[index], candles[index - 1].close);
  }
  const window = candles.slice(-period);
  const high = Math.max(...window.map(candle => candle.high));
  const low = Math.min(...window.map(candle => candle.low));
  if (high === low || rangeSum === 0) return null;

  return (100 * Math.log10(rangeSum / (high - low))) / Math.log10(period);
}

export type ElderRay = { bullPower: number; bearPower: number; reading: "bullish" | "bearish" | "mixed" };

/** Elder Ray — how far buyers and sellers push price beyond a 13-period EMA. */
export function elderRay(candles: Candle[], period = 13): ElderRay | null {
  if (candles.length < period) return null;
  const closes = candles.map(candle => candle.close);
  const multiplier = 2 / (period + 1);
  let value = closes.slice(0, period).reduce((sum, close) => sum + close, 0) / period;
  for (let index = period; index < closes.length; index += 1) {
    value = (closes[index] - value) * multiplier + value;
  }
  const latest = candles[candles.length - 1];
  const bullPower = latest.high - value;
  const bearPower = latest.low - value;
  return {
    bullPower,
    bearPower,
    reading: bullPower > 0 && bearPower > 0 ? "bullish" : bullPower < 0 && bearPower < 0 ? "bearish" : "mixed",
  };
}

/** Accumulation/Distribution line — volume weighted by where price closed. */
export function accumulationDistribution(candles: Candle[]): number | null {
  let line = 0;
  let counted = 0;
  for (const candle of candles) {
    const volume = finite(candle.volume);
    const range = candle.high - candle.low;
    if (volume === null || range === 0) continue;
    line += ((candle.close - candle.low - (candle.high - candle.close)) / range) * volume;
    counted += 1;
  }
  return counted === 0 ? null : line;
}

/** Force Index — price change scaled by the volume behind it. */
export function forceIndex(candles: Candle[], period = 13): number | null {
  if (candles.length < period + 1) return null;
  const raw: number[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    const volume = finite(candles[index].volume);
    if (volume === null) return null;
    raw.push((candles[index].close - candles[index - 1].close) * volume);
  }
  const multiplier = 2 / (period + 1);
  let value = raw.slice(0, period).reduce((sum, entry) => sum + entry, 0) / period;
  for (let index = period; index < raw.length; index += 1) {
    value = (raw[index] - value) * multiplier + value;
  }
  return value;
}

/**
 * Detrended Price Oscillator — price against a shifted moving average.
 *
 * Removing the trend is the point: it isolates the cycle rather than the drift.
 */
export function detrendedPriceOscillator(closes: number[], period = 20): number | null {
  const shift = Math.floor(period / 2) + 1;
  if (closes.length < period + shift) return null;
  const window = closes.slice(-(period + shift), -shift);
  const average = window.reduce((sum, close) => sum + close, 0) / window.length;
  return closes[closes.length - 1 - shift] - average;
}

/** Annualised historical volatility from daily log returns, in percent. */
export function historicalVolatility(closes: number[], period = 21, tradingDays = 252): number | null {
  if (closes.length < period + 1) return null;
  const returns: number[] = [];
  for (let index = closes.length - period; index < closes.length; index += 1) {
    const previous = closes[index - 1];
    if (previous <= 0 || closes[index] <= 0) return null;
    returns.push(Math.log(closes[index] / previous));
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(tradingDays) * 100;
}

// ---------------------------------------------------------------- snapshot

export type AdvancedIndicatorSnapshot = {
  parabolicSar: ParabolicSar | null;
  supertrend: Supertrend | null;
  pivots: PivotLevels | null;
  fibonacciPivots: PivotLevels | null;
  fibonacci: FibonacciLevels | null;
  trix: number | null;
  ultimateOscillator: number | null;
  vortex: VortexReading | null;
  choppiness: number | null;
  elderRay: ElderRay | null;
  accumulationDistribution: number | null;
  forceIndex: number | null;
  detrendedPriceOscillator: number | null;
  historicalVolatility21d: number | null;
  historicalVolatility63d: number | null;
  /** Indicators that could not be computed, and why. */
  unavailable: string[];
};

/**
 * Everything in this module for one series.
 *
 * The `unavailable` list is deliberate: a reader should be able to see that an
 * indicator is missing because the history is too short, rather than wondering
 * whether the panel is broken.
 */
export function buildAdvancedSnapshot(candles: Candle[]): AdvancedIndicatorSnapshot {
  const closes = candles.map(candle => candle.close);
  const previous = candles.length >= 2 ? candles[candles.length - 2] : null;
  const lastClose = last(closes);

  const snapshot: AdvancedIndicatorSnapshot = {
    parabolicSar: parabolicSar(candles),
    supertrend: supertrend(candles),
    pivots: previous && lastClose !== null ? pivotPoints(previous, lastClose, "classic") : null,
    fibonacciPivots: previous && lastClose !== null ? pivotPoints(previous, lastClose, "fibonacci") : null,
    fibonacci: fibonacciRetracement(candles),
    trix: trix(closes),
    ultimateOscillator: ultimateOscillator(candles),
    vortex: vortex(candles),
    choppiness: choppinessIndex(candles),
    elderRay: elderRay(candles),
    accumulationDistribution: accumulationDistribution(candles),
    forceIndex: forceIndex(candles),
    detrendedPriceOscillator: detrendedPriceOscillator(closes),
    historicalVolatility21d: historicalVolatility(closes, 21),
    historicalVolatility63d: historicalVolatility(closes, 63),
    unavailable: [],
  };

  snapshot.unavailable = Object.entries(snapshot)
    .filter(([key, value]) => key !== "unavailable" && value === null)
    .map(([key]) => key);

  return snapshot;
}
