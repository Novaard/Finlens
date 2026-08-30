/**
 * Bitcoin on-chain activity and whale flow.
 *
 * ## Scope, stated plainly
 *
 * This covers **Bitcoin only**, from Blockchain.com's keyless public API.
 * Ethereum and other chains need an API key (Etherscan and equivalents), and
 * attributing wallets to named entities — exchanges, funds, individuals — is a
 * commercial product from firms like Arkham, Nansen, and Chainalysis. FinLens
 * therefore reports *what moved*, never *who moved it*.
 *
 * A large transfer is not a trade. Exchanges consolidate their own wallets
 * constantly, and a single 500 BTC transaction is far more often internal
 * housekeeping than a market decision. The response says so.
 */

import { fetchJson } from "./http";

const SATOSHI = 1e8;

export type ChainStats = {
  marketPriceUsd: number | null;
  hashRate: number | null;
  difficulty: number | null;
  transactionsLast24h: number | null;
  /** Total value moved on-chain in the last 24 hours, in BTC. */
  volumeBtc24h: number | null;
  volumeUsd24h: number | null;
  totalBitcoinsInCirculation: number | null;
  minutesBetweenBlocks: number | null;
  capturedAt: string;
  source: string;
};

type BlockchainStats = {
  market_price_usd?: number;
  hash_rate?: number;
  difficulty?: number;
  n_tx?: number;
  total_btc_sent?: number;
  estimated_transaction_volume_usd?: number;
  totalbc?: number;
  minutes_between_blocks?: number;
};

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export async function fetchChainStats(): Promise<ChainStats> {
  const payload = await fetchJson<BlockchainStats>("https://api.blockchain.info/stats", { timeoutMs: 15_000 });
  const sent = num(payload.total_btc_sent);
  return {
    marketPriceUsd: num(payload.market_price_usd),
    hashRate: num(payload.hash_rate),
    difficulty: num(payload.difficulty),
    transactionsLast24h: num(payload.n_tx),
    volumeBtc24h: sent === null ? null : sent / SATOSHI,
    volumeUsd24h: num(payload.estimated_transaction_volume_usd),
    totalBitcoinsInCirculation: num(payload.totalbc) === null ? null : (num(payload.totalbc) as number) / SATOSHI,
    minutesBetweenBlocks: num(payload.minutes_between_blocks),
    capturedAt: new Date().toISOString(),
    source: "Blockchain.com public statistics API",
  };
}

export type WhaleTransfer = {
  hash: string;
  /** Total output value in BTC. */
  valueBtc: number;
  valueUsd: number | null;
  inputCount: number;
  outputCount: number;
  seenAt: string;
  /**
   * True when the transaction looks like wallet consolidation — many inputs
   * collapsing into one or two outputs, the signature of internal housekeeping
   * rather than a transfer between parties.
   */
  looksLikeConsolidation: boolean;
};

export type WhaleActivity = {
  transfers: WhaleTransfer[];
  thresholdBtc: number;
  sampledTransactions: number;
  /** Share of sampled transactions that cleared the whale threshold. */
  whaleSharePercent: number;
  totalWhaleVolumeBtc: number;
  capturedAt: string;
  source: string;
  method: { id: string; en: string };
  caveat: { id: string; en: string };
};

type UnconfirmedPayload = {
  txs?: Array<{
    hash?: string;
    time?: number;
    vin_sz?: number;
    vout_sz?: number;
    out?: Array<{ value?: number }>;
  }>;
};

/**
 * Samples the unconfirmed transaction pool for whale-scale transfers.
 *
 * This is a live window into what is moving right now, not a historical
 * database — Blockchain.com's free endpoint exposes the mempool, so the sample
 * changes every call and is not exhaustive.
 */
export async function fetchWhaleActivity(thresholdBtc = 10, priceUsd: number | null = null): Promise<WhaleActivity> {
  const payload = await fetchJson<UnconfirmedPayload>("https://blockchain.info/unconfirmed-transactions?format=json", {
    timeoutMs: 20_000,
  });
  const transactions = payload.txs ?? [];

  const transfers = transactions.flatMap<WhaleTransfer>(transaction => {
    const outputs = transaction.out ?? [];
    const satoshis = outputs.reduce((total, output) => total + (output.value ?? 0), 0);
    const valueBtc = satoshis / SATOSHI;
    if (!transaction.hash || valueBtc < thresholdBtc) return [];

    const inputCount = transaction.vin_sz ?? 0;
    const outputCount = transaction.vout_sz ?? outputs.length;

    return [{
      hash: transaction.hash,
      valueBtc,
      valueUsd: priceUsd === null ? null : valueBtc * priceUsd,
      inputCount,
      outputCount,
      seenAt: transaction.time ? new Date(transaction.time * 1000).toISOString() : new Date().toISOString(),
      // Many inputs into very few outputs is the classic consolidation shape.
      looksLikeConsolidation: inputCount >= 5 && outputCount <= 2,
    }];
  });

  transfers.sort((left, right) => right.valueBtc - left.valueBtc);

  return {
    transfers: transfers.slice(0, 25),
    thresholdBtc,
    sampledTransactions: transactions.length,
    whaleSharePercent: transactions.length ? (transfers.length / transactions.length) * 100 : 0,
    totalWhaleVolumeBtc: transfers.reduce((total, transfer) => total + transfer.valueBtc, 0),
    capturedAt: new Date().toISOString(),
    source: "Blockchain.com unconfirmed transaction feed",
    method: {
      en: `Transactions in the current mempool sample whose total output value is at least ${thresholdBtc} BTC.`,
      id: `Transaksi pada sampel mempool saat ini yang total nilai keluarannya minimal ${thresholdBtc} BTC.`,
    },
    caveat: {
      en: "A large transfer is not a trade and not a market signal. Exchanges and custodians consolidate their own wallets constantly, which is why FinLens flags the consolidation shape. Wallets are not attributed to owners — identifying who controls an address is a commercial dataset FinLens does not use.",
      id: "Transfer besar bukan transaksi jual-beli dan bukan sinyal pasar. Bursa dan kustodian terus-menerus mengonsolidasikan dompet mereka sendiri, dan itulah sebabnya FinLens menandai pola konsolidasi. Dompet tidak pernah dikaitkan dengan pemiliknya — mengidentifikasi pengendali sebuah alamat memerlukan data komersial yang tidak FinLens pakai.",
    },
  };
}
