/**
 * Extended technical indicators.
 *
 * `server/technical.ts` holds the original core set and the consolidated
 * Buy/Sell/Neutral signal. This module adds the wider battery — trend strength,
 * volume-weighted flow, channel systems, and oscillators — computed from the
 * same standardised candles.
 *
 * Every function returns `null` when the series is too short, so an indicator
 * is never approximated from insufficient history.
 */

import type { Candle } from "../technical";
import { mean, standardDeviation } from "./statistics";

const last = <T,>(values: T[]): T | undefined => values[values.length - 1];

/** Wilder's smoothing — the recursive average used by ADX, RSI, and ATR. */
function wilderSmooth(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const output: number[] = [];
  let accumulator = values.slice(0, period).reduce((total, value) => total + value, 0);
  output.push(accumulator);
  for (let index = period; index < values.length; index++) {
    accumulator = accumulator - accumulator / period + values[index];
    output.push(accumulator);
  }
  return output;
}

function trueRanges(candles: Candle[]): number[] {
  return candles.slice(1).map((candle, index) => {
    const previousClose = candles[index].close;
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  });
}

/**
 * Average Directional Index — trend *strength*, regardless of direction.
 *
 * Above 25 is conventionally a trending market and below 20 a ranging one.
 * `+DI` above `−DI` says the trend is up; ADX alone never says direction.
 */
export function adx(candles: Candle[], period = 14): { adx: number; plusDi: number; minusDi: number } | null {
  if (candles.length < period * 2 + 1) return null;

  const plusMoves: number[] = [];
  const minusMoves: number[] = [];
  for (let index = 1; index < candles.length; index++) {
    const upMove = candles[index].high - candles[index - 1].high;
    const downMove = candles[index - 1].low - candles[index].low;
    // Only the larger of the two directional moves counts, and only if positive.
    plusMoves.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusMoves.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  const ranges = trueRanges(candles);
  const smoothedRange = wilderSmooth(ranges, period);
  const smoothedPlus = wilderSmooth(plusMoves, period);
  const smoothedMinus = wilderSmooth(minusMoves, period);
  if (!smoothedRange.length) return null;

  const dxSeries: number[] = [];
  for (let index = 0; index < smoothedRange.length; index++) {
    const range = smoothedRange[index];
    if (!range) continue;
    const plusDi = (smoothedPlus[index] / range) * 100;
    const minusDi = (smoothedMinus[index] / range) * 100;
    const sum = plusDi + minusDi;
    if (sum) dxSeries.push((Math.abs(plusDi - minusDi) / sum) * 100);
  }
  if (dxSeries.length < period) return null;

  const finalRange = last(smoothedRange) as number;
  return {
    adx: mean(dxSeries.slice(-period)),
    plusDi: finalRange ? ((last(smoothedPlus) as number) / finalRange) * 100 : 0,
    minusDi: finalRange ? ((last(smoothedMinus) as number) / finalRange) * 100 : 0,
  };
}

/** Commodity Channel Index — deviation from the typical price. */
export function cci(candles: Candle[], period = 20): number | null {
  if (candles.length < period) return null;
  const typical = candles.slice(-period).map(candle => (candle.high + candle.low + candle.close) / 3);
  const average = mean(typical);
  const meanDeviation = mean(typical.map(value => Math.abs(value - average)));
  if (!meanDeviation) return null;
  return ((last(typical) as number) - average) / (0.015 * meanDeviation);
}

/**
 * Money Flow Index — RSI weighted by volume.
 *
 * Because it uses volume, it reads participation rather than price alone, which
 * is what makes it useful for spotting moves that lack real money behind them.
 */
export function moneyFlowIndex(candles: Candle[], period = 14): number | null {
  if (candles.length < period + 1) return null;
  const slice = candles.slice(-(period + 1));
  let positive = 0;
  let negative = 0;
  for (let index = 1; index < slice.length; index++) {
    const typical = (slice[index].high + slice[index].low + slice[index].close) / 3;
    const previousTypical = (slice[index - 1].high + slice[index - 1].low + slice[index - 1].close) / 3;
    const flow = typical * slice[index].volume;
    if (typical > previousTypical) positive += flow;
    else if (typical < previousTypical) negative += flow;
  }
  if (!negative) return positive ? 100 : null;
  return 100 - 100 / (1 + positive / negative);
}

/** Williams %R — position within the recent range, scaled −100…0. */
export function williamsR(candles: Candle[], period = 14): number | null {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  const high = Math.max(...slice.map(candle => candle.high));
  const low = Math.min(...slice.map(candle => candle.low));
  if (high === low) return null;
  return ((high - (last(slice) as Candle).close) / (high - low)) * -100;
}

/** Aroon — how recently the window's extremes occurred. */
export function aroon(candles: Candle[], period = 25): { up: number; down: number; oscillator: number } | null {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  let highestIndex = 0;
  let lowestIndex = 0;
  slice.forEach((candle, index) => {
    if (candle.high >= slice[highestIndex].high) highestIndex = index;
    if (candle.low <= slice[lowestIndex].low) lowestIndex = index;
  });
  const up = ((highestIndex + 1) / period) * 100;
  const down = ((lowestIndex + 1) / period) * 100;
  return { up, down, oscillator: up - down };
}

/** Volume-Weighted Average Price over the window — the average price money paid. */
export function vwap(candles: Candle[], period = 20): number | null {
  const slice = candles.slice(-period);
  if (slice.length < 2) return null;
  let volumePrice = 0;
  let totalVolume = 0;
  for (const candle of slice) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    volumePrice += typical * candle.volume;
    totalVolume += candle.volume;
  }
  return totalVolume ? volumePrice / totalVolume : null;
}

