# FinLens code map

This document is the structural view of the repository: where every kind of code lives, which
module depends on which, how a request travels from a React page to an upstream provider and back,
and which screen calls which procedure. It is meant to be read once when you arrive and returned to
when you need to know where a change belongs.

It is deliberately structural. For *what* the pieces do, read [`docs/architecture.md`](architecture.md)
(the decisions), [`docs/api.md`](api.md) (every procedure), [`docs/providers.md`](providers.md)
(every upstream source), [`docs/analytics.md`](analytics.md) (every computation), and
[`docs/frontend.md`](frontend.md) (the client in depth).

Verified against the source on 2026-08-30.

---

## 1. Directory map

```
finlens/
├── client/                       Vite root — the SPA
│   ├── index.html                includes the pre-paint theme script
│   ├── public/                   static assets (currently empty)
│   └── src/
│       ├── main.tsx              QueryClient defaults, tRPC client, render root
│       ├── App.tsx               provider stack + the 14 wouter routes
│       ├── index.css             Tailwind v4 @theme inline, five [data-theme] palettes
│       ├── const.ts              re-exports COOKIE_NAME / ONE_YEAR_MS from @shared/const
│       ├── contexts/             Theme · Language · MarketProfile · Currency
│       ├── hooks/                useAuth · useMoney · useMobile · useComposition · usePersistFn
│       ├── lib/                  trpc.ts · format.ts · glossary.ts · utils.ts
│       ├── components/           17 FinLens components + navigation.ts + ui-kit.tsx
│       │   └── ui/               53 shadcn/Radix primitives (generated, "new-york" style)
│       └── pages/                15 page components — 14 routes plus NotFound
├── server/
│   ├── _core/                    vendored runtime glue — never feature code
│   │   ├── index.ts              the single entry point: Express boot + listen
│   │   ├── trpc.ts               t.router / publicProcedure / protectedProcedure / adminProcedure
│   │   ├── context.ts            per-request { req, res, user }
│   │   ├── cookies.ts            session cookie flags
│   │   ├── env.ts                the declared ENV surface
│   │   ├── vite.ts               dev middleware and the production static handler
│   │   ├── systemRouter.ts       the one router that lives in _core (system.health)
│   │   └── types/cookie.d.ts     ambient declaration for the `cookie` package
│   ├── routers.ts                the whole tRPC surface: 16 sub-routers, 48 procedures
│   ├── marketData.ts             provider aggregation, normalisation, and caching  ◄ densest module
│   ├── analysisService.ts        binds the pure analytics to live provider data
│   ├── providers/                one module per upstream source, all behind http.ts
│   ├── analytics/                pure computation — no I/O, exhaustively unit-tested
│   ├── technical.ts              the core indicator set and the consolidated signal
│   ├── screener.ts               screener over the curated universe + Yahoo predefined screens
│   ├── marketProfile.ts          per-reader market snapshots
│   ├── markets.ts                the 37-market country catalogue (metadata only)
│   ├── instrumentUniverse.ts     the 246-instrument curated universe (metadata only)
│   ├── instrumentIdentity.ts     canonical `finlens:` instrument ids
│   ├── newsLinking.ts            links articles to instruments, markets, and topics
│   ├── cache.ts                  the cached() wrapper over provider_cache
│   ├── auth.ts                   local accounts: scrypt passwords + JWT sessions
│   ├── scheduledRefresh.ts       POST /api/scheduled/refresh-market-cache
│   ├── db/                       connection.ts (dialects) · index.ts (every query)
│   └── *.test.ts                 13 vitest files (here and under analytics/, db/, providers/)
├── shared/                       const.ts · types.ts · _core/errors.ts
├── drizzle/                      schema.ts (neutral row types) + schema.{sqlite,pg,mysql}.ts
├── scripts/                      dev.mjs · start.mjs · probe-fundamentals.ts · probe-news.ts
├── patches/                      wouter@3.7.1.patch
├── docs/                         this documentation set
└── .claude/skills/               194 installed skills
```

Path aliases are declared twice and must stay in agreement — `vite.config.ts` (`resolve.alias`) and
`tsconfig.json` (`compilerOptions.paths`), with `vitest.config.ts` repeating all three:

| Alias | Resolves to |
| --- | --- |
| `@/*` | `client/src/*` |
| `@shared/*` | `shared/*` |
| `@assets/*` | `attached_assets/*` — declared in `vite.config.ts` and `vitest.config.ts` only; the directory does not exist and nothing imports through it |

