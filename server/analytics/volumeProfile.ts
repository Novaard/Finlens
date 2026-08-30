/**
 * Volume Profile — where trading actually happened, by price rather than time.
 *
 * This is the honest, computable part of "order flow" analysis. A real Depth of
 * Market view needs live level-2 exchange data, which no free equity feed
 * provides. What OHLCV *does* support is distributing each bar's volume across
 * the price range it covered, which reveals the levels that absorbed the most
 * activity — the Point of Control and Value Area that traders actually watch.
 *
 * The distribution is an approximation: a daily bar tells us the range and the
 * total volume, not the shape within it. FinLens spreads volume uniformly
 * across the bar's range, which is the standard treatment and is stated in the
 * UI rather than hidden.
 */

import type { Candle } from "../technical";

export type VolumeNode = {
  /** Lower bound of the price bucket. */
  priceLow: number;
  priceHigh: number;
  volume: number;
  /** Share of total volume in this bucket, 0..100. */
  percentOfTotal: number;
  /** True when the bucket falls inside the value area. */
  inValueArea: boolean;
};

export type VolumeProfile = {
  nodes: VolumeNode[];
  /** Price bucket holding the most volume — the Point of Control. */
  pointOfControl: number;
  /** Bounds containing `valueAreaPercent` of all volume, centred on the POC. */
  valueAreaHigh: number;
  valueAreaLow: number;
  valueAreaPercent: number;
  totalVolume: number;
  /** Where the latest close sits relative to the value area. */
  pricePosition: "above-value" | "inside-value" | "below-value";
  /** Buckets far below average volume — thin areas price often moves through fast. */
  lowVolumeNodes: Array<{ priceLow: number; priceHigh: number }>;
  binCount: number;
  periodStart: string | null;
  periodEnd: string | null;
  method: string;
};

/**
 * Builds a volume profile over the supplied candles.
 *
 * `bins` controls resolution: too few hides structure, too many spreads volume
 * so thinly that every bucket looks the same.
 */
export function buildVolumeProfile(candles: Candle[], bins = 40, valueAreaPercent = 70): VolumeProfile | null {
  const usable = candles.filter(candle => Number.isFinite(candle.high) && Number.isFinite(candle.low) && candle.volume > 0);
  if (usable.length < 10) return null;

  const high = Math.max(...usable.map(candle => candle.high));
  const low = Math.min(...usable.map(candle => candle.low));
  const span = high - low;
  if (span <= 0) return null;

  const bucketSize = span / bins;
  const buckets = new Array<number>(bins).fill(0);

  for (const candle of usable) {
    const candleRange = candle.high - candle.low;
    if (candleRange <= 0) {
      // A flat bar still traded: attribute all of it to its single price level.
      const index = Math.min(bins - 1, Math.max(0, Math.floor((candle.close - low) / bucketSize)));
      buckets[index] += candle.volume;
      continue;
    }

    const startIndex = Math.max(0, Math.floor((candle.low - low) / bucketSize));
    const endIndex = Math.min(bins - 1, Math.floor((candle.high - low) / bucketSize));

    // Spread the bar's volume across the buckets it spans, weighted by how much
    // of the bar's range each bucket covers.
    for (let index = startIndex; index <= endIndex; index++) {
      const bucketLow = low + index * bucketSize;
      const bucketHigh = bucketLow + bucketSize;
      const overlap = Math.min(candle.high, bucketHigh) - Math.max(candle.low, bucketLow);
      if (overlap > 0) buckets[index] += candle.volume * (overlap / candleRange);
    }
  }

  const totalVolume = buckets.reduce((total, value) => total + value, 0);
  if (totalVolume <= 0) return null;

  let pocIndex = 0;
  buckets.forEach((value, index) => {
    if (value > buckets[pocIndex]) pocIndex = index;
  });

  // Grow outward from the POC, always taking the richer neighbour, until the
  // accumulated volume reaches the target share. This is the standard
  // value-area construction.
  const target = totalVolume * (valueAreaPercent / 100);
  let lowerIndex = pocIndex;
  let upperIndex = pocIndex;
  let accumulated = buckets[pocIndex];

  while (accumulated < target && (lowerIndex > 0 || upperIndex < bins - 1)) {
    const below = lowerIndex > 0 ? buckets[lowerIndex - 1] : -1;
    const above = upperIndex < bins - 1 ? buckets[upperIndex + 1] : -1;
    if (above >= below) {
      upperIndex += 1;
      accumulated += Math.max(0, above);
    } else {
      lowerIndex -= 1;
      accumulated += Math.max(0, below);
    }
  }

  const valueAreaLow = low + lowerIndex * bucketSize;
  const valueAreaHigh = low + (upperIndex + 1) * bucketSize;
  const pointOfControl = low + (pocIndex + 0.5) * bucketSize;
  const lastClose = (usable.at(-1) as Candle).close;

  const averageBucket = totalVolume / bins;
  const nodes: VolumeNode[] = buckets.map((volume, index) => ({
    priceLow: low + index * bucketSize,
    priceHigh: low + (index + 1) * bucketSize,
    volume,
    percentOfTotal: (volume / totalVolume) * 100,
    inValueArea: index >= lowerIndex && index <= upperIndex,
  }));

  return {
    nodes,
    pointOfControl,
    valueAreaHigh,
    valueAreaLow,
    valueAreaPercent,
    totalVolume,
    pricePosition:
      lastClose > valueAreaHigh ? "above-value" : lastClose < valueAreaLow ? "below-value" : "inside-value",
    // A node under 30% of the average is thin enough that price historically
    // traversed it quickly rather than settling there.
    lowVolumeNodes: nodes
      .filter(node => node.volume < averageBucket * 0.3)
      .map(node => ({ priceLow: node.priceLow, priceHigh: node.priceHigh })),
    binCount: bins,
    periodStart: usable[0]?.timestamp ? new Date(usable[0].timestamp).toISOString() : null,
    periodEnd: usable.at(-1)?.timestamp ? new Date((usable.at(-1) as Candle).timestamp).toISOString() : null,
    method: "Each bar's volume is distributed uniformly across the price range it covered.",
  };
}