/** Chaikin Money Flow — where each bar closed within its own range, volume-weighted. */
export function chaikinMoneyFlow(candles: Candle[], period = 20): number | null {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  let flowVolume = 0;
  let totalVolume = 0;
  for (const candle of slice) {
    const range = candle.high - candle.low;
    // A bar with no range carries no information about buying or selling pressure.
    if (!range) continue;
    const multiplier = ((candle.close - candle.low) - (candle.high - candle.close)) / range;
    flowVolume += multiplier * candle.volume;
    totalVolume += candle.volume;
  }
  return totalVolume ? flowVolume / totalVolume : null;
}

/** Keltner Channels — an ATR envelope around an EMA. */
export function keltnerChannels(
  candles: Candle[],
  period = 20,
  multiplier = 2,
): { upper: number; middle: number; lower: number } | null {
  if (candles.length < period + 1) return null;
  const closes = candles.map(candle => candle.close);
  const factor = 2 / (period + 1);
  let ema = mean(closes.slice(0, period));
  for (let index = period; index < closes.length; index++) ema += factor * (closes[index] - ema);
  const ranges = trueRanges(candles).slice(-period);
  const atr = mean(ranges);
  return { upper: ema + multiplier * atr, middle: ema, lower: ema - multiplier * atr };
}

/** Donchian Channels — the highest high and lowest low of the window. */
export function donchianChannels(
  candles: Candle[],
  period = 20,
): { upper: number; middle: number; lower: number } | null {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  const upper = Math.max(...slice.map(candle => candle.high));
  const lower = Math.min(...slice.map(candle => candle.low));
  return { upper, middle: (upper + lower) / 2, lower };
}

/** Rate of Change — percentage move over `period` bars. */
export function rateOfChange(candles: Candle[], period = 12): number | null {
  if (candles.length <= period) return null;
  const past = candles[candles.length - 1 - period].close;
  return past ? (((last(candles) as Candle).close - past) / past) * 100 : null;
}

/**
 * Stochastic RSI — a stochastic oscillator applied to RSI itself.
 *
 * More sensitive than either alone, which means more signals and more noise.
 */
