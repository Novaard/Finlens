/**
 * Cross-asset correlation and sector rotation.
 *
 * Both are computed from candle series FinLens already fetches — no extra
 * provider and no proprietary model. Correlation is measured on **returns**,
 * never on price levels: two assets that both drift upward have correlated
 * prices even when their day-to-day moves are unrelated, which is the classic
 * way to produce an impressive and meaningless matrix.
 */

import type { Candle } from "../technical";
import { momentum, pearson, simpleReturns } from "./statistics";

export type CorrelationMatrix = {
  labels: string[];
  symbols: string[];
  /** Row-major matrix of Pearson coefficients; null where overlap was too thin. */
  matrix: Array<Array<number | null>>;
  /** Pairs with the strongest positive and negative relationships. */
  strongestPositive: Array<{ a: string; b: string; value: number }>;
  strongestNegative: Array<{ a: string; b: string; value: number }>;
  /** Average off-diagonal correlation — a single read on how much everything moves together. */
  averageCorrelation: number | null;
  observations: number;
  window: string;
  computedAt: string;
  method: { id: string; en: string };
};

/**
 * Correlation across a set of instruments.
 *
 * Series are aligned by timestamp before comparison, so instruments on
 * different trading calendars (a US stock and an IDX stock, say) are only
 * compared on the days both actually traded.
 */
export function buildCorrelationMatrix(
  series: Array<{ symbol: string; label: string; candles: Candle[] }>,
  window = "6mo daily returns",
): CorrelationMatrix | null {
  const usable = series.filter(entry => entry.candles.length > 10);
  if (usable.length < 2) return null;

  // Returns keyed by timestamp, so alignment is an intersection rather than a
  // positional assumption.
  const returnsBySymbol = usable.map(entry => {
    const closes = entry.candles.map(candle => candle.close);
    const returns = simpleReturns(closes);
    const timestamps = entry.candles.slice(1).map(candle => candle.timestamp);
    const map = new Map<number, number>();
    returns.forEach((value, index) => {
      const timestamp = timestamps[index];
      if (timestamp !== undefined && Number.isFinite(value)) map.set(timestamp, value);
    });
    return { ...entry, returns: map };
  });

  const matrix: Array<Array<number | null>> = [];
  const pairs: Array<{ a: string; b: string; value: number }> = [];
  let overlapFloor = Number.POSITIVE_INFINITY;

  returnsBySymbol.forEach((left, rowIndex) => {
    const row: Array<number | null> = [];
    returnsBySymbol.forEach((right, columnIndex) => {
      if (rowIndex === columnIndex) {
        row.push(1);
        return;
      }
      const shared = Array.from(left.returns.keys()).filter(timestamp => right.returns.has(timestamp));
      overlapFloor = Math.min(overlapFloor, shared.length);
      const value = pearson(
        shared.map(timestamp => left.returns.get(timestamp) as number),
        shared.map(timestamp => right.returns.get(timestamp) as number),
      );
      row.push(value === null ? null : Number(value.toFixed(3)));
      if (value !== null && columnIndex > rowIndex) {
        pairs.push({ a: left.label, b: right.label, value: Number(value.toFixed(3)) });
      }
    });
    matrix.push(row);
  });

  const sorted = [...pairs].sort((left, right) => right.value - left.value);
  const offDiagonal = pairs.map(pair => pair.value);

  return {
    labels: usable.map(entry => entry.label),
    symbols: usable.map(entry => entry.symbol),
    matrix,
    strongestPositive: sorted.slice(0, 5),
    strongestNegative: sorted.slice(-5).reverse(),
    averageCorrelation: offDiagonal.length
      ? Number((offDiagonal.reduce((total, value) => total + value, 0) / offDiagonal.length).toFixed(3))
      : null,
    observations: Number.isFinite(overlapFloor) ? overlapFloor : 0,
    window,
    computedAt: new Date().toISOString(),
    method: {
      en: "Pearson correlation of daily simple returns on dates both instruments traded. Computed on returns, not price levels.",
      id: "Korelasi Pearson atas imbal hasil harian sederhana pada tanggal ketika kedua instrumen sama-sama diperdagangkan. Dihitung dari imbal hasil, bukan dari level harga.",
    },
  };
}

