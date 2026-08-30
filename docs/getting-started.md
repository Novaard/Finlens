# Getting started

This is the first hour in the FinLens repository: what you need installed, how to get the app
running, what works before you have configured anything, how to run the checks and what a clean
run looks like, where to read first, and the handful of failures that are confusing the first
time you hit them. It assumes you have just cloned the repository and have never seen it before.

---

## Prerequisites

**Node.** `package.json` declares no `engines` field, so nothing in the repository enforces a
version. The binding constraint comes from Vite, declared as `^7.1.7` and resolved to 7.1.9 in
`pnpm-lock.yaml`, which declares `"node": "^20.19.0 || >=22.12.0"`. The repository is developed and
verified on Node 24.

**pnpm.** The project pins `pnpm@10.4.1` through the `packageManager` field. It does not need to
be installed globally — invoke it through `npx`, which is how every command in the documentation
is written:

```bash
npx --yes pnpm@10.4.1 <command>
```

**Nothing else.** There is no database server to install, no Docker, no separate front-end dev
server. SQLite creates its own file on first run, and the client is served by the same Express
process that serves the API.

---

## Install and run

```bash
npx --yes pnpm@10.4.1 install
```

```bash
npx --yes pnpm@10.4.1 dev
```

The dev server prints `Server running on http://localhost:3000/`. If port 3000 is already taken
it moves up and tells you where it landed — see [Common problems](#common-problems) below.

`install` runs three dependency install scripts and no others. pnpm 10 does not execute
dependency lifecycle scripts unless they are named, and `package.json` names exactly
`@tailwindcss/oxide`, `esbuild`, and `better-sqlite3` under `pnpm.onlyBuiltDependencies`. Those
three need to place a native binary; nothing else does. Install also applies one patch,
`patches/wouter@3.7.1.patch`.

The seven scripts in `package.json` are the whole command surface:

| Script | Runs | Purpose |
|---|---|---|
| `dev` | `node scripts/dev.mjs` | tsx watching `server/_core/index.ts`, Vite middleware for the client |
| `build` | `vite build` then `esbuild` on `server/_core/index.ts` | Client into `dist/public`, bundled server into `dist/index.js` |
| `start` | `node scripts/start.mjs` | Runs `dist/index.js` |
| `check` | `tsc --noEmit` | Typecheck |
| `test` | `vitest run --pool=forks --poolOptions.forks.singleFork` | Full suite |
| `format` | `prettier --write .` | Formatting |
| `db:push` | `drizzle-kit generate && drizzle-kit migrate` | Optional; see below |

`db:push` is optional and you will probably never run it. The app creates and patches its own
schema on connect — the bootstrap DDL in `drizzle/schema.<dialect>.ts` is a sequence of
`CREATE TABLE IF NOT EXISTS` statements that runs on every start, for all three dialects.
drizzle-kit is there for teams who want versioned migration files against a managed PostgreSQL
or MySQL instance.

---

## You do not need a `.env`

FinLens starts and runs with no `.env` file at all. `server/_core/env.ts` falls back to the empty
string for every secret and connection string it reads, and the database layer defaults to a SQLite
file it creates itself. This is a deliberate property of the project, not an accident: the
free-data mandate means the primary source for almost every surface is keyless.

**What works with no configuration.** Prices, charts and quotes (Yahoo Finance), US company
fundamentals (SEC EDGAR), global fundamentals (Yahoo), long-run macro series (World Bank), FX
reference rates (Frankfurter and open.er-api), on-chain data (Blockchain.com), an order book and
cross-venue comparison (Indodax), crypto narrative rotation (CoinGecko, keyless with a lower rate
limit), the fear-and-greed reading (Alternative.me), and the syndicated news feeds. Storage is a
SQLite file at `./data/finlens.db`, created along with its directory on first run, so the provider
cache and the personal workspace work too.

**What keys add.** Copy `.env.example` to `.env` and fill in only what you want; the example file
documents every variable, and each provider key carries a link to its free signup page.

| Variable | Read by | What it changes |
|---|---|---|
| `DATABASE_URL` | `server/db/connection.ts` | Selects the driver from the URL scheme. Unset means SQLite at `./data/finlens.db` |
| `JWT_SECRET` | `server/auth.ts` | Signs the session cookie. Minimum 32 bytes |
| `OWNER_OPEN_ID` | `server/db/index.ts` | An upserted account matching it is forced to `role = "admin"` |
| `ALPHA_VANTAGE_API_KEY` | `server/marketData.ts` | Non-US fundamentals fallback. Free tier is 25 requests/day |
| `FRED_API_KEY` | `server/marketData.ts` | Monthly US macro series: CPI, unemployment, Fed funds, yields |
| `COINGECKO_API_KEY` | `server/providers/narrative.ts` | Raises CoinGecko's rate limit; the panel works without it |
| `EXCHANGERATE_API_KEY` | `server/providers/fx.ts` | An FX fallback leg |
| `NEWS_API_KEY` | `server/marketData.ts` | An extra news leg merged with the keyless feeds |
| `CRON_SECRET` | `server/scheduledRefresh.ts` | Enables `POST /api/scheduled/refresh-market-cache`; unset means the endpoint stays disabled |
| `PORT` | `server/_core/index.ts` | Preferred port. Default `3000` |
| `NODE_ENV` | `server/_core/index.ts`, `server/_core/vite.ts` | `development` selects the Vite middleware; anything else serves static files |
| `FINLENS_DEBUG_CACHE` | `server/cache.ts` | `1` traces every cache hit, in-flight join, and upstream latency |

`JWT_SECRET` is the only variable whose absence has teeth, and only in production. Without it in
development the server warns once and generates an ephemeral key, so sessions end when the process
restarts — annoying, not blocking. In production `server/auth.ts` throws
`JWT_SECRET must be set in production; it signs every session cookie.` A secret shorter than 32
bytes behaves the same way: a warning in development, a throw in production. Note that the key is
computed lazily and cached on first use, so a misconfigured production deploy boots cleanly and
fails on the first request that touches a session.

Two variables above are worth knowing about because they are easy to trip over.
`FINLENS_DEBUG_CACHE` is real but is not documented in `.env.example`. And `ENV.databaseUrl` is
declared in `server/_core/env.ts` but nothing reads it — `server/db/connection.ts` reads
`process.env.DATABASE_URL` directly, with its own default of `file:./data/finlens.db`, so do not
go looking for the selection logic in `env.ts`.

---

## The Node script wrappers

`pnpm dev` and `pnpm start` do not run the server directly. They run `scripts/dev.mjs` and
`scripts/start.mjs`, two small Node files whose only job is to set `NODE_ENV` in-process and spawn
the real command.

The reason is Windows. `NODE_ENV=development tsx watch …` is POSIX shell syntax; npm on Windows
runs scripts through `cmd.exe`, which reads `NODE_ENV=development` as a command *name* and exits
before tsx ever starts. Setting the variable in Node and spawning the child ourselves behaves
identically on every platform and needs no extra dependency, so `pnpm dev` works from PowerShell,
`cmd`, bash, or an editor run configuration.

The wrappers do three other things worth knowing:

- They use `??=`, so an explicitly set `NODE_ENV` still wins. `NODE_ENV=test node scripts/dev.mjs`
  does what it says.
- They spawn the child with `cwd` pinned to the repository root. That is what makes `dotenv`'s
  `.env` lookup and SQLite's relative `file:./data/finlens.db` path resolve to the same place no
  matter which directory you invoked the command from.
- They forward `SIGINT` and `SIGTERM` to the child and exit with its code, so Ctrl+C stops the tsx
  watcher instead of orphaning it.

`dev.mjs` invokes tsx by its resolved path inside `node_modules` using the current Node binary,
rather than through a shell. `start.mjs` runs `dist/index.js`, which is the esbuild output of the
same entry point. Note that the production build uses `--packages=external`: `dist/index.js` alone
is not deployable, it needs `node_modules` installed alongside it, including the native
`better-sqlite3` binding.

---

## Checks and the known-good baseline

```bash
npx --yes pnpm@10.4.1 check
```

```bash
npx --yes pnpm@10.4.1 test
```

**The baseline is: `tsc` clean, 129 tests passing across 13 test files, `build` succeeds.**
Anything else is a regression. All 13 test files live under `server/`; `vitest.config.ts` sets
`include: ["server/**/*.test.ts", "server/**/*.spec.ts"]`, so there are no client-side unit tests.
Client invariants that are worth protecting — the focus-visible outline, animations sitting inside
a `prefers-reduced-motion` guard, the absence of a re-introduced audience mode — are asserted in
`server/accessibility.test.ts` by reading client source files as text.

Four of those 129 tests reach real provider endpoints and **fail, rather than skip, when the key
is absent**: three in `server/providerCredentials.test.ts` (`ALPHA_VANTAGE_API_KEY`,
`EXCHANGERATE_API_KEY`, `NEWS_API_KEY`) and one in `server/fredCredentials.test.ts`
(`FRED_API_KEY`). Each begins with an `expect(value).toBeTruthy()` on the environment variable. So
on a fresh clone with no keys configured the honest expectation is **125 passed, 4 failed**, and
those four failures all read `<NAME> must be configured: expected undefined to be truthy` — or
`expected '' to be truthy` if you copied `.env.example` and left the key blank. That is the only
acceptable deviation from the baseline. `vitest.setup.ts` loads `dotenv/config` before each test
file so these tests see the same `.env` the running app does.

Always run the tests through the `test` script rather than a bare `npx vitest run` — the pool flags
in the script are load-bearing, for reasons covered below.

---

## Where to look first

The repository is laid out so that the boundary between "code that fetches" and "code that
computes" is a directory boundary. `server/analytics/` performs no I/O at all — it is pure
functions over arrays, which is why it can be tested exhaustively without a network.
`server/providers/` does the fetching. `server/analysisService.ts` is the main place the two meet;
the only other crossing is `server/marketData.ts`, which imports `buildFundamentalMatrix` from
`server/analytics/derivedMetrics.ts`.

A reading order that gets you oriented quickly:

| Read | Lines | Why |
|---|---|---|
| `server/_core/index.ts` | 126 | The entire boot sequence, top to bottom: Express, body parsers, the cron route, the rate limiter, the tRPC mount, the dev/production branch, port selection |
| `server/routers.ts` | 370 | The whole API surface in one file — 16 top-level routers mounted into one `appRouter`, every input schema |
| `server/cache.ts` | 59 | The contract every outbound provider call goes through: TTL, in-flight deduplication, and a write failure that never fails the read |
| `client/src/main.tsx` | 80 | The tRPC client, the react-query defaults, and why they are what they are |
| `client/src/App.tsx` | 95 | The provider stack and the 14 routes plus the fallback |
| `client/src/components/ui-kit.tsx` | 265 | `Panel`, `PageHeader`, `StateBlock` and friends — the loading/error/empty states every panel is required to have |
| `server/analytics/indicators.ts` | 321 | A representative pure-computation module; its tests are in `analytics.test.ts` in the same directory |

The top-level directories:

```
client/src/          React 19 · Vite · Tailwind v4
  pages/             15 files: 14 routes plus NotFound
  components/        ui-kit primitives, shared panels, shadcn under ui/
  contexts/          Theme · Language · MarketProfile · Currency
  hooks/             useAuth · useMoney · useMobile · useComposition · usePersistFn
  lib/               trpc client, formatters, the 44-term glossary
server/
  routers.ts         the tRPC surface
  marketData.ts      provider aggregation and caching
  analysisService.ts ties the pure analytics to live data
  providers/         one module per upstream source
  analytics/         pure computation, no I/O
  db/                connection.ts (driver selection) and index.ts (every query)
  _core/             runtime glue — not feature code
shared/              types and constants used by both sides
drizzle/             per-dialect schema plus a dialect-neutral row-type module
```

Two boundaries to respect from your first commit:

**`server/_core/` is runtime glue, not feature code.** It holds seven runtime files — the Express
bootstrap, the tRPC instance, request context, cookie options, environment parsing, the Vite dev
middleware, and one small `system.health` router — plus `types/cookie.d.ts`, a hand-written ambient
declaration for the `cookie` package. FinLens logic belongs in `server/*.ts`,
`server/providers/`, `server/db/`, `client/src/*`, `shared/`, and `drizzle/`.

**No synthetic market data.** Every figure on screen must come from a provider response or a
deterministic computation over one, and must carry a visible as-of time. When a provider fails,
the surface renders an explicit unavailable state — never a substituted or zeroed number. A
correlation that cannot be computed reports unavailable, because `0.00` would be a claim that two
assets are genuinely uncorrelated. `client/src/lib/format.ts` exports `EMPTY = "—"` and every
formatter returns it for `null`, `undefined`, or a non-finite number, precisely so that a missing
value can never render as a plausible one.

The full documentation set is indexed in the table at the bottom of the repository `README.md`.
`docs/code-map.md` has the structural diagrams; `docs/database.md` covers the schema and the three
dialects. `CLAUDE.md` holds the working agreements for anyone editing the repository.

---

## Common problems

### Port 3000 is already in use

Usually this resolves itself. The server does not bind a fixed port: it reads `PORT` (default
`3000`) as a *preferred* port, probes upward for the first free one, and logs
`Port 3000 is busy, using port 3001 instead` before listening. The probe is a real
`net.createServer()` listen-and-close on each candidate.

Two things follow from that. First, the scan covers exactly twenty ports — `startPort` through
`startPort + 19`. If all twenty are taken you get
`No available port found starting from 3000`, thrown out of `startServer()` and logged by its
`.catch(console.error)`. Second, because the port can silently drift upward, a reverse proxy or a
test harness that hardcodes `3000` can end up pointing at nothing while the server is running
happily on 3004.

There is one confusing variant. `PORT` is parsed with `parseInt(process.env.PORT || "3000")` and
is not validated. A non-numeric value yields `NaN`, the loop condition `port < startPort + 20`
becomes `NaN < NaN` which is `false`, so the scan never probes anything and you get
`No available port found starting from NaN`. If you see that message, the problem is the value of
`PORT`, not port availability.

### `Worker exited unexpectedly` when running tests

Run the tests through the `test` script, not a bare `npx vitest run`. The script pins
`--pool=forks --poolOptions.forks.singleFork` for a reason: Vitest's default worker pool allocates
a heap per worker, and on a machine whose system drive is full that allocation fails in a way that
surfaces as an unrelated-looking worker crash rather than a disk error. Single-fork avoids it. The
flags are already in `package.json`, so this only bites you if you invoke vitest directly.

If you are invoking vitest directly for a single file, carry the flags across:

```bash
npx vitest run --pool=forks --poolOptions.forks.singleFork server/technical.test.ts
```

### A panel keeps showing old data after you changed a parser

This is the provider cache, and it is the single most common way to waste an afternoon.

Every outbound provider call goes through `cached(key, provider, ttlMs, request)` in
`server/cache.ts`, which stores the response as JSON in the `provider_cache` table keyed on the
cache key string. `getCachedValue` bakes the expiry predicate into the query, so a row is returned
whenever the key matches and `expiresAt` is still in the future — the *shape* of the stored payload
is never checked. Change what a parser returns and the old shape keeps being served until the TTL
runs out, which for fundamentals is 12 hours and for the World Bank macro series is 24.

Cache keys therefore carry a version segment, and the fix is to bump it. `yahoo:quote:v3:<symbol>`,
`fundamentals:v10:<symbol>`, `market:candles:v2:<symbol>:<range>:<interval>`,
`flow:orderbook:v2:<pair>` — when you change the payload shape a key produces, increment its `vN`.
Old rows then no longer match any key and simply expire unread.

Two supporting facts. Nothing prunes the cache on a default local install:
`pruneExpiredCache()` is called only from the cron-guarded refresh endpoint, which returns 403
unless `CRON_SECRET` is set, so the SQLite file only grows. And if you want to see what the cache
is actually doing, set `FINLENS_DEBUG_CACHE=1` — it logs every hit, every in-flight join, and the
upstream latency on every miss. As a blunt instrument you can also delete `data/finlens.db`; it is
gitignored and the app recreates it, along with the whole schema, on the next start.

### `pnpm start` serves nothing

`serveStatic` logs
`Could not find the build directory: …/dist/public, make sure to build the client first` and then
carries on booting anyway — it does not throw. So the process starts, the API answers, and every
page request fails. Run `pnpm build` first.

### A wrong API path returns HTML instead of a 404

Both the development and the production handlers end with an unrestricted `app.use("*")` catch-all
that serves the SPA's `index.html`. It is registered after the API routes, so `/api/trpc/*` and the
cron route are unaffected — but any *other* path, including a typo'd `/api/…` path, returns
`index.html` with status 200. If a fetch you expected to be JSON comes back as HTML, check the path
before you check the procedure.

### `[Database] Connection failed; running without persistence`

A bad `DATABASE_URL` does not stop the app. `getConnection()` catches the failure, logs that
warning, and caches `null`, so FinLens keeps running with no storage: reads degrade to empty
results, personal-workspace writes throw `Database is unavailable`, and every provider request goes
straight upstream with no cache in front of it, which drains free-tier quotas fast. If the app
feels unusually slow and chatty toward providers, look for this line in the log.

Note that `detectDialect` throws for a connection string it cannot classify — anything that is not
`postgres://`, `mysql://`, `sqlite:`/`file:`, a path ending in `.db`/`.sqlite`/`.sqlite3`, or the
literal `:memory:`. That throw is what the warning above is usually reporting.

### Sessions disappear every time the server restarts

Expected in development with no `JWT_SECRET`. `server/auth.ts` warns
`[Auth] JWT_SECRET is not set. Generating an ephemeral development key — sessions end on restart.`
and mints a fresh random key. Set a real one if you are working on anything session-related:

```bash
openssl rand -base64 32
```
