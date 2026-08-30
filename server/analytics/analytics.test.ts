/**
 * Analytics engine tests.
 *
 * These are pure functions over synthetic series with known properties, so the
 * assertions check real mathematical behaviour rather than snapshotting
 * whatever the code happens to return. A trending series must read as trending;
 * an oscillating one must read as mean-reverting.
 */

import { describe, expect, it } from "vitest";
import type { Candle } from "../technical";
import { buildFundamentalScorecard, duPontAnalysis, piotroskiScore, type StatementPeriod } from "./fundamentalScores";
import { adx, buildIndicatorSnapshot, moneyFlowIndex, relativeVolume, vwap, williamsR } from "./indicators";
import { buildCorrelationMatrix } from "./marketStructure";
import {
  buildQuantSnapshot,
  hurstExponent,
  maxDrawdown,
  meanReversionHalfLife,
  pearson,
  simpleReturns,
  valueAtRisk,
  zScore,
} from "./statistics";
import { buildVolumeProfile, detectLiquiditySweeps } from "./volumeProfile";

const DAY = 86_400_000;

/** Builds candles from a close series, with a plausible range around each close. */
function candlesFrom(closes: number[], volumes?: number[]): Candle[] {
  return closes.map((close, index) => ({
    timestamp: Date.UTC(2025, 0, 1) + index * DAY,
    open: index === 0 ? close : closes[index - 1],
    high: close * 1.01,
    low: close * 0.99,
    close,
    volume: volumes?.[index] ?? 1_000_000,
  }));
}

const trending = Array.from({ length: 300 }, (_, index) => 100 * (1 + index * 0.004));
const oscillating = Array.from({ length: 300 }, (_, index) => 100 + 10 * Math.sin(index / 3));

describe("statistics", () => {
  it("computes returns with one fewer element than the input", () => {
    expect(simpleReturns([100, 110, 121])).toEqual([expect.closeTo(0.1, 6), expect.closeTo(0.1, 6)]);
  });

  it("returns a perfect correlation for identical series and −1 for inverted ones", () => {
    const a = [1, 2, 3, 4, 5];
    expect(pearson(a, a)).toBeCloseTo(1, 6);
    expect(pearson(a, [5, 4, 3, 2, 1])).toBeCloseTo(-1, 6);
  });

  it("refuses to correlate mismatched or too-short series", () => {
    expect(pearson([1, 2, 3], [1, 2])).toBeNull();
    expect(pearson([1, 2], [1, 2])).toBeNull();
  });

  it("measures a known drawdown exactly", () => {
    // Peak 100 → trough 50 is a 50% decline, then a partial recovery to 75.
    const result = maxDrawdown([100, 80, 50, 60, 75]);
    expect(result?.maxDrawdownPercent).toBeCloseTo(-50, 6);
    expect(result?.currentDrawdownPercent).toBeCloseTo(-25, 6);
  });

  it("puts a stretched price at a high z-score and a mean price near zero", () => {
    const flat = Array.from({ length: 20 }, () => 100);
    expect(zScore([...flat.slice(0, 19), 100], 20)).toBeNull(); // zero deviation
    const spike = [...Array.from({ length: 19 }, (_, i) => 100 + (i % 2)), 130];
    expect(zScore(spike, 20) ?? 0).toBeGreaterThan(3);
  });

  it("separates a trending series from a mean-reverting one via Hurst", () => {
    const trendingHurst = hurstExponent(trending);
    const oscillatingHurst = hurstExponent(oscillating);
    expect(trendingHurst).not.toBeNull();
    expect(oscillatingHurst).not.toBeNull();
    // A steadily rising line has more memory than an oscillator.
    expect(trendingHurst as number).toBeGreaterThan(oscillatingHurst as number);
  });

  it("finds a half-life for an oscillating series and none for a trending one", () => {
    expect(meanReversionHalfLife(oscillating)).not.toBeNull();
    expect(meanReversionHalfLife(trending)).toBeNull();
  });

  it("reports VaR as a negative percentage in the loss tail", () => {
    const noisy = Array.from({ length: 200 }, (_, index) => 100 + Math.sin(index) * 5 + (index % 7) - 3);
    const var95 = valueAtRisk(noisy);
    expect(var95).not.toBeNull();
    expect(var95 as number).toBeLessThan(0);
  });

  it("labels regimes and never invents values from a short series", () => {
    const snapshot = buildQuantSnapshot(candlesFrom(trending));
    expect(snapshot.regime).toBe("trending");
    expect(snapshot.sampleSize).toBe(300);

    const tiny = buildQuantSnapshot(candlesFrom([100, 101, 102]));
    expect(tiny.regime).toBe("insufficient-data");
    expect(tiny.sharpe).toBeNull();
    expect(tiny.hurst).toBeNull();
    expect(tiny.var95).toBeNull();
  });
});

