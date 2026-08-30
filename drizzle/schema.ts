/**
 * Dialect-neutral row types.
 *
 * FinLens supports SQLite, PostgreSQL, and MySQL. Each has its own Drizzle
 * table definition (`schema.sqlite.ts`, `schema.pg.ts`, `schema.mysql.ts`)
 * because Drizzle's column builders are dialect-specific — but the *shape* of a
 * row is identical across all three, and that is what the rest of the app cares
 * about.
 *
 * Declaring the row types here by hand keeps `server/_core`, `shared/types.ts`,
 * and every caller free of any dependency on which driver happens to be active.
 * The per-dialect definitions are checked against these types in
 * `server/db/schema.test.ts`.
 */

export type UserRole = "user" | "admin";

export type User = {
  id: number;
  /** Stable internal identifier. Local accounts use `local:<uuid>`. */
  openId: string;
  name: string | null;
  email: string | null;
  /** Scrypt hash of the account password; null for accounts created without one. */
  passwordHash: string | null;
  loginMethod: string | null;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
};

export type InsertUser = {
  id?: number;
  openId: string;
  name?: string | null;
  email?: string | null;
  passwordHash?: string | null;
  loginMethod?: string | null;
  role?: UserRole;
  createdAt?: Date;
  updatedAt?: Date;
  lastSignedIn?: Date;
};

/** Cached, normalised payloads from the approved public data providers. */
export type ProviderCacheEntry = {
  id: number;
  cacheKey: string;
  provider: string;
  payload: unknown;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type WatchlistItem = {
  id: number;
  userId: number;
  symbol: string;
  assetClass: string;
  label: string | null;
  createdAt: Date;
};

/**
 * Quantities and money are carried as strings end to end.
 *
 * MySQL `decimal`, PostgreSQL `numeric`, and SQLite `text` all surface as
 * strings, which keeps exact decimal values intact instead of rounding them
 * through a float.
 */
export type PortfolioPosition = {
  id: number;
  userId: number;
  symbol: string;
  assetClass: string;
  quantity: string;
  costBasis: string;
  currency: string;
  openedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type AlertDirection = "above" | "below";

export type PriceAlert = {
  id: number;
  userId: number;
  symbol: string;
  direction: AlertDirection;
  threshold: string;
  isActive: number;
  scheduleCronTaskUid: string | null;
  lastTriggeredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
