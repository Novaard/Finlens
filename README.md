# FinLens

A global market-intelligence terminal built entirely on free data sources. Indonesian-first,
bilingual ID/EN.

FinLens answers three questions on one screen: what moved, why it moved, and where that number
came from. It covers equities across 37 markets, FX, commodities, crypto, macro series, company
fundamentals, and a linked news feed — without a paid data vendor anywhere in the stack, and
without a single invented figure.

```bash
npx --yes pnpm@10.4.1 install && npx --yes pnpm@10.4.1 dev
```

That is the whole setup. There is no required configuration: FinLens runs with an empty `.env`,
because Yahoo Finance, SEC EDGAR, the World Bank, Frankfurter, open.er-api, Blockchain.com,
Indodax, CoinGecko, Alternative.me, and 84 syndicated news feeds are all keyless, and SQLite
creates its own database file on first run.

---

## What it does

| Surface | What it answers |
|---|---|
| **Overview** | What is happening in my markets right now |
| **Global Markets** | Is this move global, or specific to one region |
| **Daily Brief** | A written summary of today, with every number sourced |
| **Instruments** | Price, chart, technicals, fundamentals, and news for one symbol |
| **Screener** | Which of 247 instruments match my criteria |
| **Quant Analysis** | Risk statistics, 38 indicators, volume profile, fundamental scores |
| **Company Research** | Statements, the 47-metric fundamental matrix, corporate actions |
| **Peer Compare** | The same metrics across several companies |
| **FX Lab** | Conversion, cross rates, and currency correlation |
| **Intelligence** | News, newest first, linked to the instruments it mentions |
| **Capital Flows** | Sentiment, order book, cross-venue gaps, on-chain, narrative rotation |
| **Earnings / Calendar** | What has been reported, and what is scheduled |
| **Workspace** | Watchlist, positions, and price alerts |

### It adapts to who is reading it

On first run FinLens asks which country you are in and which other markets you follow. That
answer drives the benchmark index, the display currency, the exchange-session clock, which news
feeds are read, and how stories are ranked. A reader in Jakarta gets the IHSG and the rupiah
first; a reader in Frankfurt gets the DAX and the euro.

Every monetary figure can be shown in any of 33 currencies. Ratios, percentages, share counts,
and **index levels** are never converted — the S&P 500 at 7,711 is a level, not an amount of
money.

---

## The rules it holds itself to

These are not aspirations; they are enforced in the code and in the tests.

**1. No synthetic market data.** Every figure comes from a provider response or from a
deterministic computation over one, and carries a visible as-of time. When a provider fails,
the surface says so. A missing value never becomes `0`, a dash, or a plausible substitute —
a correlation that cannot be computed reports *unavailable*, because `0.00` would be a claim
that two assets are genuinely uncorrelated.

**2. Free sources only.** Free API tiers are fine; paid plans and paid vendors are out of
scope. Where no free source exists — an IDX broker summary, an equity order book, social
sentiment — FinLens says so rather than approximating it.

**3. Provenance is visible.** The fundamental matrix marks each of its 47 metrics as
*reported* by the provider, *computed* by FinLens from reported statement lines (with the
formula and its inputs one hover away), or *unavailable* with the missing input named.

**4. No investment advice.** Signals and regime labels are transparent heuristics over
indicators you can see, and are labelled as such.

---

## Requirements

- **Node `^20.19.0 || >=22.12.0`** — the range Vite requires. Note the gap: Node 21 and
  22.0–22.11 do not qualify. Developed and verified on Node 24.
- **pnpm 10.4.1**, invoked through `npx` — it does not need to be installed globally.

## Running it

```bash
npx --yes pnpm@10.4.1 install
```

```bash
npx --yes pnpm@10.4.1 dev
```

The app serves on <http://localhost:3000>; if that port is busy the server picks the next free
one and prints where it landed. The client is served by Vite middleware in development and as
static files in production, from the same Express process — there is no separate front-end
server.

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with HMR |
| `pnpm build` | Client bundle plus a bundled server into `dist/` |
| `pnpm start` | Run the production build |
| `pnpm check` | `tsc --noEmit` |
| `pnpm test` | Full test suite |
| `pnpm format` | Prettier |
| `pnpm db:push` | Generate and apply Drizzle migrations |

