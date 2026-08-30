/**
 * Market sentiment.
 *
 * Two distinct things live here, and the difference matters:
 *
 *  1. The **crypto Fear & Greed Index** from Alternative.me — a published,
 *     third-party index with its own methodology. FinLens reports it as-is.
 *  2. A **FinLens-computed equity sentiment gauge** built from market breadth
 *     and volatility. It is *not* the CNN Fear & Greed Index, which blocks
 *     automated access. It is labelled as FinLens's own so nobody mistakes it
 *     for the published index they may have read about elsewhere.
 */

import { fetchJson } from "./http";

// ---------------------------------------------------------------------------
// Crypto Fear & Greed (third-party index, reported verbatim)
// ---------------------------------------------------------------------------

export type FearGreedReading = {
  value: number;
  classification: string;
  recordedAt: string;
};

export type CryptoFearGreed = {
  current: FearGreedReading;
  history: FearGreedReading[];
  source: string;
  methodology: { id: string; en: string };
};

type AlternativePayload = {
  data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
};

export async function fetchCryptoFearGreed(days = 30): Promise<CryptoFearGreed> {
  const payload = await fetchJson<AlternativePayload>(`https://api.alternative.me/fng/?limit=${days}`, {
    timeoutMs: 15_000,
  });
  const readings = (payload.data ?? []).flatMap<FearGreedReading>(entry => {
    const value = Number(entry.value);
    const seconds = Number(entry.timestamp);
    if (!Number.isFinite(value) || !Number.isFinite(seconds)) return [];
    return [{
      value,
      classification: entry.value_classification ?? "",
      recordedAt: new Date(seconds * 1000).toISOString(),
    }];
  });

  if (!readings.length) throw new Error("Alternative.me returned no Fear & Greed readings");

  return {
    current: readings[0],
    history: readings,
    source: "Alternative.me Crypto Fear & Greed Index",
    methodology: {
      en: "Third-party index combining volatility, market momentum and volume, social media, dominance, and search trends. 0 is extreme fear, 100 extreme greed.",
      id: "Indeks pihak ketiga yang menggabungkan volatilitas, momentum dan volume pasar, media sosial, dominasi, serta tren pencarian. 0 berarti sangat takut, 100 sangat serakah.",
    },
  };
}

// ---------------------------------------------------------------------------
// FinLens equity sentiment (computed here, from visible inputs)
// ---------------------------------------------------------------------------

export type SentimentComponent = {
  id: string;
  label: { id: string; en: string };
  /** Normalised to 0..100, where 100 is maximum greed. */
  score: number | null;
  raw: number | null;
  detail: { id: string; en: string };
};

export type EquitySentiment = {
  score: number | null;
  classification: "extreme-fear" | "fear" | "neutral" | "greed" | "extreme-greed" | "unknown";
  components: SentimentComponent[];
  /** How many components had data; the score averages only these. */
  evaluated: number;
  computedAt: string;
  source: string;
  methodology: { id: string; en: string };
  caveat: { id: string; en: string };
};

const clamp = (value: number) => Math.max(0, Math.min(100, value));

/**
 * Builds an equity sentiment gauge from breadth and volatility inputs the app
 * already computes.
 *
 * Deliberately simple and fully inspectable: every component shows its raw
 * input and its normalisation, so the composite can be checked rather than
 * trusted. A missing component is excluded rather than defaulted to neutral,
 * which would quietly drag the score toward 50.
 */
export function computeEquitySentiment(inputs: {
  advancing: number;
  declining: number;
  /** VIX level, if available. */
  vix: number | null;
  /** Share of universe above its own 50-day average, 0..100. */
  percentAboveAverage: number | null;
  /** Median 1-month momentum across the universe, in percent. */
  medianMomentum: number | null;
}): EquitySentiment {
  const components: SentimentComponent[] = [];

  // Breadth: what share of instruments advanced.
  const total = inputs.advancing + inputs.declining;
  const breadth = total ? (inputs.advancing / total) * 100 : null;
  components.push({
    id: "breadth",
    label: { id: "Keluasan pasar", en: "Market breadth" },
    score: breadth === null ? null : clamp(breadth),
    raw: breadth,
    detail: {
      id: `${inputs.advancing} naik berbanding ${inputs.declining} turun.`,
      en: `${inputs.advancing} advancing versus ${inputs.declining} declining.`,
    },
  });

  // Volatility: a high VIX means fear, so the scale is inverted. 12 → calm,
  // 40 → panic; the range is clamped rather than extrapolated.
  const vixScore = inputs.vix === null ? null : clamp(100 - ((inputs.vix - 12) / (40 - 12)) * 100);
  components.push({
    id: "volatility",
    label: { id: "Volatilitas (VIX)", en: "Volatility (VIX)" },
    score: vixScore,
    raw: inputs.vix,
    detail: {
      id: "VIX tinggi menandakan kecemasan; skala dibalik sehingga tenang = angka besar.",
      en: "A high VIX signals anxiety; the scale is inverted so calm reads high.",
    },
  });

  components.push({
    id: "participation",
    label: { id: "Di atas rata-rata 50 hari", en: "Above 50-day average" },
    score: inputs.percentAboveAverage === null ? null : clamp(inputs.percentAboveAverage),
    raw: inputs.percentAboveAverage,
    detail: {
      id: "Porsi instrumen yang harganya di atas rata-rata 50 harinya sendiri.",
      en: "Share of instruments trading above their own 50-day average.",
    },
  });

  // Momentum: ±10% over a month maps to the full range.
  const momentumScore = inputs.medianMomentum === null ? null : clamp(50 + inputs.medianMomentum * 5);
  components.push({
    id: "momentum",
    label: { id: "Momentum sebulan", en: "One-month momentum" },
    score: momentumScore,
    raw: inputs.medianMomentum,
    detail: {
      id: "Median perubahan sebulan di seluruh universe.",
      en: "Median one-month change across the universe.",
    },
  });

  const scored = components.filter(component => component.score !== null);
  const score = scored.length ? scored.reduce((total, c) => total + (c.score as number), 0) / scored.length : null;

  const classification: EquitySentiment["classification"] =
    score === null
      ? "unknown"
      : score < 25
        ? "extreme-fear"
        : score < 45
          ? "fear"
          : score <= 55
            ? "neutral"
            : score <= 75
              ? "greed"
              : "extreme-greed";

  return {
    score,
    classification,
    components,
    evaluated: scored.length,
    computedAt: new Date().toISOString(),
    source: "FinLens (computed from its own universe and VIX)",
    methodology: {
      en: "An equal-weighted average of the components above, each normalised to 0–100. Components without data are excluded rather than treated as neutral.",
      id: "Rata-rata berbobot sama dari komponen di atas, masing-masing dinormalisasi ke 0–100. Komponen tanpa data dikecualikan, bukan dianggap netral.",
    },
    caveat: {
      en: "This is FinLens's own gauge, not the CNN Fear & Greed Index — CNN blocks automated access, so its published value cannot be shown here. Read it as a description of current breadth and volatility, not as a forecast.",
      id: "Ini ukuran milik FinLens sendiri, bukan Indeks Fear & Greed CNN — CNN memblokir akses otomatis sehingga nilai resminya tidak bisa ditampilkan di sini. Bacalah sebagai gambaran keluasan pasar dan volatilitas saat ini, bukan sebagai ramalan.",
    },
  };
}