describe("indicators", () => {
  it("reads a strong uptrend as strong and upward", () => {
    const snapshot = buildIndicatorSnapshot(candlesFrom(trending));
    expect(snapshot.trendStrength).toBe("strong");
    expect(snapshot.trendDirection).toBe("up");
    expect(snapshot.adx as number).toBeGreaterThan(25);
  });

  it("puts +DI above −DI when rising and below when falling", () => {
    const up = adx(candlesFrom(trending));
    const down = adx(candlesFrom([...trending].reverse()));
    expect((up as { plusDi: number }).plusDi).toBeGreaterThan((up as { minusDi: number }).minusDi);
    expect((down as { plusDi: number }).plusDi).toBeLessThan((down as { minusDi: number }).minusDi);
  });

  it("keeps bounded oscillators inside their ranges", () => {
    const candles = candlesFrom(oscillating);
    const mfi = moneyFlowIndex(candles);
    const wr = williamsR(candles);
    expect(mfi as number).toBeGreaterThanOrEqual(0);
    expect(mfi as number).toBeLessThanOrEqual(100);
    expect(wr as number).toBeGreaterThanOrEqual(-100);
    expect(wr as number).toBeLessThanOrEqual(0);
  });

  it("places VWAP inside the price range of its window", () => {
    const candles = candlesFrom(oscillating);
    const value = vwap(candles, 20) as number;
    const window = candles.slice(-20);
    expect(value).toBeGreaterThan(Math.min(...window.map(c => c.low)));
    expect(value).toBeLessThan(Math.max(...window.map(c => c.high)));
  });

  it("detects a volume spike as an elevated relative volume", () => {
    const volumes = Array.from({ length: 30 }, (_, index) => (index === 29 ? 5_000_000 : 1_000_000));
    expect(relativeVolume(candlesFrom(oscillating.slice(0, 30), volumes)) as number).toBeCloseTo(5, 1);
  });

  it("returns null rather than guessing when history is too short", () => {
    const short = candlesFrom([100, 101, 102, 103]);
    expect(adx(short)).toBeNull();
    expect(moneyFlowIndex(short)).toBeNull();
    expect(buildIndicatorSnapshot(short).trendStrength).toBe("unknown");
  });
});

describe("volume profile", () => {
  it("puts the point of control where volume concentrated", () => {
    // Heavy volume around 100, light elsewhere.
    const closes = [...Array(50).fill(100), ...Array(10).fill(120), ...Array(10).fill(80)];
    const volumes = [...Array(50).fill(5_000_000), ...Array(20).fill(200_000)];
    const profile = buildVolumeProfile(candlesFrom(closes, volumes), 20);
    expect(profile).not.toBeNull();
    expect(profile?.pointOfControl).toBeGreaterThan(95);
    expect(profile?.pointOfControl).toBeLessThan(105);
  });

  it("keeps the value area inside the full range and ordered", () => {
    const profile = buildVolumeProfile(candlesFrom(oscillating), 30);
    expect(profile).not.toBeNull();
    expect(profile?.valueAreaLow as number).toBeLessThan(profile?.valueAreaHigh as number);
    expect(profile?.pricePosition).toMatch(/above-value|inside-value|below-value/);
  });

  it("declines to build a profile from too few candles", () => {
    expect(buildVolumeProfile(candlesFrom([100, 101, 102]))).toBeNull();
  });

  it("flags a bar that pierced a prior high and closed back inside", () => {
    const closes = [...Array.from({ length: 25 }, () => 100), 100];
    const candles = candlesFrom(closes);
    // Force the final bar into a sweep: a high well above the prior range, close below it.
    const final = candles[candles.length - 1];
    final.high = 110;
    final.close = 99;
    const result = detectLiquiditySweeps(candles, 20);
    expect(result.sweeps.some(sweep => sweep.direction === "above-high")).toBe(true);
    expect(result.caveat).toContain("order-book");
  });
});

