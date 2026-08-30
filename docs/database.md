# FinLens database

FinLens runs on **SQLite, PostgreSQL, or MySQL**. The driver is chosen from the `DATABASE_URL`
scheme, and every dialect creates its own schema on startup — there is no migration step to run
before the app works, on any of the three. SQLite is the default: it needs no server, and the app
creates the file, its parent directory, and all five tables on first use.

This document covers how the driver is selected, what happens when there is no database at all, the
five tables and their columns in each dialect, the query layer, and the parts of `drizzle/` that are
historical rather than live.

Verified against the source on 2026-08-30.

---

## Choosing a database

| Database | `DATABASE_URL` | Requires |
| --- | --- | --- |
| **SQLite** (default) | `file:./data/finlens.db` · `sqlite:./data/finlens.db` · `./data/finlens.db` · `:memory:` | nothing — one file |
| PostgreSQL | `postgres://user:pass@host:5432/finlens` or `postgresql://…` | a running server |
| MySQL / TiDB | `mysql://user:pass@host:3306/finlens` | a running server |

`detectDialect()` in [`server/db/connection.ts`](../server/db/connection.ts) classifies the string:
`postgres://` or `postgresql://` → PostgreSQL, `mysql://` → MySQL, a `sqlite:`/`file:` prefix →
SQLite. A bare filesystem path ending in `.db`, `.sqlite`, or `.sqlite3`, and the literal
`:memory:`, are also treated as SQLite, because that is almost always what such a path means.
Anything it cannot classify throws:

```
DATABASE_URL "redis://localhost:6379…" is not a recognised connection string.
Expected a postgres://, mysql://, sqlite:/file: URL, or a path to a .db file.
```

(The URL is truncated to its first 24 characters in the message, so a long connection string is not
echoed in full.)

Unset or blank falls back to `file:./data/finlens.db`.

> `server/_core/env.ts` exposes an `ENV.databaseUrl` field, but **nothing reads it** — the connection
> layer reads `process.env.DATABASE_URL` itself, and `ENV.databaseUrl` defaults to the empty string
> rather than to the SQLite path. Do not start using it expecting the documented default.

### Running with no database at all

A connection failure is caught, logged as a warning, and cached as `null`. It is never thrown, so a
bad connection string cannot take the app down:

```
[Database] Connection failed; running without persistence.
The provider cache and the personal workspace will be unavailable.
```

What that costs you is precise. Every read function degrades to an empty result — `listWatchlist`
returns `[]`, `getUserByOpenId` returns `undefined`, `getCachedValue` returns `undefined`, so
`cached()` becomes a transparent pass-through and every request reaches the provider directly,
draining free-tier quota much faster. Writes split: cache and user writes silently no-op, while
every personal-workspace mutation (`addWatchlistItem`, `addPosition`, `addPriceAlert`, and the
removals) throws `Database is unavailable` rather than pretending to have saved something.

---

## Bootstrap: the schema creates itself

