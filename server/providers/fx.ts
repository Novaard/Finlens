/**
 * Foreign-exchange rates from free providers, keyless first.
 *
 * Order of preference:
 *  1. Frankfurter — ECB reference rates, no key, no quota. Authoritative for the
 *     ~30 currencies the ECB publishes, but does not cover every currency.
 *  2. open.er-api.com — no key, ~160 currencies, updated daily.
 *  3. ExchangeRate-API v6 — only when `EXCHANGERATE_API_KEY` is configured.
 *
 * The keyed provider is last precisely so FinLens works with an empty `.env`.
 */

import { ENV } from "../_core/env";
import { fetchJson, firstSuccessful } from "./http";

export type FxRates = {
  base: string;
  rates: Record<string, number>;
  /** Provider's own as-of time, not the time FinLens fetched it. */
  updatedAt: string;
  nextUpdateAt: string | null;
  source: string;
};

type FrankfurterPayload = { base?: string; date?: string; rates?: Record<string, number> };
type OpenErApiPayload = {
  result?: string;
  base_code?: string;
  rates?: Record<string, number>;
  time_last_update_utc?: string;
  time_next_update_utc?: string;
};
type ExchangeRateApiPayload = {
  result?: string;
  conversion_rates?: Record<string, number>;
  time_last_update_utc?: string;
  time_next_update_utc?: string;
};

async function fromFrankfurter(base: string): Promise<FxRates> {
  const payload = await fetchJson<FrankfurterPayload>(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`);
  if (!payload.rates || !Object.keys(payload.rates).length) throw new Error("Frankfurter returned no FX rates");
  return {
    base,
    // The base itself is omitted by the provider; include it so consumers can
    // convert without special-casing the identity rate.
    rates: { [base]: 1, ...payload.rates },
    updatedAt: payload.date ? new Date(`${payload.date}T00:00:00Z`).toISOString() : new Date().toISOString(),
    nextUpdateAt: null,
    source: "Frankfurter (ECB reference rates)",
  };
}

async function fromOpenErApi(base: string): Promise<FxRates> {
  const payload = await fetchJson<OpenErApiPayload>(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
  if (payload.result !== "success" || !payload.rates) throw new Error("open.er-api returned no FX rates");
  return {
    base,
    rates: payload.rates,
    updatedAt: payload.time_last_update_utc ? new Date(payload.time_last_update_utc).toISOString() : new Date().toISOString(),
    nextUpdateAt: payload.time_next_update_utc ? new Date(payload.time_next_update_utc).toISOString() : null,
    source: "open.er-api.com",
  };
}

async function fromExchangeRateApi(base: string): Promise<FxRates> {
  if (!ENV.exchangeRateApiKey) throw new Error("ExchangeRate-API key is not configured");
  const payload = await fetchJson<ExchangeRateApiPayload>(
    `https://v6.exchangerate-api.com/v6/${encodeURIComponent(ENV.exchangeRateApiKey)}/latest/${encodeURIComponent(base)}`,
  );
  if (payload.result !== "success" || !payload.conversion_rates) throw new Error("ExchangeRate-API returned no FX data");
  return {
    base,
    rates: payload.conversion_rates,
    updatedAt: payload.time_last_update_utc ? new Date(payload.time_last_update_utc).toISOString() : new Date().toISOString(),
    nextUpdateAt: payload.time_next_update_utc ? new Date(payload.time_next_update_utc).toISOString() : null,
    source: "ExchangeRate-API",
  };
}

/**
 * Fetches spot rates for `base`, falling through the provider chain.
 *
 * Frankfurter is tried first for its ECB provenance; open.er-api covers the
 * long tail of currencies Frankfurter omits (IDR is covered by both).
 *
 * The results are then *merged* rather than used alone. Frankfurter publishes
 * roughly thirty ECB currencies, so on its own it leaves a reader in Riyadh,
 * Ho Chi Minh City, or Buenos Aires with no rate at all. Merging keeps the ECB
 * number wherever one exists and fills only the gaps from the wider provider,
 * so no rate is ever silently replaced by a less authoritative one.
 */
export async function fetchFxRates(base: string): Promise<FxRates> {
  const { value } = await firstSuccessful<FxRates>([
    { label: "frankfurter", run: () => fromFrankfurter(base) },
    { label: "open-er-api", run: () => fromOpenErApi(base) },
    { label: "exchangerate-api", run: () => fromExchangeRateApi(base) },
  ]);

  // Only worth a second call when the primary is the narrow ECB set.
  if (!value.source.startsWith("Frankfurter")) return value;

  const wider = await fromOpenErApi(base).catch(() => null);
  if (!wider) return value;

  const merged = { ...value.rates };
  let filled = 0;
  for (const [code, rate] of Object.entries(wider.rates)) {
    if (typeof merged[code] !== "number" && Number.isFinite(rate)) {
      merged[code] = rate;
      filled += 1;
    }
  }
  if (!filled) return value;

  return {
    ...value,
    rates: merged,
    source: `${value.source} + open.er-api.com for ${filled} currencies the ECB does not publish`,
  };
}
