/**
 * Order book depth and cross-exchange arbitrage.
 *
 * ## Scope, stated plainly
 *
 * Real level-2 depth is available to FinLens for **crypto only**, from Indodax
 * (Indonesia's largest exchange), which publishes 150 levels per side with no
 * key. No free feed provides an equity order book — exchanges sell that data —
 * so no equity DOM view exists here rather than a fabricated one.
 *
 * The arbitrage figure compares the IDR price on Indodax against the global USD
 * price converted at the live FX rate. That difference is real and is the
 * well-documented Indonesian crypto premium. It is **not** a tradeable edge:
 * it excludes exchange fees, withdrawal costs, spread, and settlement time, all
 * of which usually exceed it. The response says so.
 */

import { fetchJson } from "./http";

const INDODAX = "https://indodax.com/api";

export type DepthLevel = { price: number; quantity: number; cumulative: number };

export type OrderBookSnapshot = {
  pair: string;
  exchange: string;
  currency: string;
  bids: DepthLevel[];
  asks: DepthLevel[];
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  /** Best ask minus best bid, as a percentage of the mid. */
  spreadPercent: number | null;
  totalBidQuantity: number;
  totalAskQuantity: number;
  /** Bid share of total resting quantity, 0..100. Above 50 means more resting bids. */
  imbalancePercent: number | null;
  /** The largest resting orders on each side — visible size, not hidden liquidity. */
  largestBids: DepthLevel[];
  largestAsks: DepthLevel[];
  capturedAt: string;
  source: string;
  caveat: { id: string; en: string };
};

type IndodaxDepth = { buy?: Array<[string, string]>; sell?: Array<[string, string]> };

function toLevels(raw: Array<[string, string]>, limit: number): DepthLevel[] {
  let cumulative = 0;
  return raw.slice(0, limit).flatMap<DepthLevel>(([price, quantity]) => {
    const parsedPrice = Number(price);
    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedPrice) || !Number.isFinite(parsedQuantity)) return [];
    cumulative += parsedQuantity;
    return [{ price: parsedPrice, quantity: parsedQuantity, cumulative }];
  });
}

/**
 * Fetches live depth for one Indodax pair.
 *
 * `pair` uses Indodax's own form, e.g. `btcidr`, `ethidr`.
 */
export async function fetchOrderBook(pair = "btcidr", depth = 50): Promise<OrderBookSnapshot> {
  const payload = await fetchJson<IndodaxDepth>(`${INDODAX}/depth/${encodeURIComponent(pair)}`, { timeoutMs: 15_000 });
  const bids = toLevels(payload.buy ?? [], depth);
  const asks = toLevels(payload.sell ?? [], depth);
  if (!bids.length || !asks.length) throw new Error(`Indodax returned no depth for ${pair}`);

  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  const midPrice = (bestBid + bestAsk) / 2;
  const totalBidQuantity = bids.reduce((total, level) => total + level.quantity, 0);
  const totalAskQuantity = asks.reduce((total, level) => total + level.quantity, 0);
  const totalQuantity = totalBidQuantity + totalAskQuantity;

  const bySize = (levels: DepthLevel[]) => [...levels].sort((a, b) => b.quantity - a.quantity).slice(0, 5);

  return {
    pair,
    exchange: "Indodax",
    currency: "IDR",
    bids,
    asks,
    bestBid,
    bestAsk,
    midPrice,
    spreadPercent: midPrice ? ((bestAsk - bestBid) / midPrice) * 100 : null,
    totalBidQuantity,
    totalAskQuantity,
    imbalancePercent: totalQuantity ? (totalBidQuantity / totalQuantity) * 100 : null,
    largestBids: bySize(bids),
    largestAsks: bySize(asks),
    capturedAt: new Date().toISOString(),
    source: "Indodax public depth API",
    caveat: {
      en: "A single snapshot of visible resting orders. It excludes hidden and iceberg liquidity, and orders can be withdrawn before any trade reaches them — depth is not a commitment.",
      id: "Satu potret order terlihat yang sedang menunggu di buku. Ini tidak mencakup likuiditas tersembunyi maupun iceberg, dan order bisa ditarik sebelum ada transaksi yang menyentuhnya — kedalaman bukanlah komitmen.",
    },
  };
}