Each dialect module exports a `BOOTSTRAP_STATEMENTS` array of idempotent `CREATE TABLE IF NOT EXISTS`
and index statements, and `getConnection()` runs the whole array on connect — for **all three**
dialects, not only SQLite. Running it on every boot is safe by construction, which is why
`pnpm db:push` is optional everywhere (see [Versioned migrations](#versioned-migrations-optional)).

For SQLite specifically the sequence is:

1. Strip the `sqlite:` / `file:` prefix and resolve a relative path against `process.cwd()`.
2. `fs.mkdirSync(dirname, { recursive: true })` — the app owns its database file, so it creates
   `data/` rather than failing when it is absent.
3. Open the file.
4. Set three pragmas: `journal_mode = WAL` (reads do not block the scheduled-refresh writer),
   `busy_timeout = 5000` (a concurrent write waits instead of failing outright), and
   `foreign_keys = ON`.
5. Run the bootstrap statements.

PostgreSQL takes one client out of a `max: 10` pool for the bootstrap and releases it in a `finally`.
MySQL leaves `multipleStatements` off and issues each statement alone; because MySQL has no
`CREATE INDEX IF NOT EXISTS`, its indexes are declared inline in the `CREATE TABLE` bodies instead of
as separate statements.

Each driver is loaded with a dynamic `import()`, so an unused one never has to resolve — though
`better-sqlite3`, `pg`, and `mysql2` are all declared as runtime dependencies. The connection itself
is memoised in a module-level promise and opened once per process on first use.

### Additive columns on an existing database

`CREATE TABLE IF NOT EXISTS` does nothing to a table that already exists, so a column added after a
database was created would never appear. `ensureColumn()` closes that gap without requiring a
migration tool for what is, in practice, an additive change. It probes differently per dialect —
`PRAGMA table_info(<table>)` on SQLite, the natively idempotent
`ALTER TABLE … ADD COLUMN IF NOT EXISTS` on PostgreSQL, `information_schema.COLUMNS` on MySQL — and
any failure is downgraded to a `console.warn` rather than blocking startup.

Today it is called exactly once per dialect, for `users.passwordHash TEXT`. You can see it having
run: on a database created before that column existed, `passwordHash` is the *last* column of
`users`, after `lastSignedIn`, whereas a freshly created one has it in the DDL order between `email`
and `loginMethod`. Both orderings are legitimate.

Adding a column means touching all three `drizzle/schema.<dialect>.ts` files, the neutral row type in
`drizzle/schema.ts`, the bootstrap DDL, and an `ensureColumn` call in `connection.ts`.

### The SQLite file

The database file and its `-wal` / `-shm` sidecars are gitignored, along with the whole `data/`
directory and any `*.db` / `*.sqlite` file.

> Deleting `data/finlens.db` clears the provider cache, watchlist, portfolio, and alerts. It is
> recreated empty on the next start.

---

## Code structure

| File | Role |
| --- | --- |
| [`drizzle/schema.ts`](../drizzle/schema.ts) | **Dialect-neutral row types**, declared by hand. This is what `shared/types.ts` re-exports and what every caller uses, so nothing in the app depends on which driver is active. |
| [`drizzle/schema.sqlite.ts`](../drizzle/schema.sqlite.ts) | SQLite table definitions + bootstrap DDL |
| [`drizzle/schema.pg.ts`](../drizzle/schema.pg.ts) | PostgreSQL table definitions + bootstrap DDL |
| [`drizzle/schema.mysql.ts`](../drizzle/schema.mysql.ts) | MySQL table definitions + bootstrap DDL |
| [`server/db/connection.ts`](../server/db/connection.ts) | dialect detection, connection, bootstrap, teardown |
| [`server/db/index.ts`](../server/db/index.ts) | every query in the application, behind a dialect-neutral API |
| [`server/db/db.test.ts`](../server/db/db.test.ts) | 19 tests against a real on-disk SQLite database |

`shared/types.ts` does `export type * from "../drizzle/schema"`, which is how the client gets these
row types without ever importing Drizzle.

`drizzle/relations.ts` is an empty stub (`import {} from "./schema";`) and can be ignored.

---

## The five tables

Column names are identical across the three dialects, and the inferred row types are deliberately
identical too.

| Concept | MySQL | PostgreSQL | SQLite | TypeScript |
| --- | --- | --- | --- | --- |
| auto id | `int AUTO_INCREMENT` | `serial` | `INTEGER … AUTOINCREMENT` | `number` |
| money / quantity | `decimal` | `numeric` | `text` | `string` — exact decimals |
| timestamp | `timestamp` | `timestamptz` | `integer` (unix seconds) | `Date` |
| JSON | `json` | `jsonb` | `text` in json mode | `unknown` |
| enum | `mysqlEnum` | `varchar` with an enum set | `text` with an enum set | a union type |

Money and quantities are carried as **strings end to end**, never `number`. MySQL `decimal`,
PostgreSQL `numeric`, and SQLite `text` all surface as strings, which keeps an exact decimal value
intact instead of rounding it through a float. `db.test.ts` asserts the round trip: a position written
with `quantity: "12.50000000"` and `costBasis: "187.250000"` reads back with those exact strings, and
its `openedAt` comes back as a `Date` with the same instant.

### `users`

| Column | MySQL / PostgreSQL / SQLite | Notes |
| --- | --- | --- |
| `id` | `int` auto-increment / `serial` / `INTEGER … AUTOINCREMENT` | primary key |
| `openId` | `varchar(64)` / `varchar(64)` / `TEXT` | NOT NULL, unique |
| `name` | `text` in all three | nullable |
| `email` | `varchar(320)` / `varchar(320)` / `TEXT` | nullable, **not** unique |
| `passwordHash` | `text` in all three | nullable, scrypt |
| `loginMethod` | `varchar(64)` / `varchar(64)` / `TEXT` | nullable |
| `role` | `mysqlEnum` / `varchar(16)` / `TEXT`, enum `user`\|`admin` | NOT NULL, default `user` |
| `createdAt`, `updatedAt`, `lastSignedIn` | `timestamp` / `timestamptz` / `integer` | NOT NULL, default now |

Local accounts. `openId` is the stable internal identifier and the only unique column; local accounts
use the form `local:<uuid>`. `passwordHash` is a scrypt hash and is stripped before a user object
ever reaches the client. `role` is `user` or `admin`, defaulting to `user`; the first account created
in an empty database becomes the admin.

`email` has **no unique constraint in any dialect**, even though registration treats it as the login
identity. Uniqueness is enforced only by an application-level check in `server/auth.ts`, so any path
that bypasses `registerAccount` could create a duplicate.

### `provider_cache`

| Column | MySQL / PostgreSQL / SQLite | Notes |
| --- | --- | --- |
| `id` | `int` auto-increment / `serial` / `INTEGER … AUTOINCREMENT` | primary key |
| `cacheKey` | `varchar(255)` / `varchar(255)` / `TEXT` | NOT NULL, unique |
| `provider` | `varchar(64)` / `varchar(64)` / `TEXT` | NOT NULL |
| `payload` | `json` / `jsonb` / `text` in json mode | NOT NULL, typed `unknown` |
| `expiresAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, indexed |
| `createdAt`, `updatedAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, default now |

The single cache for every provider response in the app, belonging to no user. `cacheKey` is unique,
`provider` is a short source label, `payload` is the normalised response, and `expiresAt` is indexed.

Reads go through `getCachedValue`, which puts the expiry into the `WHERE` clause
(`expiresAt > now()`), so an expired row is simply invisible rather than requiring a separate check.
Writes go through `setCachedValue`, which upserts on the `cacheKey` unique index with
`expiresAt = now + ttlMs` and explicitly bumps `updatedAt`.

Everything above that is [`server/cache.ts`](../server/cache.ts), whose `cached(key, provider, ttlMs, request)`
wrapper is the only thing that calls those two functions in normal operation. Keys are versioned and
namespaced by domain, and TTLs span 30 seconds to 24 hours:

| Example key | Provider label | TTL |
| --- | --- | --- |
| `flow:orderbook:v2:<pair>` | `indodax` | 30 s |
| `yahoo:quote:v3:<symbol>` | `yahoo-finance` | 60 s |
| `market:candles:v2:<symbol>:<range>:<interval>` | `market-data` | 5 min |
| `news:v11:<category>:<markets>:<assets>` | `news-providers` | 15 min |
| `fundamentals:v10:<symbol>` | `sec-edgar` | 12 h |
| `worldbank:macro:v1` | `world-bank` | 24 h |

The `provider` vocabulary is not a database enum and is not declared in one place — the values are
string literals passed as the second argument to `cached()` across `marketData.ts`,
`analysisService.ts`, `marketProfile.ts`, and `screener.ts`. A working local database currently holds
twelve distinct labels: `yahoo-finance`, `market-data`, `sec-edgar`, `alpha-vantage`,
`news-providers`, `finlens-analytics`, `indodax`, `fred`, `blockchain-info`, `alternative-me`,
`world-bank`, `fx-providers`.

Expired rows are never read but still occupy the table, and on SQLite that means the file only ever
grows. `pruneExpiredCache()` (a `DELETE WHERE expiresAt < now`) is called from exactly one place: the
cron-guarded `POST /api/scheduled/refresh-market-cache`. That endpoint returns 403 unless
`CRON_SECRET` is set and matched, **so on a default local install nothing ever prunes the cache.**

### `watchlist_items`

| Column | MySQL / PostgreSQL / SQLite | Notes |
| --- | --- | --- |
| `id` | `int` auto-increment / `serial` / `INTEGER … AUTOINCREMENT` | primary key |
| `userId` | `int` / `integer` / `INTEGER` | NOT NULL, indexed, no FK |
| `symbol` | `varchar(32)` / `varchar(32)` / `TEXT` | NOT NULL |
| `assetClass` | `varchar(32)` / `varchar(32)` / `TEXT` | NOT NULL, default `equity` |
| `label` | `varchar(120)` / `varchar(120)` / `TEXT` | nullable |
| `createdAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, default now |

`userId` is indexed, and `(userId, symbol)` carries a unique index. `addWatchlistItem` upserts
against that composite index, so re-adding a symbol updates its `assetClass` and `label` instead of
failing. `assetClass` defaults to `equity`. There is no `updatedAt`.

### `portfolio_positions`

| Column | MySQL / PostgreSQL / SQLite | Notes |
| --- | --- | --- |
| `id` | `int` auto-increment / `serial` / `INTEGER … AUTOINCREMENT` | primary key |
| `userId` | `int` / `integer` / `INTEGER` | NOT NULL, indexed, no FK |
| `symbol` | `varchar(32)` / `varchar(32)` / `TEXT` | NOT NULL |
| `assetClass` | `varchar(32)` / `varchar(32)` / `TEXT` | NOT NULL, default `equity` |
| `quantity` | `decimal(20,8)` / `numeric(20,8)` / `TEXT` | NOT NULL, `string` in TypeScript |
| `costBasis` | `decimal(18,6)` / `numeric(18,6)` / `TEXT` | NOT NULL, `string` in TypeScript |
| `currency` | `varchar(8)` / `varchar(8)` / `TEXT` | NOT NULL, default `USD` |
| `openedAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, **no default** — the caller supplies it |
| `createdAt`, `updatedAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, default now |

### `price_alerts`

| Column | MySQL / PostgreSQL / SQLite | Notes |
| --- | --- | --- |
| `id` | `int` auto-increment / `serial` / `INTEGER … AUTOINCREMENT` | primary key |
| `userId` | `int` / `integer` / `INTEGER` | NOT NULL, indexed, no FK |
| `symbol` | `varchar(32)` / `varchar(32)` / `TEXT` | NOT NULL |
| `direction` | `mysqlEnum` / `varchar(8)` / `TEXT`, enum `above`\|`below` | NOT NULL |
| `threshold` | `decimal(18,6)` / `numeric(18,6)` / `TEXT` | NOT NULL, `string` in TypeScript |
| `isActive` | `int` / `integer` / `INTEGER` | NOT NULL, default `1` — an integer, not a boolean |
| `schedule_cron_task_uid` | `varchar(65)` / `varchar(65)` / `TEXT` | nullable, indexed, unused |
| `lastTriggeredAt` | `timestamp` / `timestamptz` / `integer` | nullable |
| `createdAt`, `updatedAt` | `timestamp` / `timestamptz` / `integer` | NOT NULL, default now |

`listActiveAlerts()` filters on `isActive = 1` and is the only cross-user query in the whole module —
it exists for the scheduled evaluator, which compares a fresh quote against each threshold and stamps
`lastTriggeredAt` through `markAlertTriggered`.

Nothing ever writes `isActive`, so there is currently no code path that deactivates an alert.

`schedule_cron_task_uid` is dead: declared and indexed in all three dialects and present in the
neutral `PriceAlert` type, but read and written by nothing outside `drizzle/`. It is also the only
column whose SQL name is snake_case — every other column keeps its camelCase JavaScript name
verbatim, which is why the PostgreSQL bootstrap DDL has to double-quote nearly every identifier.

### Indexes and relationships

Beyond the primary keys, there are the unique indexes on `users.openId` and `provider_cache.cacheKey`
plus six named indexes: `provider_cache_expiry_idx`, `watchlist_user_idx`,
`watchlist_user_symbol_uq` (unique), `positions_user_idx`, `alerts_user_idx`, and
`alerts_schedule_idx`.

**There are no foreign keys anywhere.** Every `userId` is a plain indexed integer, not a reference.
SQLite sets `PRAGMA foreign_keys = ON`, which sounds like referential integrity but enforces nothing
when no constraint is declared, so deleting a user leaves orphaned watchlist, portfolio, and alert
rows behind.

---

## The query layer

`server/db/index.ts` is the only module in the repository that issues a query. (Drizzle itself is
imported in exactly four other files: `server/db/connection.ts`, which constructs the driver, and the
three dialect schema modules.) It narrows the three dialect-specific builder unions **once**, through
a hand-written `QuerySurface` interface naming only `select`, `insert`, `update`, and `delete`.
That looseness is deliberate and documented: a union of
the three Drizzle database types has no callable signature, so TypeScript cannot pick an overload for
a value that might be any of them, and the alternative was writing every query three times. Type
safety is restored at the exported function signatures — each returns a precise type from
`drizzle/schema.ts` — and the SQL itself is verified by `db.test.ts` against a real database rather
than by the compiler.

Only one operation genuinely differs in syntax between dialects, and it is centralised in a single
private `upsert()` helper:

- MySQL — `INSERT … ON DUPLICATE KEY UPDATE`
- PostgreSQL and SQLite — `INSERT … ON CONFLICT (target) DO UPDATE`, which additionally needs the
  conflict target

Everything else is identical across the three.

A few behaviours worth knowing before you write a query:

- **`upsertUser` never blanks a field it was not given.** It builds its value and set maps field by
  field, including `name`, `email`, `loginMethod`, `passwordHash`, `lastSignedIn`, and `role` only
  when they were explicitly supplied. If that would leave an empty `SET` clause it writes
  `lastSignedIn` so the statement stays valid.
- **`countUsers` selects every id and takes the array length** rather than issuing a `COUNT(*)`.
- **Every workspace mutation is scoped by `userId` in the `WHERE` clause**, not just by row id.
- **`updatedAt` only auto-updates on MySQL** (`.onUpdateNow()`). On SQLite and PostgreSQL it is a
  plain default-now column and no application code touches it, except `setCachedValue`, which passes
  it explicitly. On the default SQLite install, `users.updatedAt`, `portfolio_positions.updatedAt`,
  and `price_alerts.updatedAt` stay frozen at row-creation time.

`getDb`, `removePosition`, and `removePriceAlert` are exported and tested but currently reachable
from no tRPC procedure — `server/routers.ts` exposes `watchlist.list/add/remove`,
`portfolio.list/overview/add`, and `alerts.list/add`, with no removal for positions or alerts.

### Shutdown

`closeConnection()` clears the memoised promise and calls the driver-specific teardown registered at
connect time (`sqlite.close()`, `pool.end()`). It exists mainly because Windows will not delete a
file that still has an open handle, so the test suite must release the database before removing its
temporary directory. The two probe scripts in `scripts/` also call it in a `finally`. The server
process itself registers no `SIGINT`/`SIGTERM` handler, so nothing calls it in production.
`resetConnectionForTests()` drops the memoised connection without closing it.

---

## Tests

`server/db/db.test.ts` runs 19 tests against a real on-disk SQLite database created in an
`fs.mkdtemp` directory. It sets `DATABASE_URL` **before** dynamically importing the module under
test, because the connection is resolved once from the environment on first use.

| Group | Covers |
| --- | --- |
| connection (3) | dialect detection, rejection of an unclassifiable string, file and directory creation |
| users (3) | upsert updates rather than duplicating, timestamps materialise as `Date`, unknown `openId` |
| provider cache (4) | JSON round trip, overwrite on the unique key, expired entry treated as absent, pruning |
| watchlist (3) | upsert on `(userId, symbol)`, removal, owner scoping |
| portfolio (2) | exact decimal string preservation, removal |
| price alerts (4) | direction and threshold storage, cross-user active listing, trigger stamping, removal |

```bash
npx --yes pnpm@10.4.1 test
```

The full suite baseline is 129 tests across 13 files, all passing.

---

## Versioned migrations (optional)

Day-to-day development does not need this — the app creates and migrates its own schema on startup
via the bootstrap DDL. drizzle-kit is here for teams that prefer versioned migration files against a
managed PostgreSQL or MySQL instance:

```bash
npx --yes pnpm@10.4.1 db:push
```

That runs `drizzle-kit generate && drizzle-kit migrate`. `drizzle.config.ts` reads `DATABASE_URL`,
picks the matching schema file, and writes to `./drizzle/migrations/<dialect>/`.

Two things to be aware of. First, **`drizzle.config.ts` implements dialect detection independently of
`connection.ts`, and the two disagree**: the config emits drizzle-kit's `"postgresql"` rather than
`"postgres"`, has no bare-path or `:memory:` branch (anything that is not `postgres://` or `mysql://`
silently falls through to SQLite instead of throwing), and strips only the `sqlite:` prefix from the
credential URL where `connection.ts` strips both `sqlite:` and `file:`. Second, `drizzle/migrations/`
currently contains nothing but a `.gitkeep` — no migration has been generated under the current
per-dialect configuration.

### Legacy artifacts in `drizzle/`

`drizzle/0001_swift_mach_iv.sql` and `drizzle/meta/` are leftovers from an earlier MySQL-only setup
that wrote migrations to `./drizzle` rather than `./drizzle/migrations/<dialect>`. The journal's
dialect is `mysql`, it lists two entries but only the `0001` file survives, and that SQL creates four
tables — `portfolio_positions`, `price_alerts`, `provider_cache`, `watchlist_items` — with no `users`
table and no `passwordHash` column. It is not the live migration history and should not be read as
one.
