export type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Signal = "Buy" | "Sell" | "Neutral";

export type TechnicalSnapshot = {
  signal: Signal;
  score: number;
  confidence: "low" | "medium" | "high";
  summary: string;
  reasons: string[];
  values: {
    rsi: number | null;
    macd: number | null;
    macdSignal: number | null;
    sma20: number | null;
    ema20: number | null;
    bollingerUpper: number | null;
    bollingerLower: number | null;
    stochasticK: number | null;
    atr: number | null;
    obv: number | null;
    ichimokuConversion: number | null;
    ichimokuBase: number | null;
  };
};

const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;
const round = (value: number | undefined, decimals = 2) =>
  value === undefined || !Number.isFinite(value) ? null : Number(value.toFixed(decimals));

export function sma(values: number[], period: number) {
  if (values.length < period) return undefined;
  return mean(values.slice(-period));
}

export function ema(values: number[], period: number) {
  if (values.length < period) return undefined;
  const multiplier = 2 / (period + 1);
  let result = mean(values.slice(0, period));
  for (let index = period; index < values.length; index += 1) {
    result = (values[index] - result) * multiplier + result;
  }
  return result;
}

export function rsi(values: number[], period = 14) {
  if (values.length <= period) return undefined;
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = values[index] - values[index - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

export function macd(values: number[]) {
  if (values.length < 35) return undefined;
  const lineSeries = values.map((_, index) => {
    const prefix = values.slice(0, index + 1);
    const fast = ema(prefix, 12);
    const slow = ema(prefix, 26);
    return fast === undefined || slow === undefined ? undefined : fast - slow;
  }).filter((value): value is number => value !== undefined);
  const line = lineSeries.at(-1);
  const signal = ema(lineSeries, 9);
  if (line === undefined || signal === undefined) return undefined;
  return { line, signal, histogram: line - signal };
}

export function bollinger(values: number[], period = 20, deviation = 2) {
  if (values.length < period) return undefined;
  const window = values.slice(-period);
  const middle = mean(window);
  const standardDeviation = Math.sqrt(mean(window.map(value => (value - middle) ** 2)));
  return { middle, upper: middle + deviation * standardDeviation, lower: middle - deviation * standardDeviation };
}

export function stochastic(candles: Candle[], period = 14) {
  if (candles.length < period) return undefined;
  const window = candles.slice(-period);
  const highest = Math.max(...window.map(candle => candle.high));
  const lowest = Math.min(...window.map(candle => candle.low));
  const close = window.at(-1)?.close;
  if (close === undefined || highest === lowest) return undefined;
  return ((close - lowest) / (highest - lowest)) * 100;
}

export function atr(candles: Candle[], period = 14) {
  if (candles.length <= period) return undefined;
  const ranges = candles.slice(1).map((candle, index) => {
    const previousClose = candles[index].close;
    return Math.max(candle.high - candle.low, Math.abs(candle.high - previousClose), Math.abs(candle.low - previousClose));
  });
  let result = mean(ranges.slice(0, period));
  for (let index = period; index < ranges.length; index += 1) result = (result * (period - 1) + ranges[index]) / period;
  return result;
}

export function obv(candles: Candle[]) {
  if (candles.length < 2) return undefined;
  return candles.slice(1).reduce((value, candle, index) => {
    const prior = candles[index];
    return candle.close > prior.close ? value + candle.volume : candle.close < prior.close ? value - candle.volume : value;
  }, 0);
}

export function ichimoku(candles: Candle[]) {
  const midpoint = (period: number) => {
    if (candles.length < period) return undefined;
    const window = candles.slice(-period);
    return (Math.max(...window.map(candle => candle.high)) + Math.min(...window.map(candle => candle.low))) / 2;
  };
  const conversion = midpoint(9);
  const base = midpoint(26);
  const spanB = midpoint(52);
  const spanA = conversion === undefined || base === undefined ? undefined : (conversion + base) / 2;
  return { conversion, base, spanA, spanB };
}

export function buildTechnicalSnapshot(candles: Candle[]): TechnicalSnapshot {
  const closes = candles.map(candle => candle.close);
  const latest = candles.at(-1)?.close;
  const currentRsi = rsi(closes);
  const currentMacd = macd(closes);
  const currentSma = sma(closes, 20);
  const currentEma = ema(closes, 20);
  const currentBollinger = bollinger(closes);
  const currentStochastic = stochastic(candles);
  const currentAtr = atr(candles);
  const currentObv = obv(candles);
  const currentIchimoku = ichimoku(candles);
  const scores: number[] = [];
  const reasons: string[] = [];
  const addSignal = (score: number, reason: string) => {
    scores.push(score);
    reasons.push(reason);
  };

  if (currentRsi !== undefined) {
    if (currentRsi < 30) addSignal(1, "RSI menunjukkan kondisi oversold.");
    else if (currentRsi > 70) addSignal(-1, "RSI menunjukkan kondisi overbought.");
    else addSignal(0, "RSI berada pada rentang netral.");
  }
  if (currentMacd) {
    const macdDirection = currentMacd.histogram > 0.000001 ? 2 : currentMacd.histogram < -0.000001 ? -2 : 0;
    addSignal(macdDirection, macdDirection > 0 ? "Momentum MACD positif." : macdDirection < 0 ? "Momentum MACD negatif." : "Momentum MACD stabil.");
  }
  if (latest !== undefined && currentSma !== undefined && currentEma !== undefined) {
    addSignal(latest > currentSma && latest > currentEma ? 2 : -2, latest > currentSma && latest > currentEma ? "Harga berada di atas SMA dan EMA 20." : "Harga berada di bawah salah satu moving average 20.");
  }
  if (latest !== undefined && currentBollinger) addSignal(latest < currentBollinger.lower ? 0.5 : latest > currentBollinger.upper ? -0.5 : 0, latest < currentBollinger.lower ? "Harga menyentuh band bawah." : latest > currentBollinger.upper ? "Harga menembus band atas." : "Harga berada di dalam Bollinger Bands.");
  if (currentStochastic !== undefined) addSignal(currentStochastic < 20 ? 0.5 : currentStochastic > 80 ? -0.5 : 0, currentStochastic < 20 ? "Stochastic berada di area oversold." : currentStochastic > 80 ? "Stochastic berada di area overbought." : "Stochastic berada pada rentang netral.");
  if (latest !== undefined && currentIchimoku.conversion !== undefined && currentIchimoku.base !== undefined) addSignal(latest > currentIchimoku.conversion && currentIchimoku.conversion > currentIchimoku.base ? 2 : -2, latest > currentIchimoku.conversion && currentIchimoku.conversion > currentIchimoku.base ? "Struktur Ichimoku mendukung tren naik." : "Struktur Ichimoku belum mendukung tren naik.");

  const average = scores.length ? scores.reduce((total, score) => total + score, 0) / scores.length : 0;
  const score = Number((average * 100).toFixed(0));
  const signal: Signal = score >= 30 ? "Buy" : score <= -30 ? "Sell" : "Neutral";
  const confidence = scores.length >= 6 ? "high" : scores.length >= 4 ? "medium" : "low";
  return {
    signal,
    score,
    confidence,
    summary: scores.length ? `${signal} berdasarkan ${scores.length} pembacaan indikator berbobot yang tersedia.` : "Data candle belum cukup untuk menghasilkan sinyal teknikal.",
    reasons: reasons.slice(0, 5),
    values: {
      rsi: round(currentRsi), macd: round(currentMacd?.line, 4), macdSignal: round(currentMacd?.signal, 4), sma20: round(currentSma), ema20: round(currentEma),
      bollingerUpper: round(currentBollinger?.upper), bollingerLower: round(currentBollinger?.lower), stochasticK: round(currentStochastic), atr: round(currentAtr, 4), obv: round(currentObv, 0),
      ichimokuConversion: round(currentIchimoku.conversion), ichimokuBase: round(currentIchimoku.base),
    },
  };
}