> **`server/_core/` is vendored runtime glue.** The Express bootstrap, tRPC setup, request context,
> cookie options, environment parsing, and the Vite dev middleware. FinLens domain logic never goes
> there — it belongs in `server/*.ts`, `server/providers/`, `server/analytics/`, `server/db/`,
> `client/src/`, `shared/`, and `drizzle/`.

### The split that matters on the server

`server/analytics/` performs **no I/O**. Its seven modules import nothing but the `Candle` type from
`server/technical.ts` and each other, which is why they can be tested exhaustively without a
network. `server/providers/` does all the fetching. `analysisService.ts` is the only place the two
meet, and `marketData.ts` is the only place providers, the cache, and the domain types meet.

| Module | Owns |
| --- | --- |
| `analytics/statistics.ts` | mean, standard deviation, Pearson, returns, quant snapshot |
| `analytics/indicators.ts` | the secondary indicator battery (ADX, CCI, MFI, VWAP, Keltner, …) |
| `analytics/advancedIndicators.ts` | trailing stops, pivots, retracements, trend-quality oscillators |
| `analytics/marketStructure.ts` | correlation matrix and sector rotation, measured on returns |
| `analytics/volumeProfile.ts` | volume profile, point of control, value area, liquidity sweeps |
| `analytics/fundamentalScores.ts` | Piotroski and Altman-Z, with each criterion exposed |
| `analytics/derivedMetrics.ts` | the fundamental metric matrix and its reported/derived origins |

---

## 2. Module dependency graph

```mermaid
graph LR
  subgraph CLIENT["client/src"]
    MAIN["main.tsx"]
    APP["App.tsx"]
    PAGES["pages/*"]
    COMP["components/*"]
    UI["components/ui/*"]
    CTX["contexts/*"]
    LIB["lib/trpc.ts"]
    FMT["lib/format.ts · glossary.ts"]
  end

  subgraph SHARED["shared"]
    SCONST["const.ts"]
    STYPES["types.ts"]
  end

  subgraph SERVER["server"]
    IDX["_core/index.ts"]
    TRPC["_core/trpc.ts"]
    ENV["_core/env.ts"]
    RT["routers.ts"]
    MD["marketData.ts"]
    AS["analysisService.ts"]
    SCR["screener.ts"]
    MP["marketProfile.ts"]
    TECH["technical.ts"]
    ANA["analytics/*"]
    PROV["providers/*"]
    HTTP["providers/http.ts"]
    MDH["marketData.ts private fetch helpers"]
    CACHE["cache.ts"]
    DB["db/index.ts"]
    AUTH["auth.ts"]
    SCH["scheduledRefresh.ts"]
    IDENT["instrumentIdentity.ts · newsLinking.ts"]
    UNIV["instrumentUniverse.ts · markets.ts"]
  end

  subgraph DRIZZLE["drizzle"]
    SCHEMA["schema.ts (neutral types)"]
    DIAL["schema.{sqlite,pg,mysql}.ts"]
  end

  subgraph EXT["External providers"]
    YH["Yahoo Finance"]
    SEC["SEC EDGAR"]
    WB["World Bank"]
    FXP["Frankfurter · open.er-api"]
    RSS["84 RSS/Atom feeds"]
    AV["Alpha Vantage"]
    FR["FRED"]
    CG["CoinGecko"]
    IDX2["Indodax"]
    CHAIN["Blockchain.com · Alternative.me"]
    NAPI["NewsAPI"]
  end

  MAIN --> APP
  MAIN --> LIB
  MAIN --> SCONST
  APP --> PAGES
  APP --> CTX
  PAGES --> COMP
  PAGES --> LIB
  PAGES --> CTX
  PAGES --> FMT
  COMP --> UI
  COMP --> CTX
  COMP --> LIB
  LIB -. "AppRouter type only" .-> RT

  IDX --> RT
  IDX --> SCH
  RT --> TRPC
  RT --> MD
  RT --> AS
  RT --> SCR
  RT --> MP
  RT --> DB
  RT --> AUTH
  RT --> IDENT
  RT --> PROV
  RT --> SCONST
  SCH --> MD
  SCH --> DB
  MD --> TECH
  MD --> CACHE
  MD --> PROV
  MD --> ANA
  MD --> IDENT
  MD --> ENV
  MD --> MDH
  AS --> MD
  AS --> ANA
  AS --> PROV
  AS --> CACHE
  AS --> UNIV
  SCR --> CACHE
  SCR --> PROV
  SCR --> UNIV
  MP --> MD
  MP --> CACHE
  MP --> UNIV
  IDENT --> UNIV
  ANA -. "Candle type" .-> TECH
  PROV --> HTTP
  PROV --> ENV
  CACHE --> DB
  AUTH --> DB
  AUTH --> ENV
  DB --> DIAL
  DB --> ENV
  STYPES -. "re-export" .-> SCHEMA

  HTTP --> YH
  HTTP --> SEC
  HTTP --> WB
  HTTP --> FXP
  HTTP --> RSS
  HTTP --> CG
  HTTP --> IDX2
  HTTP --> CHAIN
  MDH --> YH
  MDH --> AV
  MDH --> FR
  MDH --> NAPI

  classDef c fill:#0f766e,stroke:#5eead4,color:#fff
  classDef s fill:#1e40af,stroke:#93c5fd,color:#fff
  classDef d fill:#6d28d9,stroke:#c4b5fd,color:#fff
  classDef e fill:#92400e,stroke:#fcd34d,color:#fff
  class MAIN,APP,PAGES,COMP,UI,CTX,LIB,FMT c
  class IDX,TRPC,ENV,RT,MD,AS,SCR,MP,TECH,ANA,PROV,HTTP,MDH,CACHE,DB,AUTH,SCH,IDENT,UNIV s
  class SCHEMA,DIAL,STYPES,SCONST d
  class YH,SEC,WB,FXP,RSS,AV,FR,CG,IDX2,CHAIN,NAPI e
```

