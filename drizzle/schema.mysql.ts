/**
 * MySQL / TiDB table definitions — the original FinLens schema.
 *
 * Column names and inferred row types match `schema.sqlite.ts`,
 * `schema.pg.ts`, and the dialect-neutral types in `schema.ts`.
 */

import { decimal, index, int, json, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: text("passwordHash"),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const providerCache = mysqlTable("provider_cache", {
  id: int("id").autoincrement().primaryKey(),
  cacheKey: varchar("cacheKey", { length: 255 }).notNull().unique(),
  provider: varchar("provider", { length: 64 }).notNull(),
  payload: json("payload").$type<unknown>().notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("provider_cache_expiry_idx").on(table.expiresAt)]);

export const watchlistItems = mysqlTable("watchlist_items", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  assetClass: varchar("assetClass", { length: 32 }).notNull().default("equity"),
  label: varchar("label", { length: 120 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("watchlist_user_idx").on(table.userId),
  uniqueIndex("watchlist_user_symbol_uq").on(table.userId, table.symbol),
]);

export const portfolioPositions = mysqlTable("portfolio_positions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  assetClass: varchar("assetClass", { length: 32 }).notNull().default("equity"),
  quantity: decimal("quantity", { precision: 20, scale: 8 }).notNull(),
  costBasis: decimal("costBasis", { precision: 18, scale: 6 }).notNull(),
  currency: varchar("currency", { length: 8 }).notNull().default("USD"),
  openedAt: timestamp("openedAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("positions_user_idx").on(table.userId)]);

export const priceAlerts = mysqlTable("price_alerts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  direction: mysqlEnum("direction", ["above", "below"]).notNull(),
  threshold: decimal("threshold", { precision: 18, scale: 6 }).notNull(),
  isActive: int("isActive").notNull().default(1),
  scheduleCronTaskUid: varchar("schedule_cron_task_uid", { length: 65 }),
  lastTriggeredAt: timestamp("lastTriggeredAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  index("alerts_user_idx").on(table.userId),
  index("alerts_schedule_idx").on(table.scheduleCronTaskUid),
]);

/**
 * Idempotent bootstrap DDL — see the note in `schema.sqlite.ts`.
 *
 * MySQL does not support `CREATE INDEX IF NOT EXISTS`, so the indexes are
 * declared inline in the table definitions instead.
 */
export const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    openId VARCHAR(64) NOT NULL UNIQUE,
    name TEXT,
    email VARCHAR(320),
    passwordHash TEXT,
    loginMethod VARCHAR(64),
    role ENUM('user','admin') NOT NULL DEFAULT 'user',
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    lastSignedIn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS provider_cache (
    id INT AUTO_INCREMENT PRIMARY KEY,
    cacheKey VARCHAR(255) NOT NULL UNIQUE,
    provider VARCHAR(64) NOT NULL,
    payload JSON NOT NULL,
    expiresAt TIMESTAMP NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX provider_cache_expiry_idx (expiresAt)
  )`,
  `CREATE TABLE IF NOT EXISTS watchlist_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    assetClass VARCHAR(32) NOT NULL DEFAULT 'equity',
    label VARCHAR(120),
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX watchlist_user_idx (userId),
    UNIQUE INDEX watchlist_user_symbol_uq (userId, symbol)
  )`,
  `CREATE TABLE IF NOT EXISTS portfolio_positions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    assetClass VARCHAR(32) NOT NULL DEFAULT 'equity',
    quantity DECIMAL(20, 8) NOT NULL,
    costBasis DECIMAL(18, 6) NOT NULL,
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    openedAt TIMESTAMP NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX positions_user_idx (userId)
  )`,
  `CREATE TABLE IF NOT EXISTS price_alerts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    direction ENUM('above','below') NOT NULL,
    threshold DECIMAL(18, 6) NOT NULL,
    isActive INT NOT NULL DEFAULT 1,
    schedule_cron_task_uid VARCHAR(65),
    lastTriggeredAt TIMESTAMP NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX alerts_user_idx (userId),
    INDEX alerts_schedule_idx (schedule_cron_task_uid)
  )`,
];