export function stochasticRsi(candles: Candle[], period = 14): number | null {
  const closes = candles.map(candle => candle.close);
  if (closes.length < period * 2 + 1) return null;

  const rsiSeries: number[] = [];
  for (let end = period + 1; end <= closes.length; end++) {
    const window = closes.slice(end - period - 1, end);
    let gains = 0;
    let losses = 0;
    for (let index = 1; index < window.length; index++) {
      const change = window[index] - window[index - 1];
      if (change > 0) gains += change;
      else losses -= change;
    }
    const averageGain = gains / period;
    const averageLoss = losses / period;
    rsiSeries.push(averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss));
  }

  const recent = rsiSeries.slice(-period);
  if (recent.length < period) return null;
  const high = Math.max(...recent);
  const low = Math.min(...recent);
  if (high === low) return null;
  return (((last(recent) as number) - low) / (high - low)) * 100;
}

/** Bollinger Band width as a percentage of the mean — a volatility-squeeze gauge. */
export function bollingerBandwidth(candles: Candle[], period = 20, deviations = 2): number | null {
  const closes = candles.slice(-period).map(candle => candle.close);
  if (closes.length < period) return null;
  const average = mean(closes);
  const deviation = standardDeviation(closes, false);
  if (deviation === null || !average) return null;
  return ((2 * deviations * deviation) / average) * 100;
}

/** How today's volume compares with its own recent average, as a multiple. */
export function relativeVolume(candles: Candle[], period = 20): number | null {
  if (candles.length < period + 1) return null;
  const history = candles.slice(-(period + 1), -1).map(candle => candle.volume);
  const average = mean(history);
  return average ? (last(candles) as Candle).volume / average : null;
}

export type IndicatorSnapshot = {
  adx: number | null;
  plusDi: number | null;
  minusDi: number | null;
  cci: number | null;
  moneyFlowIndex: number | null;
  williamsR: number | null;
  aroonOscillator: number | null;
  vwap: number | null;
  chaikinMoneyFlow: number | null;
  keltnerUpper: number | null;
  keltnerLower: number | null;
  donchianUpper: number | null;
  donchianLower: number | null;
  rateOfChange: number | null;
  stochasticRsi: number | null;
  bollingerBandwidth: number | null;
  relativeVolume: number | null;
  /** Trend strength read from ADX, stated in words. */
  trendStrength: "strong" | "moderate" | "weak" | "unknown";
  trendDirection: "up" | "down" | "flat" | "unknown";
};

export function buildIndicatorSnapshot(candles: Candle[]): IndicatorSnapshot {
  const directional = adx(candles);
  const aroonValues = aroon(candles);
  const keltner = keltnerChannels(candles);
  const donchian = donchianChannels(candles);

  const trendStrength: IndicatorSnapshot["trendStrength"] =
    directional === null ? "unknown" : directional.adx >= 25 ? "strong" : directional.adx >= 20 ? "moderate" : "weak";

  const trendDirection: IndicatorSnapshot["trendDirection"] =
    directional === null
      ? "unknown"
      : Math.abs(directional.plusDi - directional.minusDi) < 2
        ? "flat"
        : directional.plusDi > directional.minusDi
          ? "up"
          : "down";

  return {
    adx: directional?.adx ?? null,
    plusDi: directional?.plusDi ?? null,
    minusDi: directional?.minusDi ?? null,
    cci: cci(candles),
    moneyFlowIndex: moneyFlowIndex(candles),
    williamsR: williamsR(candles),
    aroonOscillator: aroonValues?.oscillator ?? null,
    vwap: vwap(candles),
    chaikinMoneyFlow: chaikinMoneyFlow(candles),
    keltnerUpper: keltner?.upper ?? null,
    keltnerLower: keltner?.lower ?? null,
    donchianUpper: donchian?.upper ?? null,
    donchianLower: donchian?.lower ?? null,
    rateOfChange: rateOfChange(candles),
    stochasticRsi: stochasticRsi(candles),
    bollingerBandwidth: bollingerBandwidth(candles),
    relativeVolume: relativeVolume(candles),
    trendStrength,
    trendDirection,
  };
}