`dev` and `start` go through `scripts/dev.mjs` and `scripts/start.mjs`, which set `NODE_ENV` in
Node rather than in shell syntax. The POSIX form (`NODE_ENV=development tsx …`) is a parse
error under `cmd.exe`, so these wrappers are what make the project runnable on Windows.

**Known-good baseline:** `tsc` clean, **131 tests passing** across 14 files, `build` succeeds.
Anything else is a regression.

## Configuration

Copy `.env.example` to `.env`. Nothing in it is required — every variable only adds depth.

| Variable | Adds |
|---|---|
| `DATABASE_URL` | PostgreSQL or MySQL instead of the default SQLite file |
| `JWT_SECRET` | Stable sessions across restarts. Mandatory in production, minimum 32 bytes |
| `FRED_API_KEY` | US macro series: CPI, unemployment, Fed funds, yields |
| `ALPHA_VANTAGE_API_KEY` | Non-US fundamentals fallback (free tier: 25 requests/day) |
| `COINGECKO_API_KEY` | A higher rate limit for narrative rotation |
| `CRON_SECRET` | Enables the scheduled cache-refresh endpoint |

`.env.example` documents each one with a link to its free signup page. `DATABASE_URL` selects
the driver from its scheme: a `file:` path or `.db` file means SQLite (created automatically),
`postgres://` means PostgreSQL, `mysql://` means MySQL.

---

## How it is put together

```
client/src/          React 19 · Vite · Tailwind v4
  pages/             14 routes plus the 404 fallback
  components/        ui-kit primitives, shared panels, shadcn under ui/
  contexts/          theme · language · market profile · currency
  lib/               trpc client, formatting, glossary
server/
  routers.ts         the tRPC surface: 15 routers, 48 procedures
  marketData.ts      provider aggregation and caching
  analysisService.ts ties the pure analytics to live data
  providers/         one module per upstream source
  analytics/         pure computation, no I/O, fully unit-tested
  markets.ts         the 37-market catalogue
  instrumentUniverse.ts   247 instruments
  _core/             vendored runtime glue — not feature code
shared/              types and constants used by both sides
drizzle/             database schema and migrations
docs/                the documentation set
```

The split that matters: **`server/analytics/` performs no I/O.** Indicators, statistics,
scorecards, and the derived-metric matrix are pure functions over arrays, which is why they can
be tested exhaustively without a network. `server/providers/` does the fetching, and
`analysisService.ts` is the only place the two meet.

`server/_core/` is vendored scaffolding — the Express bootstrap, tRPC setup, request context,
cookie options, environment parsing, and the Vite dev middleware. FinLens logic never goes
there.

## Documentation

| Document | Covers |
|---|---|
| [Getting started](docs/getting-started.md) | Your first hour in the codebase |
| [Architecture](docs/architecture.md) | How the pieces fit and why |
| [API reference](docs/api.md) | Every tRPC router and procedure |
| [Providers](docs/providers.md) | Every upstream source, its limits, and its failure mode |
| [Analytics](docs/analytics.md) | What FinLens computes, and the rules it computes under |
| [Frontend](docs/frontend.md) | Routes, contexts, theming, currency, and i18n |
| [Code map](docs/code-map.md) | Structural diagrams |
| [Database](docs/database.md) | Schema and the three supported dialects |
| [Design system](docs/design-system.md) | Tokens, themes, and the shared ui-kit |
| [Free data sources](docs/free-data-sources.md) | The source policy and what is deliberately absent |

`CLAUDE.md` holds the working agreements for anyone — human or agent — editing this repository.

## Testing

```bash
npx --yes pnpm@10.4.1 test
```

The suite runs single-fork. Vitest's default worker pool allocates per-worker heaps that
exhaust memory on a machine with a full system drive, which surfaces as an unrelated-looking
`Worker exited unexpectedly`. The flag is baked into the `test` script.

Tests cover the pure analytics thoroughly, plus the parts of the plumbing where a silent
regression would be expensive: RSS parsing, instrument identity and news linking, metric-unit
normalisation, authentication, and accessibility invariants. Four credential tests reach real
provider endpoints and skip when no key is configured.

## Licence

MIT.