Two things are worth reading off this graph.

`marketData.ts` (1,151 lines) has the highest fan-in on the server: the router, the scheduled
refresh, the analysis service, and the market-profile service all go through it, and it is where
provider responses become FinLens domain types. A change there has the widest blast radius of
anything in the repository.

The outbound HTTP layer is `server/providers/http.ts`, and every module under `providers/` reaches
its upstream through its `fetchJson` / `fetchText` helpers. They apply a 12-second `AbortController`
timeout and the browser `User-Agent` that several free sources require — Yahoo in particular answers
`429 Edge: Too Many Requests` to unidentified clients on *every* endpoint, which silently blanks
every price surface at once. `http.ts` also owns the two composition helpers the aggregation code
leans on: `firstSuccessful` (try a keyless source before a keyed one, rethrowing the last real error)
and `settledValues` (resolve everything, drop rejections, so one dead source degrades its own panel
rather than blanking the page).

There are two documented exceptions, and both are worth knowing before you assume `http.ts` is the
only outbound path. `marketData.ts` carries a **private duplicate** of the same helpers — its own
`BROWSER_USER_AGENT`, `textRequest`, and `jsonRequest`, with the same 12-second timeout — and uses
them to reach Yahoo (with a `query1` → `query2` host fallback), Alpha Vantage, FRED, and NewsAPI
directly. And `providers/yahooFundamentals.ts` calls `fetch` raw for the cookie-and-crumb handshake,
which needs response headers the wrapper does not expose, while still importing the shared
`BROWSER_USER_AGENT`. A new provider should go under `providers/` and use `http.ts`.

---

## 3. Request flow, provider to screen

```mermaid
sequenceDiagram
  participant U as Reader
  participant P as React page
  participant Q as TanStack Query
  participant T as POST /api/trpc
  participant R as routers.ts
  participant M as marketData.ts
  participant K as cache.ts
  participant C as provider_cache table
  participant H as outbound HTTP helper
  participant X as Upstream provider

  U->>P: open /markets?symbol=BBCA.JK
  P->>Q: useQuery(market.detail)
  Q->>T: batched POST (superjson)
  Note over T: rate limit 300/min per IP,<br/>batch capped at 20 calls
  T->>R: market.detail
  R->>M: getQuote + getTechnical + getFundamentals + getNews
  M->>K: cached(key, provider, ttl, request)
  K->>C: getCachedValue(key) — expiry is in the WHERE clause
  alt live cache row
    C-->>K: payload
  else expired, absent, or no database at all
    K->>K: join an in-flight request for the same key, if any
    K->>H: run the request closure (12 s timeout, browser User-Agent)
    H->>X: GET (Yahoo: query1, then query2 on failure)
    X-->>H: JSON / XML
    H-->>K: parsed body, normalised to the domain type
    K->>C: setCachedValue(key, provider, value, ttlMs)
  end
  K-->>M: value
  M-->>R: result + as-of timestamp
  R-->>T: combined object + marketContext
  T-->>Q: superjson
  Q-->>P: data
  P->>U: render + RefreshStatus pill carrying the as-of time
```

