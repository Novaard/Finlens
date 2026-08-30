/**
 * Data-access tests against a real SQLite database.
 *
 * `server/db/index.ts` narrows Drizzle's three dialect-specific builder types
 * through a loosely typed query surface, so the compiler cannot catch a
 * malformed query there. These tests are what actually verify the SQL: they run
 * every exported function against a throwaway on-disk database, checking both
 * the happy path and the details that differ per dialect — upsert semantics,
 * exact decimal round-tripping, and timestamp materialisation.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "finlens-db-"));
const dbFile = path.join(tempDir, "test.db");

// The connection is resolved once from DATABASE_URL on first use, so this must
// be set before the module under test is imported.
process.env.DATABASE_URL = `file:${dbFile}`;

const db = await import("./index");

let userId: number;

beforeAll(async () => {
  const connection = await db.getConnection();
  expect(connection, "SQLite connection should open").not.toBeNull();
  expect(connection?.dialect).toBe("sqlite");

  await db.upsertUser({ openId: "test-open-id", name: "Test User", email: "test@example.com", loginMethod: "dev" });
  const user = await db.getUserByOpenId("test-open-id");
  expect(user).toBeDefined();
  userId = user!.id;
});

afterAll(async () => {
  // Windows will not delete a file that still has an open handle, so the
  // driver has to let go of the database before the directory is removed.
  await db.closeConnection();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("connection", () => {
  it("detects the dialect from the connection string", () => {
    expect(db.detectDialect("file:./data/finlens.db")).toBe("sqlite");
    expect(db.detectDialect("sqlite:./data/finlens.db")).toBe("sqlite");
    expect(db.detectDialect("./data/finlens.db")).toBe("sqlite");
    expect(db.detectDialect(":memory:")).toBe("sqlite");
    expect(db.detectDialect("postgres://user:pw@localhost:5432/finlens")).toBe("postgres");
    expect(db.detectDialect("postgresql://user:pw@localhost:5432/finlens")).toBe("postgres");
    expect(db.detectDialect("mysql://user:pw@localhost:3306/finlens")).toBe("mysql");
  });

  it("rejects a connection string it cannot classify", () => {
    expect(() => db.detectDialect("redis://localhost:6379")).toThrow(/not a recognised connection string/);
  });

  it("creates the database file and its parent directory on first use", () => {
    expect(fs.existsSync(dbFile)).toBe(true);
  });
});

describe("users", () => {
  it("updates an existing row rather than inserting a duplicate", async () => {
    await db.upsertUser({ openId: "test-open-id", name: "Renamed" });
    const user = await db.getUserByOpenId("test-open-id");
    expect(user?.id).toBe(userId);
    expect(user?.name).toBe("Renamed");
    // Email was not part of the second upsert, so it must survive untouched.
    expect(user?.email).toBe("test@example.com");
  });

  it("materialises timestamps as Date objects", async () => {
    const user = await db.getUserByOpenId("test-open-id");
    expect(user?.createdAt).toBeInstanceOf(Date);
    expect(user?.lastSignedIn).toBeInstanceOf(Date);
  });

  it("returns undefined for an unknown openId", async () => {
    expect(await db.getUserByOpenId("nobody")).toBeUndefined();
  });
});

describe("provider cache", () => {
  it("round-trips a JSON payload", async () => {
    await db.setCachedValue("cache:a", "test", { hello: "world", nested: [1, 2, 3] }, 60_000);
    expect(await db.getCachedValue("cache:a")).toEqual({ hello: "world", nested: [1, 2, 3] });
  });

  it("overwrites an existing key instead of failing on the unique index", async () => {
    await db.setCachedValue("cache:a", "test", { hello: "updated" }, 60_000);
    expect(await db.getCachedValue("cache:a")).toEqual({ hello: "updated" });
  });

  it("treats an expired entry as absent", async () => {
    await db.setCachedValue("cache:expired", "test", { stale: true }, -1_000);
    expect(await db.getCachedValue("cache:expired")).toBeUndefined();
  });

  it("prunes expired entries", async () => {
    await db.setCachedValue("cache:expired2", "test", { stale: true }, -1_000);
    await db.pruneExpiredCache();
    expect(await db.getCachedValue("cache:expired2")).toBeUndefined();
    // A live entry must survive the prune.
    expect(await db.getCachedValue("cache:a")).toEqual({ hello: "updated" });
  });
});

describe("watchlist", () => {
  it("upserts on the (userId, symbol) unique index", async () => {
    await db.addWatchlistItem({ userId, symbol: "BBCA.JK", assetClass: "equity" });
    await db.addWatchlistItem({ userId, symbol: "BBCA.JK", assetClass: "equity", label: "Bank BCA" });
    const items = await db.listWatchlist(userId);
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe("Bank BCA");
  });

  it("removes an item", async () => {
    await db.removeWatchlistItem(userId, "BBCA.JK");
    expect(await db.listWatchlist(userId)).toHaveLength(0);
  });

  it("scopes rows to their owner", async () => {
    await db.addWatchlistItem({ userId, symbol: "AAPL", assetClass: "equity" });
    expect(await db.listWatchlist(userId)).toHaveLength(1);
    expect(await db.listWatchlist(userId + 999)).toHaveLength(0);
  });
});

describe("portfolio", () => {
  it("preserves exact decimal strings", async () => {
    await db.addPosition({
      userId,
      symbol: "AAPL",
      assetClass: "equity",
      quantity: "12.50000000",
      costBasis: "187.250000",
      currency: "USD",
      openedAt: new Date("2026-01-15T00:00:00Z"),
    });
    const positions = await db.listPositions(userId);
    expect(positions).toHaveLength(1);
    // Money must never round-trip through a float.
    expect(positions[0].quantity).toBe("12.50000000");
    expect(positions[0].costBasis).toBe("187.250000");
    expect(positions[0].openedAt).toBeInstanceOf(Date);
    expect(positions[0].openedAt.toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });

  it("removes a position", async () => {
    const [position] = await db.listPositions(userId);
    await db.removePosition(userId, position.id);
    expect(await db.listPositions(userId)).toHaveLength(0);
  });
});

describe("price alerts", () => {
  it("stores direction and threshold", async () => {
    await db.addPriceAlert({ userId, symbol: "AAPL", direction: "above", threshold: "250.5" });
    const alerts = await db.listAlerts(userId);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].direction).toBe("above");
    expect(alerts[0].threshold).toBe("250.5");
    expect(alerts[0].isActive).toBe(1);
  });

  it("lists active alerts across users for the scheduled evaluator", async () => {
    expect((await db.listActiveAlerts()).length).toBeGreaterThan(0);
  });

  it("records a trigger time", async () => {
    const [alert] = await db.listAlerts(userId);
    expect(alert.lastTriggeredAt).toBeNull();
    await db.markAlertTriggered(alert.id);
    const [updated] = await db.listAlerts(userId);
    expect(updated.lastTriggeredAt).toBeInstanceOf(Date);
  });

  it("removes an alert", async () => {
    const [alert] = await db.listAlerts(userId);
    await db.removePriceAlert(userId, alert.id);
    expect(await db.listAlerts(userId)).toHaveLength(0);
  });
});