export type LiquidityObservation = {
  /** Bars where price pierced a prior extreme and closed back inside it. */
  sweeps: Array<{
    date: string;
    direction: "above-high" | "below-low";
    extreme: number;
    close: number;
    /** How far beyond the prior extreme the wick reached, in percent. */
    penetrationPercent: number;
    relativeVolume: number | null;
  }>;
  lookback: number;
  method: string;
  caveat: string;
};

/**
 * Flags bars that swept a prior extreme and closed back inside the range.
 *
 * This is the shape people mean by a "liquidity hunt" or stop run: price
 * pushes past an obvious level where stop orders rest, then reverses. On daily
 * candles it can only be *described after the fact* — confirming intent needs
 * tick and order-book data that no free feed provides. Treated as an
 * observation about past bars, never as a prediction.
 */
export function detectLiquiditySweeps(candles: Candle[], lookback = 20, minPenetration = 0.1): LiquidityObservation {
  const sweeps: LiquidityObservation["sweeps"] = [];

  for (let index = lookback; index < candles.length; index++) {
    const window = candles.slice(index - lookback, index);
    const candle = candles[index];
    const priorHigh = Math.max(...window.map(item => item.high));
    const priorLow = Math.min(...window.map(item => item.low));

    const averageVolume = window.reduce((total, item) => total + item.volume, 0) / window.length;
    const relativeVolume = averageVolume ? candle.volume / averageVolume : null;
    const date = new Date(candle.timestamp).toISOString().slice(0, 10);

    // Swept the high but failed to hold above it.
    if (candle.high > priorHigh && candle.close < priorHigh) {
      const penetration = ((candle.high - priorHigh) / priorHigh) * 100;
      if (penetration >= minPenetration) {
        sweeps.push({ date, direction: "above-high", extreme: priorHigh, close: candle.close, penetrationPercent: penetration, relativeVolume });
      }
    }

    // Swept the low but closed back above it.
    if (candle.low < priorLow && candle.close > priorLow) {
      const penetration = ((priorLow - candle.low) / priorLow) * 100;
      if (penetration >= minPenetration) {
        sweeps.push({ date, direction: "below-low", extreme: priorLow, close: candle.close, penetrationPercent: penetration, relativeVolume });
      }
    }
  }

  return {
    sweeps: sweeps.slice(-25).reverse(),
    lookback,
    method: `A bar that traded beyond the prior ${lookback}-bar extreme by at least ${minPenetration}% and closed back inside it.`,
    caveat:
      "Descriptive only. Daily candles cannot show whether stops were actually triggered — that needs tick and order-book data, which no free feed supplies.",
  };
}
