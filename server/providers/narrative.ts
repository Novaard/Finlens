/**
 * Narrative rotation and hype-cycle observation.
 *
 * Crypto is the one market with a free, structured taxonomy of *themes* —
 * CoinGecko groups every asset into categories like "AI Agents", "Real World
 * Assets", or "Layer 2". Ranking those categories by 24-hour capital movement
 * shows which narrative money is rotating into, which is what "narrative
 * rotation" actually means in practice.
 *
 * There is no equivalent free taxonomy for equities. Sector rotation for stocks
 * is computed separately from sector ETF performance in `server/analytics`.
 */

import { ENV } from "../_core/env";
import { fetchJson } from "./http";

/** CoinGecko's demo key raises the rate limit; the endpoints work without it. */
function coingeckoHeaders(): Record<string, string> {
  return ENV.coinGeckoApiKey ? { "x-cg-demo-api-key": ENV.coinGeckoApiKey } : {};
}

export type NarrativeCategory = {
  id: string;
  name: string;
  marketCap: number | null;
  marketCapChange24h: number | null;
  volume24h: number | null;
  /** Top coins CoinGecko lists for the category, for context. */
  topCoins: string[];
};

export type NarrativeRotation = {
  gaining: NarrativeCategory[];
  fading: NarrativeCategory[];
  totalCategories: number;
  capturedAt: string;
  source: string;
  method: { id: string; en: string };
  caveat: { id: string; en: string };
};

type CategoryPayload = Array<{
  id?: string;
  name?: string;
  market_cap?: number | null;
  market_cap_change_24h?: number | null;
  volume_24h?: number | null;
  top_3_coins_id?: string[];
}>;

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export async function fetchNarrativeRotation(limit = 8): Promise<NarrativeRotation> {
  const payload = await fetchJson<CategoryPayload>("https://api.coingecko.com/api/v3/coins/categories", {
    headers: coingeckoHeaders(),
    timeoutMs: 20_000,
  });

  const categories = (payload ?? []).flatMap<NarrativeCategory>(entry => {
    const change = num(entry.market_cap_change_24h);
    // A category with no measured move tells us nothing about rotation.
    if (!entry.id || !entry.name || change === null) return [];
    return [{
      id: entry.id,
      name: entry.name,
      marketCap: num(entry.market_cap),
      marketCapChange24h: change,
      volume24h: num(entry.volume_24h),
      topCoins: (entry.top_3_coins_id ?? []).filter((coin): coin is string => typeof coin === "string"),
    }];
  });

  if (!categories.length) throw new Error("CoinGecko returned no category data");

  // Only categories with real size are ranked: a micro-cap theme can post a
  // huge percentage move on trivial flow and would dominate the list.
  const material = categories.filter(category => (category.marketCap ?? 0) > 50_000_000);
  const sorted = [...material].sort((a, b) => (b.marketCapChange24h ?? 0) - (a.marketCapChange24h ?? 0));

  return {
    gaining: sorted.slice(0, limit),
    fading: sorted.slice(-limit).reverse(),
    totalCategories: categories.length,
    capturedAt: new Date().toISOString(),
    source: "CoinGecko categories",
    method: {
      en: `Categories above $50M market cap, ranked by 24-hour market-cap change. ${categories.length} categories evaluated, ${material.length} met the size floor.`,
      id: `Kategori dengan kapitalisasi di atas $50 juta, diurutkan menurut perubahan kapitalisasi 24 jam. ${categories.length} kategori dievaluasi, ${material.length} memenuhi ambang ukuran.`,
    },
    caveat: {
      en: "A one-day move is noise as often as it is rotation. Narrative leadership only means something if it persists across several sessions, and a category leading today has frequently already run.",
      id: "Pergerakan satu hari sama seringnya berupa derau ketimbang rotasi. Kepemimpinan narasi baru bermakna bila bertahan beberapa sesi, dan kategori yang memimpin hari ini sering kali sudah terlanjur naik.",
    },
  };
}

export type TrendingAsset = {
  id: string;
  symbol: string;
  name: string;
  marketCapRank: number | null;
  /** CoinGecko's own search-interest rank, 0 being the most searched. */
  trendingRank: number;
};

export type HypeSnapshot = {
  trending: TrendingAsset[];
  capturedAt: string;
  source: string;
  method: { id: string; en: string };
  caveat: { id: string; en: string };
};

