import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit configuration.
 *
 * The dialect follows `DATABASE_URL` so `pnpm db:push` targets whichever
 * database is configured. Note that day-to-day development does not need this:
 * the app creates and migrates its own schema on startup via the bootstrap DDL
 * in `drizzle/schema.<dialect>.ts`. drizzle-kit is here for teams that prefer
 * versioned migration files against a managed PostgreSQL or MySQL instance.
 */

const url = (process.env.DATABASE_URL ?? "file:./data/finlens.db").trim();

const dialect = /^(postgres|postgresql):\/\//i.test(url)
  ? "postgresql"
  : /^mysql:\/\//i.test(url)
    ? "mysql"
    : "sqlite";

const schema = {
  postgresql: "./drizzle/schema.pg.ts",
  mysql: "./drizzle/schema.mysql.ts",
  sqlite: "./drizzle/schema.sqlite.ts",
}[dialect];

export default defineConfig({
  schema,
  out: `./drizzle/migrations/${dialect}`,
  dialect,
  dbCredentials: { url: url.replace(/^sqlite:(\/\/)?/i, "") },
});
