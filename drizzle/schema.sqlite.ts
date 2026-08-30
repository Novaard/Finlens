/**
 * SQLite table definitions — the FinLens development default.
 *
 * Column names match `schema.pg.ts` and `schema.mysql.ts` exactly, and the
 * inferred row types match the dialect-neutral types in `schema.ts`.
 *
 * SQLite has no native decimal or timestamp type, so:
 *  - money and quantities use `text` (exact decimal strings, same as the
 *    `decimal`/`numeric` columns in the other dialects)
 *  - timestamps use `integer({ mode: "timestamp" })`, which stores unix seconds
 *    and reads back as a `Date`
 */

import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = () => sql`(unixepoch())`;

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  openId: text("openId").notNull().unique(),
  name: text("name"),
  email: text("email"),
  passwordHash: text("passwordHash"),
  loginMethod: text("loginMethod"),
  role: text("role", { enum: ["user", "admin"] }).default("user").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now()).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now()).notNull(),
  lastSignedIn: integer("lastSignedIn", { mode: "timestamp" }).default(now()).notNull(),
});

export const providerCache = sqliteTable(
  "provider_cache",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cacheKey: text("cacheKey").notNull().unique(),
    provider: text("provider").notNull(),
    payload: text("payload", { mode: "json" }).$type<unknown>().notNull(),
    expiresAt: integer("expiresAt", { mode: "timestamp" }).notNull(),
    createdAt: integer("createdAt", { mode: "timestamp" }).default(now()).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now()).notNull(),
  },
  table => [index("provider_cache_expiry_idx").on(table.expiresAt)],
);

export const watchlistItems = sqliteTable(
  "watchlist_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("userId").notNull(),
    symbol: text("symbol").notNull(),
    assetClass: text("assetClass").notNull().default("equity"),
    label: text("label"),
    createdAt: integer("createdAt", { mode: "timestamp" }).default(now()).notNull(),
  },
  table => [
    index("watchlist_user_idx").on(table.userId),
    uniqueIndex("watchlist_user_symbol_uq").on(table.userId, table.symbol),
  ],
);

export const portfolioPositions = sqliteTable(
  "portfolio_positions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("userId").notNull(),
    symbol: text("symbol").notNull(),
    assetClass: text("assetClass").notNull().default("equity"),
    quantity: text("quantity").notNull(),
    costBasis: text("costBasis").notNull(),
    currency: text("currency").notNull().default("USD"),
    openedAt: integer("openedAt", { mode: "timestamp" }).notNull(),
    createdAt: integer("createdAt", { mode: "timestamp" }).default(now()).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now()).notNull(),
  },
  table => [index("positions_user_idx").on(table.userId)],
);

export const priceAlerts = sqliteTable(
  "price_alerts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("userId").notNull(),
    symbol: text("symbol").notNull(),
    direction: text("direction", { enum: ["above", "below"] }).notNull(),
    threshold: text("threshold").notNull(),
    isActive: integer("isActive").notNull().default(1),
    scheduleCronTaskUid: text("schedule_cron_task_uid"),
    lastTriggeredAt: integer("lastTriggeredAt", { mode: "timestamp" }),
    createdAt: integer("createdAt", { mode: "timestamp" }).default(now()).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now()).notNull(),
  },
  table => [
    index("alerts_user_idx").on(table.userId),
    index("alerts_schedule_idx").on(table.scheduleCronTaskUid),
  ],
);

/**
 * Idempotent bootstrap DDL.
 *
 * SQLite is the zero-setup development default, so FinLens creates and migrates
 * its own database file on startup rather than requiring a drizzle-kit step.
 * Every statement is `IF NOT EXISTS`, so running it on every boot is safe.
 */
export const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    openId TEXT NOT NULL UNIQUE,
    name TEXT,
    email TEXT,
    passwordHash TEXT,
    loginMethod TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
    updatedAt INTEGER NOT NULL DEFAULT (unixepoch()),
    lastSignedIn INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE TABLE IF NOT EXISTS provider_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cacheKey TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL,
    payload TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
    updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS provider_cache_expiry_idx ON provider_cache (expiresAt)`,
  `CREATE TABLE IF NOT EXISTS watchlist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    assetClass TEXT NOT NULL DEFAULT 'equity',
    label TEXT,
    createdAt INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS watchlist_user_idx ON watchlist_items (userId)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS watchlist_user_symbol_uq ON watchlist_items (userId, symbol)`,
  `CREATE TABLE IF NOT EXISTS portfolio_positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    assetClass TEXT NOT NULL DEFAULT 'equity',
    quantity TEXT NOT NULL,
    costBasis TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    openedAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
    updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS positions_user_idx ON portfolio_positions (userId)`,
  `CREATE TABLE IF NOT EXISTS price_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    direction TEXT NOT NULL,
    threshold TEXT NOT NULL,
    isActive INTEGER NOT NULL DEFAULT 1,
    schedule_cron_task_uid TEXT,
    lastTriggeredAt INTEGER,
    createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
    updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
  `CREATE INDEX IF NOT EXISTS alerts_user_idx ON price_alerts (userId)`,
  `CREATE INDEX IF NOT EXISTS alerts_schedule_idx ON price_alerts (schedule_cron_task_uid)`,
];