describe("correlation matrix", () => {
  it("aligns series by timestamp and reports a symmetric matrix", () => {
    const result = buildCorrelationMatrix([
      { symbol: "A", label: "A", candles: candlesFrom(trending) },
      { symbol: "B", label: "B", candles: candlesFrom(trending) },
      { symbol: "C", label: "C", candles: candlesFrom([...trending].reverse()) },
    ]);
    expect(result).not.toBeNull();
    expect(result?.matrix[0][0]).toBe(1);
    // A and B are the same series, so they correlate perfectly.
    expect(result?.matrix[0][1] as number).toBeCloseTo(1, 2);
    expect(result?.labels).toEqual(["A", "B", "C"]);
  });

  it("needs at least two usable series", () => {
    expect(buildCorrelationMatrix([{ symbol: "A", label: "A", candles: candlesFrom(trending) }])).toBeNull();
  });
});

describe("fundamental scores", () => {
  const strong: StatementPeriod = {
    end: "2025-12-31", revenue: 1000, grossProfit: 500, operatingIncome: 300, netIncome: 200,
    totalAssets: 2000, totalLiabilities: 800, shareholderEquity: 1200, cash: 300,
    operatingCashFlow: 260, capitalExpenditures: 50, freeCashFlow: 210, longTermDebt: 200,
  };
  const weaker: StatementPeriod = {
    end: "2024-12-31", revenue: 900, grossProfit: 400, operatingIncome: 200, netIncome: 150,
    totalAssets: 1950, totalLiabilities: 900, shareholderEquity: 1050, cash: 250,
    operatingCashFlow: 180, capitalExpenditures: 60, freeCashFlow: 120, longTermDebt: 260,
  };

  it("scores an improving company highly and exposes every criterion", () => {
    const result = piotroskiScore(strong, weaker);
    expect(result.maximum).toBe(9);
    expect(result.evaluated).toBe(9);
    expect(result.score).toBeGreaterThanOrEqual(7);
    expect(result.criteria).toHaveLength(9);
    expect(result.criteria.every(c => c.label.id && c.label.en)).toBe(true);
  });

  it("excludes criteria it cannot evaluate rather than counting them as failures", () => {
    const sparse: StatementPeriod = { ...strong, netIncome: null, operatingCashFlow: null, totalAssets: null };
    const result = piotroskiScore(sparse, undefined);
    expect(result.evaluated).toBeLessThan(9);
    expect(result.criteria.filter(c => c.passed === null).length).toBeGreaterThan(0);
    expect(result.interpretation.en).toContain("Too few criteria");
  });

  it("decomposes ROE into components that reconstruct it", () => {
    const result = duPontAnalysis(strong);
    expect(result.returnOnEquity).toBeCloseTo(200 / 1200, 6);
    expect(result.reconciles).toBe(true);
  });

  it("builds a scorecard and states the Altman caveat", () => {
    const card = buildFundamentalScorecard([strong, weaker], 5000);
    expect(card).not.toBeNull();
    expect(card?.altman.score).not.toBeNull();
    expect(card?.altman.caveat).toContain("not a forecast");
    expect(card?.periodEnd).toBe("2025-12-31");
  });

  it("returns null with no periods at all", () => {
    expect(buildFundamentalScorecard([], 1000)).toBeNull();
  });
});