Three rules are visible in that sequence and none of them is optional.

**A provider failure is never papered over.** `market.detail` fetches its four parts in parallel and
catches each one separately, so a Yahoo outage degrades the technical panel to an explicit
`unavailable` marker rather than discarding the quote and fundamentals that did arrive. The quote
itself is deliberately left unguarded: a symbol with no quote genuinely has no page. Nothing is
substituted, zeroed, or estimated to fill a hole — see [`docs/architecture.md`](architecture.md).

**A cache write failure does not fail the read.** `cached()` writes to `provider_cache` inside its
own try/catch and serves the fetched value regardless. A rejecting write used to surface to the
reader as "the provider did not respond", which sent every investigation in the wrong direction.

**Concurrent identical requests are joined, not repeated.** `cache.ts` keeps a module-level map of
in-flight promises keyed by cache key, so a dashboard fanning out to the same symbol from several
panels issues one upstream request rather than several.

With no database configured the cache helpers no-op and `cached()` becomes a transparent
pass-through. The app still works; free-tier quota drains much faster.

---

## 4. Screens and the procedures they call

Fourteen routes are declared in a `ROUTES` array in `App.tsx`, plus a catch-all. Every route —
including the 404 — is wrapped in `DashboardLayout`, so a mistyped URL still leaves the reader with
navigation.

```mermaid
graph LR
  subgraph Pages
    H["/ Home"]
    MK["/markets"]
    SC["/screener"]
    AN["/analysis"]
    FL["/flows"]
    GL["/global"]
    IN["/intelligence"]
    FX["/fx"]
    CA["/calendar"]
    WS["/workspace"]
    RP["/report"]
    RS["/research"]
    EA["/earnings"]
    PR["/peers"]
    NF["404 NotFound"]
  end

  subgraph Procedures
    dash["market.dashboard"]
    glob["market.global"]
    det["market.detail"]
    ern["market.earnings"]
    pc["market.peerComparison"]
    sopt["screener.options"]
    srun["screener.run"]
    ains["analysis.instrument"]
    afs["analysis.fundamentalScores"]
    scr["sentiment.crypto"]
    seq["sentiment.equity"]
    fp["flow.pairs"]
    fob["flow.orderBook"]
    far["flow.arbitrage"]
    onc["onchain.overview"]
    nrot["narrative.rotation"]
    mac["intelligence.macro"]
    gmac["intelligence.globalMacro"]
    nw["intelligence.news"]
    nwf["intelligence.newsFilters"]
    ec["intelligence.economicCalendar"]
    ex["intelligence.earningsCalendar"]
    sum["reports.summary"]
    fr["fx.rates"]
    fh["fx.history"]
    fc["fx.correlation"]
    wl["watchlist.list/add/remove"]
    pf["portfolio.overview/add"]
    al["alerts.list/add"]
  end

  H --> dash
  GL --> glob
  MK --> det & mac & wl
  SC --> sopt & srun
  AN --> ains & afs
  FL --> scr & seq & fp & fob & far & onc & nrot
  IN --> nw & nwf
  FX --> fr & fh & fc
  CA --> ec & ex
  RP --> sum & gmac
  RS --> det & ern
  EA --> ern
  PR --> pc
  WS --> wl & pf & al

  classDef prot fill:#7f1d1d,stroke:#fca5a5,color:#fff
  class wl,pf,al prot
```

Red is `protectedProcedure` — the eight user-scoped persistence procedures, the only part of FinLens
that needs a session. Everything else serves a signed-out visitor. `NotFound` is drawn without edges
because it issues no queries at all.

Several components fetch on their own behalf rather than through a page:

| Caller | Procedure |
| --- | --- |
| `CommandPalette.tsx`, `InstrumentSearch.tsx` | `market.search` |
| `YourMarketsPanel.tsx` | `profile.markets` |
| `MacroStructure.tsx` | `analysis.correlation`, `analysis.sectorRotation` |
| `CorporateActions.tsx` | `analysis.corporateActions` |
| `contexts/CurrencyContext.tsx` | `fx.rates` |
| `contexts/MarketProfileContext.tsx` | `profile.catalogue` |
| `hooks/useAuth.ts` | `auth.me`, `auth.login`, `auth.register`, `auth.logout` |

Only `/markets` is deep-linkable by query parameter (`?symbol=`, read through wouter's `useSearch`).
Analysis, Research, Earnings and Peers keep their symbol in local component state.

---

## 5. Data model

Five tables, no foreign keys anywhere. Every `userId` is a plain indexed integer, so deleting a user
leaves orphaned rows behind. (`PRAGMA foreign_keys = ON` is set on SQLite, but with no FK declared it
enforces nothing.)

```mermaid
erDiagram
  users ||..o{ watchlist_items : "userId, no FK"
  users ||..o{ portfolio_positions : "userId, no FK"
  users ||..o{ price_alerts : "userId, no FK"

  users {
    int id PK
    varchar openId UK "local-uuid form for local accounts"
    text name
    varchar email "NOT unique in any dialect"
    text passwordHash "scrypt"
    varchar loginMethod
    enum role "user|admin"
    timestamp createdAt
    timestamp updatedAt
    timestamp lastSignedIn
  }
  provider_cache {
    int id PK
    varchar cacheKey UK
    varchar provider "source label, e.g. yahoo-finance"
    json payload
    timestamp expiresAt "indexed"
    timestamp createdAt
    timestamp updatedAt
  }
  watchlist_items {
    int id PK
    int userId "indexed"
    varchar symbol "unique with userId"
    varchar assetClass "default equity"
    varchar label
    timestamp createdAt
  }
  portfolio_positions {
    int id PK
    int userId "indexed"
    varchar symbol
    varchar assetClass "default equity"
    decimal quantity "string in TS"
    decimal costBasis "string in TS"
    varchar currency "default USD"
    timestamp openedAt
    timestamp createdAt
    timestamp updatedAt
  }
  price_alerts {
    int id PK
    int userId "indexed"
    varchar symbol
    enum direction "above|below"
    decimal threshold "string in TS"
    int isActive "default 1, never written"
    varchar schedule_cron_task_uid "unused"
    timestamp lastTriggeredAt
    timestamp createdAt
    timestamp updatedAt
  }
```

`provider_cache` stands apart: it belongs to no user and is the single cache for every provider in
the app. Full column types per dialect, the bootstrap DDL, and the query surface are in
[`docs/database.md`](database.md).

---

## 6. Client state layers

The provider order in `App.tsx` is load-bearing in three places, and reshuffling it breaks things
that are hard to trace back.

```mermaid
graph TD
  TRP["trpc.Provider (main.tsx)"] --> QC["QueryClientProvider (main.tsx)"]
  QC --> EB["ErrorBoundary"]
  EB --> TP["ThemeProvider defaultTheme=terminal"]
  TP --> LP["LanguageProvider — id-ID | en-US"]
  LP --> MP["MarketProfileProvider — home + watched markets"]
  MP --> CB["CurrencyFromProfile bridge"]
  CB --> CP["CurrencyProvider — display currency"]
  CP --> TT["TooltipProvider"]
  TT --> CMD["CommandPaletteProvider"]
  CMD --> TO["Toaster"]
  CMD --> RO["Router (wouter Switch)"]
  RO --> DL["DashboardLayout"]
  DL --> EB2["ErrorBoundary compact"]
  EB2 --> PG["Page"]

  TP -. "finlens-theme → data-theme, data-appearance, .dark" .-> DOM["documentElement"]
  LP -. "finlens-locale → lang" .-> DOM
  MP -. "finlens-home-market · finlens-watched-markets · finlens-market-profile-set" .-> LS["localStorage"]
  CP -. "finlens-display-currency" .-> LS
  DL -. "finlens-nav-sections" .-> LS
  CMD -. "finlens-search-history" .-> LS

  classDef p fill:#1e40af,stroke:#93c5fd,color:#fff
  class EB,TP,LP,MP,CB,CP,TT,CMD,EB2 p
```

- **`ErrorBoundary` sits above `ThemeProvider` and `LanguageProvider`** so it can catch a crash
  inside either. That is exactly why it cannot call `useLanguage` and reads `finlens-locale` from
  `localStorage` itself, inside a try/catch.
- **`CurrencyProvider` sits below `MarketProfileProvider`** because the reader's home market seeds
  the default display currency. `CurrencyFromProfile` exists only to bridge the two.
- **`CommandPaletteProvider` sits below both `LanguageProvider` and `ThemeProvider`** because the
  palette reads *and writes* locale and theme.

A second, compact `ErrorBoundary` wraps the page inside `DashboardLayout`, so a panel that throws
leaves the sidebar and header usable instead of blanking the terminal.

Every `localStorage` read and write in the client is wrapped in try/catch: the API *throws* rather
than returning null when site data is blocked, and `LanguageProvider` sits above the router, so an
unguarded read once took the whole terminal to the error boundary.

There is no Beginner/Expert insight level. Every explanation — the plain reading, the precise
definition, the formula, the source — is rendered unconditionally by `InfoTip`, and
`server/accessibility.test.ts` asserts that the audience mode is never re-introduced.

---

## 7. Where a change belongs

| You want to… | Touch |
| --- | --- |
| Add an upstream source | a new module in `server/providers/` calling `fetchJson`/`fetchText` from `providers/http.ts`, then wire it in `marketData.ts` or `analysisService.ts` |
| Add a computation | `server/analytics/` (keep it pure), then call it from `analysisService.ts` or `marketData.ts` |
| Add an API procedure | `server/routers.ts`; the client type updates itself through `AppRouter` |
| Add a page | `client/src/pages/`, register it in `ROUTES` in `App.tsx`, and add one entry to `NAV_SECTIONS` in `client/src/components/navigation.ts` — the sidebar and the command palette both read from there |
| Add a shared visual primitive | `client/src/components/ui-kit.tsx` (Panel, PanelHeader, PageHeader, StateBlock, RangeBar, Sparkline, Stat) |
| Add a column | all three of `drizzle/schema.{sqlite,pg,mysql}.ts`, the neutral type in `drizzle/schema.ts`, the bootstrap DDL, and an `ensureColumn` call in `server/db/connection.ts` for existing databases |
| Add a query | `server/db/index.ts` — the only module in the repository that issues one |
| Add an env variable | `server/_core/env.ts` **and** `.env.example`; a key declared in one and undocumented in the other is a key nobody will set |
| Add a symbol or a market | `server/instrumentUniverse.ts` / `server/markets.ts` — metadata only, never a price |

---

## 8. Things that will surprise you

| Area | What to know |
| --- | --- |
| `marketData.ts` | 1,151 lines and the highest fan-in module in the repo; every new data source touches it |
| Two fetch layers | `marketData.ts` holds a private copy of `BROWSER_USER_AGENT`, `textRequest`, and `jsonRequest` rather than importing them from `providers/http.ts`, so a change to timeout or headers has to be made in both places |
| Code style | much of the older source is written as extremely long single lines, so line counts understate real size |
| `@assets` alias | declared in `vite.config.ts` and `vitest.config.ts` but `attached_assets/` does not exist and nothing imports through it |
| `ENV.databaseUrl` | declared in `server/_core/env.ts` and read by nothing; `server/db/connection.ts` reads `process.env.DATABASE_URL` directly, with a different default |
| `drizzle/relations.ts` | an empty stub — `import {} from "./schema";` and nothing else |
| Unused exports | `getDb`, `removePosition`, and `removePriceAlert` in `server/db/index.ts` are exported and tested but reachable from no procedure; `price_alerts.schedule_cron_task_uid` and its index are dead in all three dialects; `client/src/components/DashboardLayoutSkeleton.tsx` is imported by nothing |
| `adminProcedure` | defined in `server/_core/trpc.ts` and used by no procedure — there is no admin API |
| Test scope | `vitest.config.ts` includes `server/**` only. The client has no unit tests; its accessibility invariants are asserted by `server/accessibility.test.ts` reading client source files as text, so renaming an asserted literal breaks a test |
| wouter | declared as `^3.3.5` but patched at an exact version — `pnpm.patchedDependencies` names `wouter@3.7.1`, and 3.7.1 is what is installed. The patch publishes route paths on `window.__WOUTER_ROUTES__` from inside `Switch`; a resolution past 3.7.1 will fail to apply it |

The current baseline is `tsc --noEmit` clean and 129 tests passing across 13 files. Anything else is
a regression.
