import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { listActiveAlerts, markAlertTriggered, pruneExpiredCache } from "./db";
import { getDashboardSnapshot, getQuote } from "./marketData";

/**
 * Scheduled cache refresh and alert evaluation.
 *
 * Guarded by a shared secret rather than a user session: the caller is a cron
 * job, not a person. Set `CRON_SECRET` and send it as `Authorization: Bearer
 * <secret>` or `X-Cron-Secret`. With no secret configured the endpoint is
 * disabled outright rather than left open.
 */
function isAuthorisedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const provided = bearer ?? (typeof req.headers["x-cron-secret"] === "string" ? req.headers["x-cron-secret"] : null);
  if (!provided) return false;

  // Hash both sides to a fixed 32 bytes before comparing. The previous
  // length pre-check compared UTF-16 code units while `timingSafeEqual`
  // compares UTF-8 bytes, so any header containing a character above U+007F
  // could pass the check and then throw ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH --
  // which fell into the 500 handler and returned a stack trace to an
  // unauthenticated caller. Hashing also keeps the comparison constant-time
  // regardless of length.
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(provided), digest(secret));
}

export async function refreshMarketCache(req: Request, res: Response) {
  // Authorisation is checked OUTSIDE the try, so a rejection can never be
  // reinterpreted by the 500 handler below.
  if (!isAuthorisedCron(req)) {
    return res.status(403).json({
      error: process.env.CRON_SECRET
        ? "A valid cron secret is required."
        : "This endpoint is disabled because CRON_SECRET is not configured.",
    });
  }

  const startedAt = Date.now();
  try {
    const snapshot = await getDashboardSnapshot();
    const alerts = await listActiveAlerts();
    const triggered: number[] = [];
    for (const alert of alerts) {
      try {
        const quote = await getQuote(alert.symbol);
        const threshold = Number(alert.threshold);
        const shouldTrigger = alert.direction === "above" ? quote.price >= threshold : quote.price <= threshold;
        if (shouldTrigger) {
          await markAlertTriggered(alert.id);
          triggered.push(alert.id);
        }
      } catch (error) {
        console.warn(`[Market Refresh] Alert ${alert.id} could not be evaluated`, error);
      }
    }
    // Expired rows are never read, but they still occupy the cache table — and
    // on SQLite that means the local database file only ever grows.
    await pruneExpiredCache().catch(error => console.warn("[Market Refresh] Cache prune failed", error));

    // The snapshot already knows which providers degraded; returning that lets
    // a monitor alert on partial success instead of trusting a bare `ok: true`.
    const degraded = Object.entries(snapshot.unavailable ?? {})
      .filter(([, value]) => value)
      .map(([key, value]) => `${key}: ${value}`);
    const elapsedMs = Date.now() - startedAt;
    console.log(
      `[Market Refresh] completed in ${elapsedMs}ms — ${alerts.length} alerts evaluated, ` +
        `${triggered.length} triggered${degraded.length ? `, degraded: ${degraded.join("; ")}` : ""}`,
    );

    return res.json({
      ok: true,
      refreshedAt: snapshot.refreshedAt,
      triggeredAlertIds: triggered,
      alertsEvaluated: alerts.length,
      degraded,
      elapsedMs,
    });
  } catch (error) {
    const err = error instanceof Error ? error : new Error("Unknown scheduled refresh error");
    // The stack is logged, never returned: it leaks absolute filesystem paths.
    console.error("[Market Refresh] failed", err);
    return res.status(500).json({ error: err.message, timestamp: new Date().toISOString() });
  }
}
