/**
 * PostgreSQL table definitions.
 *
 * Column names and inferred row types match `schema.sqlite.ts`,
 * `schema.mysql.ts`, and the dialect-neutral types in `schema.ts`.
 *
 * `numeric` reads back as a string, matching MySQL `decimal` and the SQLite
 * `text` columns, so exact decimal values survive the round trip.
 */

import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: text("passwordHash"),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: varchar("role", { length: 16, enum: ["user", "admin"] }).default("user").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn", { withTimezone: true }).defaultNow().notNull(),
});

export const providerCache = pgTable(
  "provider_cache",
  {
    id: serial("id").primaryKey(),
    cacheKey: varchar("cacheKey", { length: 255 }).notNull().unique(),
    provider: varchar("provider", { length: 64 }).notNull(),
    payload: jsonb("payload").$type<unknown>().notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [index("provider_cache_expiry_idx").on(table.expiresAt)],
);

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    assetClass: varchar("assetClass", { length: 32 }).notNull().default("equity"),
    label: varchar("label", { length: 120 }),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    index("watchlist_user_idx").on(table.userId),
    uniqueIndex("watchlist_user_symbol_uq").on(table.userId, table.symbol),
  ],
);

export const portfolioPositions = pgTable(
  "portfolio_positions",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    assetClass: varchar("assetClass", { length: 32 }).notNull().default("equity"),
    quantity: numeric("quantity", { precision: 20, scale: 8 }).notNull(),
    costBasis: numeric("costBasis", { precision: 18, scale: 6 }).notNull(),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    openedAt: timestamp("openedAt", { withTimezone: true }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [index("positions_user_idx").on(table.userId)],
);

export const priceAlerts = pgTable(
  "price_alerts",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    direction: varchar("direction", { length: 8, enum: ["above", "below"] }).notNull(),
    threshold: numeric("threshold", { precision: 18, scale: 6 }).notNull(),
    isActive: integer("isActive").notNull().default(1),
    scheduleCronTaskUid: varchar("schedule_cron_task_uid", { length: 65 }),
    lastTriggeredAt: timestamp("lastTriggeredAt", { withTimezone: true }),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    index("alerts_user_idx").on(table.userId),
    index("alerts_schedule_idx").on(table.scheduleCronTaskUid),
  ],
);

/** Idempotent bootstrap DDL — see the note in `schema.sqlite.ts`. */
export const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    "openId" VARCHAR(64) NOT NULL UNIQUE,
    name TEXT,
    email VARCHAR(320),
    "passwordHash" TEXT,
    "loginMethod" VARCHAR(64),
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "lastSignedIn" TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS provider_cache (
    id SERIAL PRIMARY KEY,
    "cacheKey" VARCHAR(255) NOT NULL UNIQUE,
    provider VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS provider_cache_expiry_idx ON provider_cache ("expiresAt")`,
  `CREATE TABLE IF NOT EXISTS watchlist_items (
    id SERIAL PRIMARY KEY,
    "userId" INTEGER NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    "assetClass" VARCHAR(32) NOT NULL DEFAULT 'equity',
    label VARCHAR(120),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS watchlist_user_idx ON watchlist_items ("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS watchlist_user_symbol_uq ON watchlist_items ("userId", symbol)`,
  `CREATE TABLE IF NOT EXISTS portfolio_positions (
    id SERIAL PRIMARY KEY,
    "userId" INTEGER NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    "assetClass" VARCHAR(32) NOT NULL DEFAULT 'equity',
    quantity NUMERIC(20, 8) NOT NULL,
    "costBasis" NUMERIC(18, 6) NOT NULL,
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    "openedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS positions_user_idx ON portfolio_positions ("userId")`,
  `CREATE TABLE IF NOT EXISTS price_alerts (
    id SERIAL PRIMARY KEY,
    "userId" INTEGER NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    direction VARCHAR(8) NOT NULL,
    threshold NUMERIC(18, 6) NOT NULL,
    "isActive" INTEGER NOT NULL DEFAULT 1,
    schedule_cron_task_uid VARCHAR(65),
    "lastTriggeredAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS alerts_user_idx ON price_alerts ("userId")`,
  `CREATE INDEX IF NOT EXISTS alerts_schedule_idx ON price_alerts (schedule_cron_task_uid)`,
];
