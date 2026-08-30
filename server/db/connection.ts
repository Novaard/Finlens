/**
 * Database connection resolution.
 *
 * FinLens supports SQLite, PostgreSQL, and MySQL. The driver is chosen from the
 * `DATABASE_URL` scheme, and each driver is loaded with a dynamic import so an
 * unused one never has to be installed or resolvable.
 *
 * SQLite is the development default: the file, its parent directory, and the
 * whole schema are created on first use, so `pnpm dev` needs no database setup.
 */

import fs from "node:fs";
import path from "node:path";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { MySql2Database } from "drizzle-orm/mysql2";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import * as mysqlSchema from "../../drizzle/schema.mysql";
import * as pgSchema from "../../drizzle/schema.pg";
import * as sqliteSchema from "../../drizzle/schema.sqlite";

export type Dialect = "sqlite" | "postgres" | "mysql";

export type Connection =
  | { dialect: "sqlite"; db: BetterSQLite3Database<typeof sqliteSchema>; schema: typeof sqliteSchema }
  | { dialect: "postgres"; db: NodePgDatabase<typeof pgSchema>; schema: typeof pgSchema }
  | { dialect: "mysql"; db: MySql2Database<typeof mysqlSchema>; schema: typeof mysqlSchema };

/** Default when `DATABASE_URL` is unset — zero-setup local development. */
const DEFAULT_SQLITE_URL = "file:./data/finlens.db";