type TrendingPayload = {
  coins?: Array<{ item?: { id?: string; symbol?: string; name?: string; market_cap_rank?: number | null; score?: number } }>;
};

/**
 * What retail attention is currently on, by CoinGecko search volume.
 *
 * This is an attention measure, not a sentiment measure: it says people are
 * looking, not whether they are buying or what they think.
 */
export async function fetchHypeSnapshot(): Promise<HypeSnapshot> {
  const payload = await fetchJson<TrendingPayload>("https://api.coingecko.com/api/v3/search/trending", {
    headers: coingeckoHeaders(),
    timeoutMs: 15_000,
  });

  const trending = (payload.coins ?? []).flatMap<TrendingAsset>((entry, index) => {
    const item = entry.item;
    if (!item?.id || !item.name) return [];
    return [{
      id: item.id,
      symbol: (item.symbol ?? "").toUpperCase(),
      name: item.name,
      marketCapRank: num(item.market_cap_rank),
      trendingRank: typeof item.score === "number" ? item.score : index,
    }];
  });

  return {
    trending,
    capturedAt: new Date().toISOString(),
    source: "CoinGecko trending search",
    method: {
      en: "The assets most searched on CoinGecko in the last 24 hours.",
      id: "Aset yang paling banyak dicari di CoinGecko dalam 24 jam terakhir.",
    },
    caveat: {
      en: "Search interest measures attention, not conviction or flow. Assets frequently trend *because* they have already moved sharply, so this is a lagging indicator of a move, not a leading one.",
      id: "Minat pencarian mengukur perhatian, bukan keyakinan atau aliran dana. Aset sering menjadi tren justru *karena* harganya sudah bergerak tajam, sehingga ini indikator yang tertinggal, bukan yang mendahului.",
    },
  };
}

export type CryptoGlobal = {
  totalMarketCapUsd: number | null;
  totalVolumeUsd: number | null;
  bitcoinDominance: number | null;
  ethereumDominance: number | null;
  marketCapChange24h: number | null;
  activeCryptocurrencies: number | null;
  capturedAt: string;
  source: string;
};

type GlobalPayload = {
  data?: {
    total_market_cap?: Record<string, number>;
    total_volume?: Record<string, number>;
    market_cap_percentage?: Record<string, number>;
    market_cap_change_percentage_24h_usd?: number;
    active_cryptocurrencies?: number;
  };
};

export async function fetchCryptoGlobal(): Promise<CryptoGlobal> {
  const payload = await fetchJson<GlobalPayload>("https://api.coingecko.com/api/v3/global", {
    headers: coingeckoHeaders(),
    timeoutMs: 15_000,
  });
  const data = payload.data ?? {};
  return {
    totalMarketCapUsd: num(data.total_market_cap?.usd),
    totalVolumeUsd: num(data.total_volume?.usd),
    // Bitcoin dominance is the standard proxy for risk appetite inside crypto:
    // falling dominance usually means capital rotating out toward altcoins.
    bitcoinDominance: num(data.market_cap_percentage?.btc),
    ethereumDominance: num(data.market_cap_percentage?.eth),
    marketCapChange24h: num(data.market_cap_change_percentage_24h_usd),
    activeCryptocurrencies: num(data.active_cryptocurrencies),
    capturedAt: new Date().toISOString(),
    source: "CoinGecko global market data",
  };
}

/** Spot prices for the assets the arbitrage comparison needs. */
export async function fetchCryptoSpotUsd(symbols: string[]): Promise<Record<string, number | null>> {
  const idBySymbol: Record<string, string> = {
    BTC: "bitcoin",
    ETH: "ethereum",
    SOL: "solana",
    XRP: "ripple",
    BNB: "binancecoin",
    DOGE: "dogecoin",
  };
  const ids = symbols.map(symbol => idBySymbol[symbol]).filter(Boolean);
  if (!ids.length) return {};

  const payload = await fetchJson<Record<string, { usd?: number }>>(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=usd`,
    { headers: coingeckoHeaders(), timeoutMs: 15_000 },
  );

  return Object.fromEntries(
    symbols.map(symbol => {
      const id = idBySymbol[symbol];
      return [symbol, id ? num(payload[id]?.usd) : null];
    }),
  );
}
