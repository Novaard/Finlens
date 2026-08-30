/**
 * FinLens screener.
 *
 * Two complementary modes:
 *  - `universe` — the curated multi-asset universe in `instrumentUniverse.ts`,
 *    priced in batch through Yahoo's spark endpoint. Covers equities, indices,
 *    FX, commodities, crypto, bonds, and ETFs across every region.
 *  - `predefined` — Yahoo's own saved screens, which carry fundamental fields
 *    (market cap, P/E, price-to-book) that the batch quote endpoint does not.
 *
 * Filtering and sorting happen server-side over the fetched rows so the client
 * receives only what it renders.
 */

import { cached } from "./cache";
import {
  ASSET_CLASSES,
  REGIONS,
  SECTORS,
  UNIVERSE,
  UNIVERSE_BY_SYMBOL,
  type AssetClass,
  type Region,
} from "./instrumentUniverse";
import { fetchBatchQuotes, fetchPredefinedScreen, PREDEFINED_SCREENS } from "./providers/yahooBatch";

export type ScreenerSortKey =
  | "symbol"
  | "name"
  | "price"
  | "changePercent"
  | "volume"
  | "marketCap"
  | "trailingPe"
  | "rangePercentile";

export type ScreenerFilters = {
  search?: string;
  assetClasses?: AssetClass[];
  regions?: Region[];
  sectors?: string[];
  minChangePercent?: number;
  maxChangePercent?: number;
  minPrice?: number;
  maxPrice?: number;
  minVolume?: number;
  /** Position in the 52-week range, 0..100. */
  minRangePercentile?: number;
  maxRangePercentile?: number;
  minMarketCap?: number;
  maxTrailingPe?: number;
  sortKey?: ScreenerSortKey;
  sortDirection?: "asc" | "desc";
  limit?: number;
};

export type ScreenerResultRow = {
  symbol: string;
  name: string;
  assetClass: AssetClass | "unknown";
  region: Region | "unknown";
  sector: string;
  exchange: string | null;
  currency: string | null;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  volume: number | null;
  marketCap: number | null;
  trailingPe: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  rangePercentile: number | null;
  spark: number[];
};

/** Cached separately from the filters so one fetch serves every filter combination. */
async function loadUniverseRows(): Promise<ScreenerResultRow[]> {
  return cached("screener:universe:v1", "yahoo-finance", 3 * 60_000, async () => {
    const quotes = await fetchBatchQuotes(UNIVERSE.map(item => item.symbol), { range: "1mo", interval: "1d" });
    return quotes.flatMap<ScreenerResultRow>(quote => {
      const meta = UNIVERSE_BY_SYMBOL.get(quote.symbol);
      if (!meta) return [];
      return [{
        symbol: quote.symbol,
        // Prefer the curated name: provider short names are inconsistent and
        // sometimes truncated mid-word.
        name: meta.name || quote.name || quote.symbol,
        assetClass: meta.assetClass,
        region: meta.region,
        sector: meta.sector,
        exchange: quote.exchange ?? meta.exchange,
        currency: quote.currency ?? meta.currency,
        price: quote.price,
        change: quote.change,
        changePercent: quote.changePercent,
        volume: quote.volume,
        marketCap: null,
        trailingPe: null,
        fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh,
        fiftyTwoWeekLow: quote.fiftyTwoWeekLow,
        rangePercentile: quote.rangePercentile,
        spark: quote.spark.slice(-24),
      }];
    });
  });
}

async function loadPredefinedRows(screenId: string): Promise<ScreenerResultRow[]> {
  return cached(`screener:predefined:v1:${screenId}`, "yahoo-finance", 5 * 60_000, async () => {
    const { rows } = await fetchPredefinedScreen(screenId, 150);
    return rows.map<ScreenerResultRow>(row => {
      const meta = UNIVERSE_BY_SYMBOL.get(row.symbol);
      const price = row.price;
      const high = row.fiftyTwoWeekHigh;
      const low = row.fiftyTwoWeekLow;
      return {
        symbol: row.symbol,
        name: row.name || meta?.name || row.symbol,
        assetClass: meta?.assetClass ?? (row.quoteType?.toLowerCase() === "etf" ? "etf" : "equity"),
        region: meta?.region ?? "us",
        sector: meta?.sector ?? "—",
        exchange: row.exchange,
        currency: row.currency,
        price,
        change: null,
        changePercent: row.changePercent,
        volume: row.volume,
        marketCap: row.marketCap,
        trailingPe: row.trailingPe,
        fiftyTwoWeekHigh: high,
        fiftyTwoWeekLow: low,
        rangePercentile:
          price !== null && high !== null && low !== null && high > low
            ? Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100))
            : null,
        spark: [],
      };
    });
  });
}