export function detectDialect(url: string): Dialect {
  const value = url.trim();
  if (/^(postgres|postgresql):\/\//i.test(value)) return "postgres";
  if (/^mysql:\/\//i.test(value)) return "mysql";
  if (/^(sqlite|file):/i.test(value)) return "sqlite";
  // A bare filesystem path is treated as SQLite, which is what a path like
  // "./data/finlens.db" or "C:\\data\\finlens.db" is almost always meant to be.
  if (/\.(db|sqlite|sqlite3)$/i.test(value) || value === ":memory:") return "sqlite";
  throw new Error(
    `DATABASE_URL "${value.slice(0, 24)}…" is not a recognised connection string. ` +
      `Expected a postgres://, mysql://, sqlite:/file: URL, or a path to a .db file.`,
  );
}

/** Strips the `sqlite:` / `file:` prefix and resolves the path against the repo root. */
function resolveSqlitePath(url: string): string {
  const raw = url.replace(/^(sqlite|file):(\/\/)?/i, "").trim();
  if (raw === ":memory:" || raw === "") return ":memory:";
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}


/**
 * Adds a column to an existing table when it is missing.
 *
 * The bootstrap DDL uses `CREATE TABLE IF NOT EXISTS`, which does nothing for a
 * database created before a column was introduced. This closes that gap without
 * requiring a migration tool for what is, in practice, an additive change.
 */
async function ensureColumn(
  dialect: Dialect,
  exec: (sql: string) => Promise<unknown>,
  probe: (sql: string) => Promise<unknown[]>,
  table: string,
  column: string,
  definition: string,
): Promise<void> {
  try {
    if (dialect === "sqlite") {
      const columns = (await probe(`PRAGMA table_info(${table})`)) as Array<{ name?: string }>;
      if (columns.some(row => row.name === column)) return;
      await exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } else if (dialect === "postgres") {
      // PostgreSQL supports the idempotent form directly.
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${column}" ${definition}`);
    } else {
      const rows = (await probe(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME = '${column}'`,
      )) as unknown[];
      if (rows.length) return;
      await exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
    console.log(`[Database] Added missing column ${table}.${column}`);
  } catch (error) {
    console.warn(`[Database] Could not ensure ${table}.${column}:`, error instanceof Error ? error.message : error);
  }
}

async function connectSqlite(url: string): Promise<Connection> {
  const { drizzle } = await import("drizzle-orm/better-sqlite3");
  const { default: Database } = await import("better-sqlite3");

  const file = resolveSqlitePath(url);
  if (file !== ":memory:") {
    // The app owns its own database file, so create the directory rather than
    // failing when `data/` does not exist yet.
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  const sqlite = new Database(file);
  // WAL keeps reads from blocking the scheduled refresh writer, and a busy
  // timeout stops a concurrent write from failing outright under load.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");

  for (const statement of sqliteSchema.BOOTSTRAP_STATEMENTS) sqlite.exec(statement);
  await ensureColumn(
    "sqlite",
    async statement => sqlite.exec(statement),
    async statement => sqlite.prepare(statement).all() as unknown[],
    "users",
    "passwordHash",
    "TEXT",
  );

  closeActiveConnection = async () => {
    sqlite.close();
  };
  console.log(`[Database] SQLite ready at ${file === ":memory:" ? "in-memory" : path.relative(process.cwd(), file)}`);
  return { dialect: "sqlite", db: drizzle(sqlite, { schema: sqliteSchema }), schema: sqliteSchema };
}

async function connectPostgres(url: string): Promise<Connection> {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { default: pg } = await import("pg");

  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const client = await pool.connect();
  try {
    for (const statement of pgSchema.BOOTSTRAP_STATEMENTS) await client.query(statement);
    await ensureColumn(
      "postgres",
      async statement => client.query(statement),
      async statement => (await client.query(statement)).rows,
      "users",
      "passwordHash",
      "TEXT",
    );
  } finally {
    client.release();
  }

  closeActiveConnection = async () => pool.end();
  console.log(`[Database] PostgreSQL ready at ${new URL(url).host}`);
  return { dialect: "postgres", db: drizzle(pool, { schema: pgSchema }), schema: pgSchema };
}

async function connectMysql(url: string): Promise<Connection> {
  const { drizzle } = await import("drizzle-orm/mysql2");
  const { default: mysql } = await import("mysql2/promise");

  // `multipleStatements` stays off; each bootstrap statement is executed alone.
  const pool = mysql.createPool(url);
  for (const statement of mysqlSchema.BOOTSTRAP_STATEMENTS) await pool.query(statement);
  await ensureColumn(
    "mysql",
    async statement => pool.query(statement),
    async statement => (await pool.query(statement))[0] as unknown[],
    "users",
    "passwordHash",
    "TEXT",
  );

  closeActiveConnection = async () => pool.end();
  console.log(`[Database] MySQL ready at ${new URL(url).host}`);
  return { dialect: "mysql", db: drizzle(pool, { schema: mysqlSchema, mode: "default" }), schema: mysqlSchema };
}

let connectionPromise: Promise<Connection | null> | null = null;
/** Driver-specific teardown, registered when the connection is opened. */
let closeActiveConnection: (() => Promise<void>) | null = null;

/**
 * Returns the shared connection, opening it on first use.
 *
 * A failure is logged and cached as `null` rather than thrown: FinLens is
 * designed to run without a database (losing the provider cache and the
 * personal workspace), so a bad connection string must not take the app down.
 */
export function getConnection(): Promise<Connection | null> {
  if (connectionPromise) return connectionPromise;

  connectionPromise = (async () => {
    const url = (process.env.DATABASE_URL ?? DEFAULT_SQLITE_URL).trim() || DEFAULT_SQLITE_URL;
    try {
      const dialect = detectDialect(url);
      if (dialect === "postgres") return await connectPostgres(url);
      if (dialect === "mysql") return await connectMysql(url);
      return await connectSqlite(url);
    } catch (error) {
      console.warn(
        "[Database] Connection failed; running without persistence. " +
          "The provider cache and the personal workspace will be unavailable.",
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  })();

  return connectionPromise;
}

/**
 * Closes the active connection and releases its handles.
 *
 * On Windows an open SQLite file cannot be deleted, so tests must call this
 * before cleaning up their temporary directory. It is also the graceful-shutdown
 * path for the server process.
 */
export async function closeConnection(): Promise<void> {
  const close = closeActiveConnection;
  closeActiveConnection = null;
  connectionPromise = null;
  if (close) await close();
}

/** Test hook: drops the memoised connection so the next call reconnects. */
export function resetConnectionForTests() {
  connectionPromise = null;
  closeActiveConnection = null;
}