export type TradablePair = { pair: string; label: string; base: string };

/** The Indodax pairs FinLens surfaces, chosen for liquidity. */
export const TRACKED_PAIRS: TradablePair[] = [
  { pair: "btcidr", label: "BTC/IDR", base: "BTC" },
  { pair: "ethidr", label: "ETH/IDR", base: "ETH" },
  { pair: "solidr", label: "SOL/IDR", base: "SOL" },
  { pair: "xrpidr", label: "XRP/IDR", base: "XRP" },
  { pair: "bnbidr", label: "BNB/IDR", base: "BNB" },
  { pair: "dogeidr", label: "DOGE/IDR", base: "DOGE" },
];

export type ArbitrageRow = {
  pair: string;
  label: string;
  base: string;
  /** Last traded price on Indodax, in IDR. */
  localPrice: number | null;
  /** Global reference price in USD. */
  globalPriceUsd: number | null;
  /** The global price converted to IDR at the current FX rate. */
  globalPriceIdr: number | null;
  /** Local minus converted global, as a percentage of the converted global. */
  premiumPercent: number | null;
  usdIdrRate: number;
};

export type ArbitrageSnapshot = {
  rows: ArbitrageRow[];
  usdIdrRate: number;
  capturedAt: string;
  source: string;
  method: { id: string; en: string };
  caveat: { id: string; en: string };
};

type IndodaxTicker = { ticker?: { last?: string; buy?: string; sell?: string } };

/**
 * Compares Indonesian crypto prices against global USD references.
 *
 * A persistent positive premium is the well-known Indonesian crypto premium,
 * driven by capital controls, on-ramp friction, and local demand — not a free
 * lunch.
 */
export async function fetchArbitrage(
  globalPricesUsd: Record<string, number | null>,
  usdIdrRate: number,
): Promise<ArbitrageSnapshot> {
  const rows = await Promise.all(
    TRACKED_PAIRS.map(async ({ pair, label, base }): Promise<ArbitrageRow> => {
      let localPrice: number | null = null;
      try {
        const payload = await fetchJson<IndodaxTicker>(`${INDODAX}/ticker/${encodeURIComponent(pair)}`, {
          timeoutMs: 12_000,
        });
        const parsed = Number(payload.ticker?.last);
        localPrice = Number.isFinite(parsed) ? parsed : null;
      } catch {
        // One unavailable pair must not blank the whole comparison.
        localPrice = null;
      }

      const globalPriceUsd = globalPricesUsd[base] ?? null;
      const globalPriceIdr = globalPriceUsd === null ? null : globalPriceUsd * usdIdrRate;
      const premiumPercent =
        localPrice !== null && globalPriceIdr !== null && globalPriceIdr !== 0
          ? ((localPrice - globalPriceIdr) / globalPriceIdr) * 100
          : null;

      return { pair, label, base, localPrice, globalPriceUsd, globalPriceIdr, premiumPercent, usdIdrRate };
    }),
  );

  return {
    rows,
    usdIdrRate,
    capturedAt: new Date().toISOString(),
    source: "Indodax tickers versus global USD references, converted at the live FX rate",
    method: {
      en: "premium = (local IDR price − global USD price × USD/IDR) ÷ (global USD price × USD/IDR)",
      id: "premi = (harga lokal IDR − harga global USD × USD/IDR) ÷ (harga global USD × USD/IDR)",
    },
    caveat: {
      en: "Not a tradeable edge. The figure excludes trading fees, withdrawal and network costs, bid/ask spread, and the time it takes to move funds between venues — together these usually exceed the premium. The two prices are also captured seconds apart, not simultaneously.",
      id: "Bukan peluang yang bisa langsung dieksekusi. Angka ini belum memperhitungkan biaya transaksi, biaya penarikan dan jaringan, selisih bid/ask, serta waktu pemindahan dana antar-bursa — gabungan semuanya biasanya melebihi premi itu sendiri. Kedua harga juga diambil terpaut beberapa detik, bukan bersamaan.",
    },
  };
}
