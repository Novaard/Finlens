/**
 * FinLens data access.
 *
 * Every database query in the app lives here. The public functions are
 * dialect-neutral — callers never learn whether SQLite, PostgreSQL, or MySQL is
 * active.
 *
 * ## Why the query surface is loosely typed
 *
 * Drizzle's `select`/`insert`/`update`/`delete` builders are generic over the
 * dialect, so a union of the three database types has no callable signature —
 * TypeScript cannot pick one overload for a value that might be any of them.
 * Rather than duplicating every query three times, this module narrows the
 * union **once**, through the `QuerySurface` interface below, which names
 * exactly the operations FinLens uses. The runtime behaviour of those
 * operations is identical across the three drivers; only their types differ.
 *
 * The looseness stops at the module boundary: every exported function declares
 * a precise return type drawn from the dialect-neutral row types in
 * `drizzle/schema.ts`, and `server/db/db.test.ts` exercises the real queries
 * against a real SQLite database.
 */

import { and, eq, gt, lt } from "drizzle-orm";
import type { InsertUser, PortfolioPosition, PriceAlert, User, WatchlistItem } from "../../drizzle/schema";
import { ENV } from "../_core/env";
import { getConnection, type Connection } from "./connection";

export { closeConnection, detectDialect, getConnection, resetConnectionForTests } from "./connection";
export type { Connection, Dialect } from "./connection";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The subset of Drizzle's builder API this module relies on. */
type QuerySurface = {
  select: (fields?: any) => any;
  insert: (table: any) => any;
  update: (table: any) => any;
  delete: (table: any) => any;
};

type Handle = {
  dialect: Connection["dialect"];
  q: QuerySurface;
  t: {
    users: any;
    providerCache: any;
    watchlistItems: any;
    portfolioPositions: any;
    priceAlerts: any;
  };
};

/** Returns the active connection narrowed to the query surface, or null. */
async function handle(): Promise<Handle | null> {
  const connection = await getConnection();
  if (!connection) return null;
  return {
    dialect: connection.dialect,
    q: connection.db as unknown as QuerySurface,
    t: connection.schema as unknown as Handle["t"],
  };
}

/**
 * Upsert, spelled per dialect.
 *
 * MySQL uses `ON DUPLICATE KEY UPDATE`; PostgreSQL and SQLite use
 * `ON CONFLICT … DO UPDATE`, which additionally needs the conflict target.
 */
async function upsert(
  h: Handle,
  table: any,
  values: Record<string, unknown>,
  set: Record<string, unknown>,
  conflictTarget: any,
): Promise<void> {
  const insert = h.q.insert(table).values(values);
  if (h.dialect === "mysql") {
    await insert.onDuplicateKeyUpdate({ set });
    return;
  }
  await insert.onConflictDoUpdate({ target: conflictTarget, set });
}

/** Kept for callers that only need to know whether persistence is available. */
export async function getDb() {
  return getConnection();
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const h = await handle();
  if (!h) return;

  const values: Record<string, unknown> = { openId: user.openId };
  const set: Record<string, unknown> = {};
  for (const field of ["name", "email", "loginMethod", "passwordHash"] as const) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      set[field] = user[field] ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    set.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    set.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    set.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(set).length === 0) set.lastSignedIn = new Date();

  await upsert(h, h.t.users, values, set, h.t.users.openId);
}

export async function getUserByOpenId(openId: string): Promise<User | undefined> {
  const h = await handle();
  if (!h) return undefined;
  const rows = await h.q.select().from(h.t.users).where(eq(h.t.users.openId, openId)).limit(1);
  return (rows as User[])[0];
}

export async function getUserByEmail(email: string): Promise<User | undefined> {
  const h = await handle();
  if (!h) return undefined;
  const rows = await h.q.select().from(h.t.users).where(eq(h.t.users.email, email)).limit(1);
  return (rows as User[])[0];
}

export async function countUsers(): Promise<number> {
  const h = await handle();
  if (!h) return 0;
  const rows = await h.q.select({ id: h.t.users.id }).from(h.t.users);
  return (rows as unknown[]).length;
}

export async function touchLastSignedIn(id: number): Promise<void> {
  const h = await handle();
  if (!h) return;
  await h.q.update(h.t.users).set({ lastSignedIn: new Date() }).where(eq(h.t.users.id, id));
}

// ---------------------------------------------------------------------------
// Provider cache
// ---------------------------------------------------------------------------

