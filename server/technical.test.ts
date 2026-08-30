import { describe, expect, it } from "vitest";
import { buildTechnicalSnapshot, ema, rsi, sma, type Candle } from "./technical";

const ascendingCandles: Candle[] = Array.from({ length: 70 }, (_, index) => {
  const close = 100 + index * 1.4;
  return { timestamp: 1_700_000_000_000 + index * 86_400_000, open: close - 0.5, high: close + 1.1, low: close - 1.2, close, volume: 1_000_000 + index * 10_000 };
});

const descendingCandles: Candle[] = ascendingCandles.map((candle, index) => {
  const close = 200 - index * 1.4;
  return { ...candle, open: close + 0.5, high: close + 1.2, low: close - 1.1, close, volume: 1_700_000 - index * 10_000 };
});

describe("technical indicator engine", () => {
  it("calculates moving averages and RSI from OHLCV closes", () => {
    const closes = ascendingCandles.map(candle => candle.close);
    expect(sma(closes, 20)).toBeCloseTo(183.3, 5);
    expect(ema(closes, 20)).toBeGreaterThan(170);
    expect(rsi(closes, 14)).toBe(100);
  });

  it("produces an explainable bullish consensus for an aligned uptrend", () => {
    const analysis = buildTechnicalSnapshot(ascendingCandles);
    expect(analysis.signal).toBe("Buy");
    expect(analysis.score).toBeGreaterThanOrEqual(30);
    expect(analysis.reasons.length).toBeGreaterThan(3);
    expect(analysis.values.sma20).not.toBeNull();
  });

  it("produces a bearish consensus for a sustained downtrend", () => {
    const analysis = buildTechnicalSnapshot(descendingCandles);
    expect(analysis.signal).toBe("Sell");
    expect(analysis.score).toBeLessThanOrEqual(-30);
    expect(analysis.values.macd).not.toBeNull();
  });
});
