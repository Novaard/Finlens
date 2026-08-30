/**
 * Provider response cache.
 *
 * Wraps the `provider_cache` table so every outbound provider call shares one
 * TTL policy. When `DATABASE_URL` is unset the storage helpers no-op, which
 * makes this a transparent pass-through — the app still works, but every
 * request reaches the provider directly and free-tier quotas drain quickly.
 */

import { getCachedValue, setCachedValue } from "./db";

/**
 * In-flight request deduplication.
 *
 * Without this, a dashboard that fans out to the same symbol from several
 * panels issues several identical upstream requests before the first one has
 * been written to the cache.
 */
const inFlight = new Map<string, Promise<unknown>>();

/** Set FINLENS_DEBUG_CACHE=1 to trace every hit, miss, and upstream latency. */
const TRACE = process.env.FINLENS_DEBUG_CACHE === "1";

export async function cached<T>(key: string, provider: string, ttlMs: number, request: () => Promise<T>): Promise<T> {
  const hit = await getCachedValue<T>(key);
  if (hit !== undefined) {
    if (TRACE) console.log(`[cache] hit  ${provider} ${key}`);
    return hit;
  }

  const pending = inFlight.get(key);
  if (pending) {
    if (TRACE) console.log(`[cache] join ${provider} ${key}`);
    return pending as Promise<T>;
  }

  const task = (async () => {
    const startedAt = Date.now();
    try {
      const value = await request();
      // The write is best-effort and must not fail the read. A cache-table
      // write error used to reject here -- after the provider had already
      // answered -- and surfaced to the reader as "the provider did not
      // respond", which sent every investigation in the wrong direction.
      try {
        await setCachedValue(key, provider, value, ttlMs);
      } catch (error) {
        console.warn(`[cache] write failed for ${key} (${provider}); serving the fetched value anyway`, error);
      }
      if (TRACE) console.log(`[cache] miss ${provider} ${key} — upstream ${Date.now() - startedAt}ms`);
      return value;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
}