export async function getCachedValue<T>(cacheKey: string): Promise<T | undefined> {
  const h = await handle();
  if (!h) return undefined;
  const rows = await h.q
    .select({ payload: h.t.providerCache.payload })
    .from(h.t.providerCache)
    .where(and(eq(h.t.providerCache.cacheKey, cacheKey), gt(h.t.providerCache.expiresAt, new Date())))
    .limit(1);
  return (rows as Array<{ payload: T }>)[0]?.payload;
}

export async function setCachedValue(
  cacheKey: string,
  provider: string,
  payload: unknown,
  ttlMs: number,
): Promise<void> {
  const h = await handle();
  if (!h) return;
  const expiresAt = new Date(Date.now() + ttlMs);
  await upsert(
    h,
    h.t.providerCache,
    { cacheKey, provider, payload, expiresAt },
    { provider, payload, expiresAt, updatedAt: new Date() },
    h.t.providerCache.cacheKey,
  );
}

/** Deletes expired rows so the cache table does not grow without bound. */
export async function pruneExpiredCache(): Promise<void> {
  const h = await handle();
  if (!h) return;
  await h.q.delete(h.t.providerCache).where(lt(h.t.providerCache.expiresAt, new Date()));
}

// ---------------------------------------------------------------------------
// Watchlist
// ---------------------------------------------------------------------------

export async function listWatchlist(userId: number): Promise<WatchlistItem[]> {
  const h = await handle();
  if (!h) return [];
  return (await h.q.select().from(h.t.watchlistItems).where(eq(h.t.watchlistItems.userId, userId))) as WatchlistItem[];
}

export async function addWatchlistItem(input: {
  userId: number;
  symbol: string;
  assetClass: string;
  label?: string;
}): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await upsert(
    h,
    h.t.watchlistItems,
    { ...input, label: input.label ?? null },
    { assetClass: input.assetClass, label: input.label ?? null },
    // Matches the (userId, symbol) unique index, so re-adding a symbol updates
    // it instead of failing.
    [h.t.watchlistItems.userId, h.t.watchlistItems.symbol],
  );
}

export async function removeWatchlistItem(userId: number, symbol: string): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await h.q
    .delete(h.t.watchlistItems)
    .where(and(eq(h.t.watchlistItems.userId, userId), eq(h.t.watchlistItems.symbol, symbol)));
}

// ---------------------------------------------------------------------------
// Portfolio
// ---------------------------------------------------------------------------

export async function listPositions(userId: number): Promise<PortfolioPosition[]> {
  const h = await handle();
  if (!h) return [];
  return (await h.q
    .select()
    .from(h.t.portfolioPositions)
    .where(eq(h.t.portfolioPositions.userId, userId))) as PortfolioPosition[];
}

export async function addPosition(input: {
  userId: number;
  symbol: string;
  assetClass: string;
  quantity: string;
  costBasis: string;
  currency: string;
  openedAt: Date;
}): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await h.q.insert(h.t.portfolioPositions).values(input);
}

export async function removePosition(userId: number, id: number): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await h.q
    .delete(h.t.portfolioPositions)
    .where(and(eq(h.t.portfolioPositions.userId, userId), eq(h.t.portfolioPositions.id, id)));
}

// ---------------------------------------------------------------------------
// Price alerts
// ---------------------------------------------------------------------------

export async function listAlerts(userId: number): Promise<PriceAlert[]> {
  const h = await handle();
  if (!h) return [];
  return (await h.q.select().from(h.t.priceAlerts).where(eq(h.t.priceAlerts.userId, userId))) as PriceAlert[];
}

export async function addPriceAlert(input: {
  userId: number;
  symbol: string;
  direction: "above" | "below";
  threshold: string;
}): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await h.q.insert(h.t.priceAlerts).values(input);
}

export async function removePriceAlert(userId: number, id: number): Promise<void> {
  const h = await handle();
  if (!h) throw new Error("Database is unavailable");
  await h.q.delete(h.t.priceAlerts).where(and(eq(h.t.priceAlerts.userId, userId), eq(h.t.priceAlerts.id, id)));
}

export async function listActiveAlerts(): Promise<PriceAlert[]> {
  const h = await handle();
  if (!h) return [];
  return (await h.q.select().from(h.t.priceAlerts).where(eq(h.t.priceAlerts.isActive, 1))) as PriceAlert[];
}

export async function markAlertTriggered(id: number): Promise<void> {
  const h = await handle();
  if (!h) return;
  await h.q.update(h.t.priceAlerts).set({ lastTriggeredAt: new Date() }).where(eq(h.t.priceAlerts.id, id));
}