export type SectorPerformance = {
  symbol: string;
  name: string;
  sector: string;
  momentum1m: number | null;
  momentum3m: number | null;
  momentum6m: number | null;
  /** Momentum relative to the benchmark over the same window, in percentage points. */
  relativeStrength1m: number | null;
  relativeStrength3m: number | null;
  /** Where this sector sits versus the others on 3-month relative strength. */
  rank: number;
};

export type SectorRotation = {
  sectors: SectorPerformance[];
  benchmark: { symbol: string; name: string; momentum1m: number | null; momentum3m: number | null };
  leaders: SectorPerformance[];
  laggards: SectorPerformance[];
  /**
   * Where leadership sits, read from which sectors lead. Descriptive only —
   * this is a label for the current ranking, not a call on the cycle.
   */
  tone: "risk-on" | "risk-off" | "mixed" | "unknown";
  computedAt: string;
  method: { id: string; en: string };
  caveat: { id: string; en: string };
};

/** Sectors conventionally treated as defensive when leadership rotates to safety. */
const DEFENSIVE_SECTORS = new Set(["Health care sector", "Consumer staples", "Utilities", "Bonds", "Gold"]);
const CYCLICAL_SECTORS = new Set(["Technology sector", "Financials sector", "Energy sector", "US growth", "US small cap"]);

/**
 * Ranks sectors by momentum relative to a benchmark.
 *
 * Relative strength, not absolute return, is what "rotation" means: in a
 * falling market every sector can be down while capital still clearly favours
 * some over others.
 */
export function buildSectorRotation(
  sectors: Array<{ symbol: string; name: string; sector: string; candles: Candle[] }>,
  benchmark: { symbol: string; name: string; candles: Candle[] },
): SectorRotation | null {
  const benchmarkCloses = benchmark.candles.map(candle => candle.close);
  const benchmark1m = momentum(benchmarkCloses, 21);
  const benchmark3m = momentum(benchmarkCloses, 63);

  const scored = sectors
    .filter(entry => entry.candles.length > 63)
    .map(entry => {
      const closes = entry.candles.map(candle => candle.close);
      const m1 = momentum(closes, 21);
      const m3 = momentum(closes, 63);
      return {
        symbol: entry.symbol,
        name: entry.name,
        sector: entry.sector,
        momentum1m: m1,
        momentum3m: m3,
        momentum6m: momentum(closes, 126),
        relativeStrength1m: m1 !== null && benchmark1m !== null ? m1 - benchmark1m : null,
        relativeStrength3m: m3 !== null && benchmark3m !== null ? m3 - benchmark3m : null,
        rank: 0,
      };
    });

  if (scored.length < 3) return null;

  scored.sort((left, right) => (right.relativeStrength3m ?? -Infinity) - (left.relativeStrength3m ?? -Infinity));
  scored.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  const leaders = scored.slice(0, 3);
  const defensiveLeading = leaders.filter(entry => DEFENSIVE_SECTORS.has(entry.sector)).length;
  const cyclicalLeading = leaders.filter(entry => CYCLICAL_SECTORS.has(entry.sector)).length;

  return {
    sectors: scored,
    benchmark: { symbol: benchmark.symbol, name: benchmark.name, momentum1m: benchmark1m, momentum3m: benchmark3m },
    leaders,
    laggards: scored.slice(-3).reverse(),
    tone:
      cyclicalLeading > defensiveLeading
        ? "risk-on"
        : defensiveLeading > cyclicalLeading
          ? "risk-off"
          : leaders.length
            ? "mixed"
            : "unknown",
    computedAt: new Date().toISOString(),
    method: {
      en: "Sector ETFs ranked by three-month price momentum minus the benchmark's, so leadership is measured relative to the market rather than in absolute terms.",
      id: "ETF sektor diurutkan berdasarkan momentum harga tiga bulan dikurangi momentum acuannya, sehingga kepemimpinan diukur relatif terhadap pasar, bukan secara absolut.",
    },
    caveat: {
      en: "Momentum describes what has already happened. Leadership rotates without warning, and the sectors leading a three-month window are often the ones that have already run.",
      id: "Momentum menggambarkan apa yang sudah terjadi. Kepemimpinan sektor berputar tanpa aba-aba, dan sektor yang memimpin dalam jendela tiga bulan sering kali justru yang sudah terlanjur naik.",
    },
  };
}