const withinRange = (value: number | null, min?: number, max?: number): boolean => {
  // An absent value cannot satisfy a bound, so filtering on it excludes the row
  // rather than silently letting unknowns through.
  if (min === undefined && max === undefined) return true;
  if (value === null) return false;
  if (min !== undefined && value < min) return false;
  if (max !== undefined && value > max) return false;
  return true;
};

function applyFilters(rows: ScreenerResultRow[], filters: ScreenerFilters): ScreenerResultRow[] {
  const search = filters.search?.trim().toLowerCase();

  return rows.filter(row => {
    if (search && !`${row.symbol} ${row.name} ${row.sector}`.toLowerCase().includes(search)) return false;
    if (filters.assetClasses?.length && !filters.assetClasses.includes(row.assetClass as AssetClass)) return false;
    if (filters.regions?.length && !filters.regions.includes(row.region as Region)) return false;
    if (filters.sectors?.length && !filters.sectors.includes(row.sector)) return false;
    if (!withinRange(row.changePercent, filters.minChangePercent, filters.maxChangePercent)) return false;
    if (!withinRange(row.price, filters.minPrice, filters.maxPrice)) return false;
    if (!withinRange(row.volume, filters.minVolume, undefined)) return false;
    if (!withinRange(row.rangePercentile, filters.minRangePercentile, filters.maxRangePercentile)) return false;
    if (!withinRange(row.marketCap, filters.minMarketCap, undefined)) return false;
    if (!withinRange(row.trailingPe, undefined, filters.maxTrailingPe)) return false;
    return true;
  });
}

function sortRows(rows: ScreenerResultRow[], key: ScreenerSortKey, direction: "asc" | "desc"): ScreenerResultRow[] {
  const factor = direction === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = left[key];
    const b = right[key];
    if (typeof a === "string" || typeof b === "string") {
      return String(a ?? "").localeCompare(String(b ?? "")) * factor;
    }
    // Missing numbers always sort last, whichever direction is active, so an
    // unpriced row never occupies the top of a "best performers" list.
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * factor;
  });
}

export async function runScreener(
  source: { mode: "universe" } | { mode: "predefined"; screenId: string },
  filters: ScreenerFilters = {},
) {
  const rows = source.mode === "universe" ? await loadUniverseRows() : await loadPredefinedRows(source.screenId);
  const filtered = applyFilters(rows, filters);
  const sorted = sortRows(filtered, filters.sortKey ?? "changePercent", filters.sortDirection ?? "desc");
  const limit = Math.min(filters.limit ?? 100, 300);

  const priced = filtered.filter(row => row.changePercent !== null);
  const advancing = priced.filter(row => (row.changePercent ?? 0) > 0).length;
  const declining = priced.filter(row => (row.changePercent ?? 0) < 0).length;

  return {
    rows: sorted.slice(0, limit),
    // `matched` is the filter result; `scanned` is what was actually priced, so
    // the UI can be honest about partial provider coverage.
    matched: filtered.length,
    scanned: rows.length,
    universeSize: source.mode === "universe" ? UNIVERSE.length : rows.length,
    breadth: { advancing, declining, unchanged: priced.length - advancing - declining },
    refreshedAt: new Date().toISOString(),
  };
}

/** Static option lists so the client renders filters without a second request. */
export function getScreenerOptions() {
  return {
    assetClasses: ASSET_CLASSES,
    regions: REGIONS,
    sectors: SECTORS,
    predefinedScreens: PREDEFINED_SCREENS,
    universeSize: UNIVERSE.length,
  };
}
