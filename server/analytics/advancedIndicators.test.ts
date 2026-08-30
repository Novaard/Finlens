import { describe, expect, it } from "vitest";
import {
  buildAdvancedSnapshot,
  choppinessIndex,
  detrendedPriceOscillator,
  elderRay,
  fibonacciRetracement,
  historicalVolatility,
  parabolicSar,
  pivotPoints,
  supertrend,
  trix,
  ultimateOscillator,
  vortex,
  type Candle,
} from "./advancedIndicators";

/** A clean rising series, so trend indicators have an unambiguous answer. */
const rising: Candle[] = Array.from({ length: 120 }, (_, index) => ({
  high: 100 + index * 1.1,
  low: 99 + index * 1.1,
  close: 99.5 + index * 1.1,
  open: 99.2 + index * 1.1,
  volume: 1_000 + index,
}));

/** A clean falling series. */
const falling: Candle[] = rising.map((candle, index) => ({
  high: 300 - index * 1.1,
  low: 299 - index * 1.1,
  close: 299.5 - index * 1.1,
  open: 299.8 - index * 1.1,
  volume: 1_000 + index,
}));

/** A flat, oscillating series: no trend, high choppiness. */
const choppy: Candle[] = Array.from({ length: 120 }, (_, index) => {
  const wobble = index % 2 === 0 ? 1 : -1;
  return { high: 101 + wobble, low: 99 + wobble, close: 100 + wobble, open: 100, volume: 1_000 };
});

describe("parabolicSar", () => {
  it("tracks below price in an uptrend and above it in a downtrend", () => {
    const up = parabolicSar(rising);
    expect(up?.trend).toBe("rising");
    expect(up!.value).toBeLessThan(rising[rising.length - 1].close);

    const down = parabolicSar(falling);
    expect(down?.trend).toBe("falling");
    expect(down!.value).toBeGreaterThan(falling[falling.length - 1].close);
  });

  it("refuses a series too short to establish a trend", () => {
    expect(parabolicSar(rising.slice(0, 3))).toBeNull();
  });
});

describe("supertrend", () => {
  it("reads up in a rally and keeps its stop below price", () => {
    const result = supertrend(rising);
    expect(result?.trend).toBe("up");
    expect(result!.value).toBeLessThan(rising[rising.length - 1].close);
  });

  it("reads down in a decline", () => {
    expect(supertrend(falling)?.trend).toBe("down");
  });

  it("refuses a series shorter than its window", () => {
    expect(supertrend(rising.slice(0, 8))).toBeNull();
  });
});

describe("pivotPoints", () => {
  const previous: Candle = { high: 110, low: 90, close: 100 };

  it("puts the classic pivot at the average of high, low, and close", () => {
    const levels = pivotPoints(previous, 105, "classic");
    expect(levels.pivot).toBeCloseTo(100, 6);
    expect(levels.resistance[0]).toBeCloseTo(110, 6);
    expect(levels.support[0]).toBeCloseTo(90, 6);
    expect(levels.position).toBe("above-pivot");
  });

  it("spaces the fibonacci variant by ratios of the range", () => {
    const levels = pivotPoints(previous, 95, "fibonacci");
    expect(levels.resistance[0]).toBeCloseTo(100 + 0.382 * 20, 6);
    expect(levels.support[1]).toBeCloseTo(100 - 0.618 * 20, 6);
    expect(levels.position).toBe("below-pivot");
  });
});

describe("fibonacciRetracement", () => {
  it("reads a rally as a retracement measured down from the high", () => {
    const result = fibonacciRetracement(rising);
    expect(result?.direction).toBe("retracement-from-high");
    expect(result!.levels).toHaveLength(7);
    // The 0 level sits at the extreme the move came from.
    expect(result!.levels[0].price).toBeCloseTo(result!.high, 6);
  });

  it("reads a decline as a retracement measured up from the low", () => {
    expect(fibonacciRetracement(falling)?.direction).toBe("retracement-from-low");
  });

  it("refuses a window with no range", () => {
    const flat: Candle[] = Array.from({ length: 20 }, () => ({ high: 100, low: 100, close: 100 }));
    expect(fibonacciRetracement(flat)).toBeNull();
  });
});

describe("oscillators", () => {
  it("gives TRIX a positive reading on a rising series", () => {
    expect(trix(rising.map(candle => candle.close))!).toBeGreaterThan(0);
  });

  it("keeps the ultimate oscillator inside 0 to 100", () => {
    const value = ultimateOscillator(rising)!;
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(100);
  });

  it("reads vortex as up in a rally and down in a decline", () => {
    expect(vortex(rising)?.trend).toBe("up");
    expect(vortex(falling)?.trend).toBe("down");
  });

  it("scores a flat oscillating series as choppier than a clean trend", () => {
    const trending = choppinessIndex(rising)!;
    const ranging = choppinessIndex(choppy)!;
    expect(ranging).toBeGreaterThan(trending);
  });

  it("reads Elder Ray as bullish in a rally", () => {
    expect(elderRay(rising)?.reading).toBe("bullish");
  });

  it("returns a detrended reading near zero for a straight line", () => {
    // A perfectly linear series has no cycle, so the detrended value is small
    // relative to the price level.
    const value = Math.abs(detrendedPriceOscillator(rising.map(candle => candle.close))!);
    expect(value).toBeLessThan(rising[rising.length - 1].close * 0.2);
  });
});

describe("historicalVolatility", () => {
  it("is near zero for a series with a constant growth rate", () => {
    const smooth = Array.from({ length: 60 }, (_, index) => 100 * 1.001 ** index);
    expect(historicalVolatility(smooth, 21)!).toBeLessThan(0.5);
  });

  it("rises with the size of the swings", () => {
    const calm = Array.from({ length: 60 }, (_, index) => 100 + (index % 2 === 0 ? 0.1 : -0.1));
    const wild = Array.from({ length: 60 }, (_, index) => 100 + (index % 2 === 0 ? 5 : -5));
    expect(historicalVolatility(wild, 21)!).toBeGreaterThan(historicalVolatility(calm, 21)!);
  });

  it("refuses a window containing a non-positive price", () => {
    // The zero has to fall inside the lookback window; a bad price older than
    // the window is correctly ignored rather than poisoning the reading.
    expect(historicalVolatility([100, 100, 100, 0, 100, 100], 3)).toBeNull();
    expect(historicalVolatility([100, 0, 100, 100, 100, 100], 3)).not.toBeNull();
  });
});

describe("buildAdvancedSnapshot", () => {
  it("computes every indicator on a long enough series", () => {
    const snapshot = buildAdvancedSnapshot(rising);
    expect(snapshot.unavailable).toEqual([]);
    expect(snapshot.parabolicSar).not.toBeNull();
    expect(snapshot.fibonacci).not.toBeNull();
  });

  it("names what it could not compute rather than returning padded values", () => {
    const snapshot = buildAdvancedSnapshot(rising.slice(0, 6));
    expect(snapshot.unavailable.length).toBeGreaterThan(0);
    expect(snapshot.unavailable).toContain("supertrend");
  });
});
