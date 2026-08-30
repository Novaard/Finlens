# FinLens API reference

FinLens exposes exactly two HTTP surfaces: a tRPC router mounted at `/api/trpc`, and one plain
Express endpoint at `/api/scheduled/refresh-market-cache` for a cron job. This document covers both
— every router and procedure, its input schema and the shape it returns, whether it needs a session,
the request limits a client will hit before anything else does, and the rules that govern how a
symbol is validated and how a procedure behaves when its upstream provider is unavailable. Every
statement here was read out of the source; the router itself is a single file,
[`server/routers.ts`](../server/routers.ts), which is the fastest place to check anything you doubt.

## The shape of the API

The whole surface is one tRPC router, `appRouter`, defined in `server/routers.ts` and exported
alongside `export type AppRouter = typeof appRouter`. The only procedures defined outside that file
live in `server/_core/systemRouter.ts`, which is mounted as the `system` sub-router. There is no
REST layer, no GraphQL, and no second router waiting to be discovered.

| | Count |
| --- | --- |
| Sub-routers | 16 |
| Procedures | 48 |
| Public (`publicProcedure`) | 40 |
| Protected (`protectedProcedure`) | 8 |
| Queries | 41 |
| Mutations | 7 |

The eight protected procedures are all user-scoped persistence: `watchlist.list/add/remove`,
`portfolio.list/overview/add`, `alerts.list/add`. Nothing else in FinLens requires a session — every
market, analysis, news, and macro surface serves a signed-out visitor.

`adminProcedure` is defined and exported from `server/_core/trpc.ts` (403 `FORBIDDEN` unless
`ctx.user.role === "admin"`), but no procedure uses it. There is no admin API.

### Transport and serialisation

The router is mounted with tRPC's Express adapter:

```ts
// server/_core/index.ts
app.use("/api/trpc", rateLimitApi, limitBatchSize);
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
```

Both ends use **superjson** as the transformer (`server/_core/trpc.ts` and `client/src/main.tsx`),
so a `Date` on the wire arrives as a `Date`. That matters for `portfolio.add`'s `openedAt` input and
for the `createdAt` / `openedAt` / `lastTriggeredAt` fields on every persisted row — they are real
`Date` objects on both sides, not ISO strings. Timestamps that the *server* computes, by contrast,
are almost always ISO strings (`refreshedAt`, `updatedAt`, `computedAt`, `capturedAt`), because they
are produced by `new Date().toISOString()` inside the resolver.

The client is a single `httpBatchLink`:

```ts
// client/src/main.tsx
httpBatchLink({
  url: "/api/trpc",
  transformer: superjson,
  fetch(input, init) {
    return globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
  },
})
```

`credentials: "include"` is what carries the session cookie. Because the link batches, one page load
is typically *one* HTTP request carrying many procedure calls — which is exactly why the batch cap
below exists.

### Context and authentication

`createContext` (`server/_core/context.ts`) builds `{ req, res, user }` on every request:

```ts
const user = await authenticateRequest(opts.req).catch(() => null);
return { req: opts.req, res: opts.res, user };
```

Authentication is attempted on every call but never fails one — a bad or absent cookie yields
`user: null`, and only `protectedProcedure` cares. `res` is on the context specifically so the auth
mutations can set and clear the session cookie from inside a tRPC resolver.

`protectedProcedure` is `publicProcedure` plus a middleware that throws
`TRPCError { code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG }` and narrows `ctx.user` to non-null.
`UNAUTHED_ERR_MSG` is the shared constant `"Please login (10001)"` from `shared/const.ts`, and the
client matches on that exact string to decide an error is a normal signed-out state rather than a
fault worth logging:

```ts
// client/src/main.tsx
const isUnauthorized = (error: unknown) =>
  error instanceof TRPCClientError && error.message === UNAUTHED_ERR_MSG;
```

Changing that constant therefore changes client behaviour. Treat it as part of the wire contract.

### The session cookie

`auth.register` and `auth.login` set a cookie named `app_session_id` (`COOKIE_NAME` in
`shared/const.ts`) with a `maxAge` of `ONE_YEAR_MS`. `getSessionCookieOptions(req)` in
`server/_core/cookies.ts` supplies the flags: `httpOnly: true`, `path: "/"`, `sameSite: "lax"`, and
`secure: ENV.isProduction || isSecureRequest(req)`.

`SameSite=Lax` is deliberate and load-bearing. `None` broke two ways: a browser discards a
`SameSite=None` cookie that is not also `Secure`, so over plain HTTP — including local development —
every sign-in appeared to succeed and then immediately signed the user back out; and over HTTPS,
`None` attached the session to every cross-site request, with no CSRF token, `Origin` check, or CORS
allowlist anywhere in the server to compensate. FinLens is single-origin — the API and the client are
served by the same Express process — so `Lax` costs nothing and closes both. Do not change it back.

`auth.logout` clears the cookie with the same options object plus `maxAge: -1`. That contract is
regression-tested in `server/auth.test.ts`.

### Error handling

`server/_core/trpc.ts` installs an `errorFormatter` that returns the tRPC shape unchanged but logs
server-side:

- `INTERNAL_SERVER_ERROR` → `console.error`, preferring `error.cause` over `error.message`.
- Any other code except `UNAUTHORIZED` → `console.warn`.
- `UNAUTHORIZED` → silent, because signed-out visitors are normal traffic.

It logs the message and never the input, because `auth.login` inputs carry a plaintext password.
Before this existed a failing procedure produced no server output at all — a Yahoo 429 or a locked
database surfaced only as a red panel in the browser with nothing in the log to act on.

Auth failures are converted rather than leaked. `registerAccount` and `loginWithPassword` throw
`AuthError`, and both mutations funnel it through `asTrpcAuthError`, which turns it into
`BAD_REQUEST`. A duplicate email or a wrong password is therefore a 400-class user error, not a 500.

Codes you can expect:

| Code | Raised by |
| --- | --- |
| `BAD_REQUEST` | Zod input validation; `AuthError` from register/login; `portfolio.add` when no trading currency can be resolved |
| `UNAUTHORIZED` | Any protected procedure without a session |
| `FORBIDDEN` | `adminProcedure` only — currently unreachable |
| `INTERNAL_SERVER_ERROR` | Any resolver that throws, including every provider failure that is not caught by an aggregator |

## Request limits

Two middlewares sit in front of the router, in this order, and they apply **only** to the
`/api/trpc` mount. Both are hand-rolled in `server/_core/index.ts`; there is no rate-limiting
dependency.

### Per-IP rate limit — 300 requests / 60 s

```ts
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 300;
```

A fixed-window counter keyed on `req.ip`. On exceeding it the middleware sets `Retry-After` in whole
seconds computed from the window's reset time and replies:

```
HTTP/1.1 429 Too Many Requests
Retry-After: 37

{ "error": "Too many requests. Please slow down." }
```

The stated reason is quota, not abuse: every FinLens procedure is unauthenticated and most fan out to
an upstream provider, so one client can turn a single HTTP request into hundreds of outbound calls
against a free tier. The in-code comment calls it "a coarse bound, not a quota system" — a normal
session opens well under it. The counter map is pruned opportunistically rather than on a timer: once
it exceeds 5 000 entries, one pass drops every entry whose window has already expired.

Note what is being counted. Because the client batches, **300 is a ceiling on HTTP requests, not on
procedure calls**. The batch cap is what bounds procedures per request.

`req.ip` is meaningful here only because `app.set("trust proxy", 1)` is configured, which trusts
exactly one proxy hop. The same setting is what makes `req.protocol` reflect the client's scheme
behind a TLS terminator, which the session cookie's `Secure` flag depends on.

### Batch cap — 20 calls per batched request

```ts
const MAX_BATCH_CALLS = 20;
```

`limitBatchSize` only acts when the `batch` query parameter is present. It counts calls by splitting
the mount-relative path on commas, and over the cap replies:

```
HTTP/1.1 413 Payload Too Large

{ "error": "A batched request may contain at most 20 calls." }
```

The cap exists because tRPC 11 exposes no maximum of its own and the client uses `httpBatchLink`. The
concrete attack named in the source is a single POST to
`/api/trpc/auth.login,auth.login,…?batch=1`, which would run that many concurrent scrypt derivations
at roughly 16 MB of memory each.

If you are assembling requests by hand, or a page grows enough to fire more than twenty procedures in
one render pass, this is the limit you will hit first. Split into two batches.

### Body size — 1 MB

`express.json` and `express.urlencoded` are both capped at `1mb`. Nothing in FinLens uploads a file;
the previous 50 MB ceiling existed only to let one request carry thousands of batched procedure
calls, which is the same problem the batch cap now handles properly.

## Symbol input validation

Every procedure that takes an instrument symbol uses one shared schema, defined immediately above
`appRouter`:

```ts
// server/routers.ts
const symbolInput = z.string().trim().min(1).max(32).transform(value => value.toUpperCase());
```

The rule, in full: **trimmed, non-empty, at most 32 characters, and upper-cased by the schema
itself.** Because the normalisation is a `.transform()` rather than something the resolver does, every
downstream resolver receives an already-canonical ticker — cache keys, provider URLs, and the
`(userId, symbol)` unique index all agree on casing without any of them having to remember.

What `symbolInput` does *not* do is validate the symbol against any universe, exchange suffix, or
character set. `BBCA.JK`, `^GSPC`, `GC=F`, `EURUSD=X`, and `BTC-USD` are all legal, and so is
`NOTATICKER`. A symbol no provider recognises fails at the provider, not at the boundary.

`symbolInput` is used by twelve procedures: `market.quote`, `market.earnings`, `market.peerComparison`
(inside `z.array`), `market.detail`, `analysis.instrument`, `analysis.fundamentalScores`,
`analysis.correlation` (inside an optional array), `analysis.corporateActions`, `watchlist.add`,
`watchlist.remove`, `portfolio.add`, and `alerts.add`.

Three identifier inputs deliberately sit outside it:

- **`flow.orderBook`'s `pair`** is `z.string().trim().regex(/^[a-z0-9_]{3,20}$/).default("btcidr")` —
  lowercase only, because that is Indodax's own form. Passing `BTCIDR` fails validation. This is the
  one identifier in the API that must *not* be upper-cased.
- **`fx.rates` and `fx.history`** take three-character currency codes validated by length only; the
  upper-casing happens in the resolver body (`input.base.toUpperCase()`), not in the schema. The
  validated input type therefore is not the value the provider sees.
- **Market codes** (`profile.markets`, `intelligence.news`) are validated as exactly two characters
  and upper-cased inside the service function.

## Degradation contract

FinLens's first hard rule is that no figure is ever synthesised. That shows up in the API as two
distinct behaviours, and knowing which one a procedure uses saves a lot of debugging.

**Aggregators catch and mark.** `market.dashboard`, `market.detail`, and `reports.summary` each fetch
several independent legs and let every leg fail on its own, returning an explicit `unavailable`
marker (or an empty list plus a reason) rather than rejecting the whole call. `market.detail` is the
sharpest illustration: only `getQuote` is unguarded, because a symbol with no quote genuinely has no
page; the technical, fundamentals, and news legs each degrade to a marker so the parts that did
succeed are not discarded.

**Leaf procedures throw.** A procedure whose single provider is unconfigured or down rejects. On a
bare `.env` the following surface as tRPC errors, not empty payloads:

| Procedure | Missing key | Error message |
| --- | --- | --- |
| `market.earnings`, `market.peerComparison`, `intelligence.earningsCalendar` | `ALPHA_VANTAGE_API_KEY` | `Alpha Vantage is not configured` |
| `intelligence.macro`, `intelligence.economicCalendar` | `FRED_API_KEY` | `FRED API is not configured` |

Statistical results follow the same principle. A correlation cell where the two series had fewer than
three overlapping sessions, or no variance, is `null` — never `0.000`, which would read as "these
assets are genuinely uncorrelated" rather than "we could not tell". A region in `market.global` whose
quotes all failed reports `averageChange: null`, not a flat `0`. `portfolio.overview`'s currency
conversion returns `null` when either FX leg is missing, because a portfolio figure computed from an
unknown rate is worse than no figure — it looks precise.

The user-data helpers in `server/db/index.ts` degrade differently again: with no database connection,
`listWatchlist`, `listPositions`, and `listAlerts` return `[]`, while the writes throw
`Database is unavailable`.

---

# Routers

## `system`

Defined in `server/_core/systemRouter.ts` — the only router that lives inside `_core`.

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `system.health` | query | public | `{ timestamp: number }`, non-negative | `{ ok: true }` |

The timestamp is required by the schema but never read by the resolver; it exists to defeat caching.
Nothing in the client calls this.

## `auth`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `auth.me` | query | public | — | `User` without `passwordHash`, or `null` |
| `auth.register` | mutation | public | `{ email, password, name? }` | `User` without `passwordHash` |
| `auth.login` | mutation | public | `{ email, password }` | `User` without `passwordHash` |
| `auth.logout` | mutation | public | — | `{ success: true }` |

`toPublicUser` destructures `passwordHash` away before a user object ever reaches the client, so the
returned shape is `{ id, openId, name, email, loginMethod, role, createdAt, updatedAt, lastSignedIn }`.

Input detail:

```ts
// register
{ email: z.string().trim().email().max(320),
  password: z.string().min(10).max(200),
  name: z.string().trim().max(120).optional() }

// login
{ email: z.string().trim().email().max(320),
  password: z.string().min(1).max(200) }
```

The minimum password length differs between the two on purpose. Registration requires ten characters
with no composition rules — "length is the property that actually matters for a KDF-hashed password;
composition rules mostly push people toward worse ones", per the inline comment. Login requires only
one, because an existing account may predate the current rule and must still be able to sign in.

`auth.register` also decides admin status: the first account created on an empty database gets
`role: "admin"`, which matches a single-operator install and avoids a separate bootstrap step. Since
no procedure uses `adminProcedure`, that role currently has no API effect.

`auth.login` returns the same message for an unknown email and a wrong password, and still spends the
hashing time on an unknown email so response timing does not leak which accounts exist.

## `market`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `market.dashboard` | query | public | — | `{ quotes, fx, news, unavailable: { quotes, fx, news }, refreshedAt }` |
| `market.global` | query | public | — | `{ regions, riskContext, updatedAt, source }` |
| `market.search` | query | public | `{ query: string ≤80 }` | `{ results: InstrumentSearchResult[], unavailable: string \| null }` |
| `market.quote` | query | public | `{ symbol }` | `MarketQuote` |
| `market.earnings` | query | public | `{ symbol }` | `{ upcoming, recent, updatedAt, source }` |
| `market.peerComparison` | query | public | `{ symbols: symbol[] }`, 2–5 | `{ peers, updatedAt, source }` |
| `market.detail` | query | public | `{ symbol, range = "6mo", interval = "1d" }` | `{ quote, technical, fundamentals, relatedNews, marketContext }` |

**`market.dashboard`** covers a fixed set — `^GSPC`, `^IXIC`, `BTC-USD`, `GC=F`, `EURUSD=X` — plus USD
FX rates and the first six news items. Each of the three legs degrades independently and names its own
failure in `unavailable`; the quotes entry counts what is missing (`"2 of 5 instruments unavailable on
this refresh"`). This is the same function the scheduled refresh endpoint calls to warm the cache.

**`market.global`** covers four hardcoded region groups — Americas, Europe, Asia-Pacific, and a
cross-asset reference group — with three instruments each. `riskContext` is
`{ label, globalAverage, positiveRegions, totalRegions, regionalMoves, crossAsset }`. `label` is a
bilingual `{ id, en }` object or `null`, and `totalRegions` counts regions that actually priced, so
`positiveRegions / totalRegions` is a ratio over measured regions rather than over all of them.

**`market.search`** has no minimum query length — an empty string is a legal browse default that
returns the first six entries of the built-in IDX catalogue. Note the return shape: a **wrapper
object**, not a bare array. Each result is
`{ symbol, name, exchange, assetType, currency, region, isIndonesia }`. When the Yahoo lookup fails,
the procedure still returns the locally matched IDX catalogue entries plus a non-null `unavailable`
reason — local matches are real matches, and what is never returned is a list of unrelated tickers
dressed up as results. Only a successful lookup is cached; caching the failure branch once pinned the
fallback for thirty minutes after a single transient error.

**`MarketQuote`** is the core price shape:

```ts
{ symbol: string; name: string; price: number; change: number | null;
  changePercent: number | null; currency: string; marketState: string;
  updatedAt: string; previousClose: number | null; dayHigh: number | null;
  dayLow: number | null; volume: number | null; fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null; exchange: string | null;
  instrumentType: string | null; rangePercentile: number | null }
```

`rangePercentile` is where the price sits in its 52-week range, 0–100, and is `null` when the range is
unavailable. `getQuote` throws `"Yahoo Finance returned no quote"` when the provider returns no price
at all.

**`market.peerComparison`** takes between two and five symbols. Each peer row carries
`unavailable: boolean` and `status: string | null`, so a peer whose data failed appears as a marked
row rather than silently dropping out of the comparison and changing what you are looking at.

**`market.detail`** is the composite instrument-page procedure. `range` and `interval` are plain
`z.string()` with defaults — **not enums**. Any string reaches Yahoo's chart endpoint; there is no
allow-list to document. Its resolver is worth reading in full, but three behaviours matter to a
caller:

- Only `getQuote` is unguarded. `getTechnical` degrades to
  `{ candles: [], analysis: null, computedAt, unavailable }`, `getFundamentals` degrades to
  `{ unavailable }`, and news degrades to `{ items: [], refreshedAt }`.
- `relatedNews` is at most three items, matched on the **canonical FinLens instrument id** from
  `describeInstrument(symbol)` against each article's `linkedInstruments[].id`. It is never matched on
  ticker substrings — the old bidirectional `includes` test linked any story about a company whose
  ticker merely contained the letters, so `"C"` matched everything.
- FX is fetched only when the quote is not already in USD, and `marketContext.usdReferenceRate` is
  `fx?.rates[quote.currency] ?? null`.

## `screener`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `screener.options` | query | public | — | `{ assetClasses, regions, sectors, predefinedScreens, universeSize }` |
| `screener.run` | query | public | `{ source, filters }` | `{ rows, matched, scanned, universeSize, breadth, refreshedAt }` |

`screener.options` issues no network requests at all — it returns static module constants so the
client can render the whole filter UI in one round trip.

`screener.run`'s input has two halves. `source` is a discriminated union on `mode`, defaulting to
universe mode:

```ts
source: z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("universe") }),
  z.object({ mode: z.literal("predefined"), screenId: z.string().trim().min(1).max(64) }),
]).default({ mode: "universe" })
```

The eight predefined screens are Yahoo's own, listed in `server/providers/yahooBatch.ts` with
bilingual labels: `day_gainers`, `day_losers`, `most_actives`, `growth_technology_stocks`,
`undervalued_growth_stocks`, `undervalued_large_caps`, `aggressive_small_caps`,
`most_shorted_stocks`.

`filters` defaults to `{}` and every field inside it is optional:

| Field | Type |
| --- | --- |
| `search` | string ≤ 80, matched against symbol + name + sector |
| `assetClasses` | `("equity" \| "index" \| "fx" \| "commodity" \| "crypto" \| "bond" \| "etf")[]` |
| `regions` | `("indonesia" \| "us" \| "europe" \| "japan" \| "greater-china" \| "asia-pacific" \| "india" \| "latam" \| "global")[]` |
| `sectors` | `string[]`, each ≤ 64 |
| `minChangePercent` / `maxChangePercent` | number |
| `minPrice` / `maxPrice` | number, non-negative |
| `minVolume` | number, non-negative |
| `minRangePercentile` / `maxRangePercentile` | number, 0–100 |
| `minMarketCap` | number, non-negative |
| `maxTrailingPe` | number, positive |
| `sortKey` | `"symbol" \| "name" \| "price" \| "changePercent" \| "volume" \| "marketCap" \| "trailingPe" \| "rangePercentile"` |
| `sortDirection` | `"asc" \| "desc"` |
| `limit` | integer 1–300 |

Sort defaults to `changePercent` descending; `limit` defaults to 100 and is hard-capped at 300. A row
whose value for a filtered field is `null` is *excluded* rather than let through — an absent value
cannot satisfy a bound. In sorting, missing numbers always sort last in both directions, so an
unpriced row never sits at the top of a "best performers" list.

`matched` and `scanned` mean different things and both are returned on purpose: `matched` is the
filter result count, `scanned` is how many rows the source returned before filtering. The gap is how
the UI stays honest about partial provider coverage.

A `ScreenerResultRow` is:

```ts
{ symbol, name, assetClass, region, sector, exchange, currency, price, change,
  changePercent, volume, marketCap, trailingPe, fiftyTwoWeekHigh,
  fiftyTwoWeekLow, rangePercentile, spark: number[] }
```

with every numeric field nullable. In universe mode `marketCap` and `trailingPe` are `null` — the
spark endpoint does not carry them — so market-cap and P/E filters are only meaningful against a
predefined screen.

## `analysis`

Everything here is computed by FinLens from provider data rather than fetched as somebody's rating.
The pure maths lives in `server/analytics/`; `server/analysisService.ts` ties it to live data and
caches the result. That separation is what makes the maths testable without a network.

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `analysis.instrument` | query | public | `{ symbol, range = "2y", interval = "1d" }` | `{ symbol, quant, indicators, advanced, volumeProfile, liquidity, barCount, periodStart, periodEnd, computedAt }` |
| `analysis.fundamentalScores` | query | public | `{ symbol }` | `{ symbol, name, currency, sector, piotroski, altman, duPont, periodEnd, periodsAvailable, source, sourceAsOf }` |
| `analysis.correlation` | query | public | `{ symbols? }`, ≤ 16, whole object optional | `CorrelationMatrix & { requested, resolved }` |
| `analysis.sectorRotation` | query | public | — | `SectorRotation` |
| `analysis.corporateActions` | query | public | `{ symbol }` | `{ symbol, actions, dividendCount, splitCount, trailingTwelveMonthDividend, trailingYieldPercent, currency, source, note, computedAt }` |

**`analysis.instrument`** defaults to two years of daily candles — enough for a 252-day momentum
reading and a stable Hurst estimate without pulling history so long that a structural break dominates
the statistics. It **throws** when fewer than 30 bars are available:
`Not enough price history for <symbol> to run the analysis (<n> bars).` Like `market.detail`, `range`
and `interval` are unconstrained strings.

Its five analytic blocks:

- `quant` (`QuantSnapshot`) — `realisedVolatility30d`, `realisedVolatility90d`, `sharpe`, `sortino`,
  `maxDrawdownPercent`, `currentDrawdownPercent`, `zScore20`, `hurst`, `halfLifeDays`, `skewness`,
  `excessKurtosis`, `var95`, `cvar95`, `momentum1m/3m/6m/12m` — all `number | null` — plus
  `regime: "mean-reverting" | "trending" | "random-walk" | "insufficient-data"` and `sampleSize`.
- `indicators` (`IndicatorSnapshot`) — `adx`, `plusDi`, `minusDi`, `cci`, `moneyFlowIndex`,
  `williamsR`, `aroonOscillator`, `vwap`, `chaikinMoneyFlow`, `keltnerUpper/Lower`,
  `donchianUpper/Lower`, `rateOfChange`, `stochasticRsi`, `bollingerBandwidth`, `relativeVolume`,
  plus `trendStrength: "strong" | "moderate" | "weak" | "unknown"` and
  `trendDirection: "up" | "down" | "flat" | "unknown"`.
- `advanced` (`AdvancedIndicatorSnapshot`) — `parabolicSar`, `supertrend`, `pivots`,
  `fibonacciPivots`, `fibonacci`, `trix`, `ultimateOscillator`, `vortex`, `choppiness`, `elderRay`,
  `accumulationDistribution`, `forceIndex`, `detrendedPriceOscillator`,
  `historicalVolatility21d/63d`, and an `unavailable: string[]` that **names** the indicators that
  could not be computed. That list is the point: a reader should be able to see that an indicator is
  missing because the history is too short, rather than wondering whether the panel is broken.
- `volumeProfile` (`VolumeProfile | null`) — `nodes`, `pointOfControl`, `valueAreaHigh`,
  `valueAreaLow`, `valueAreaPercent`, `totalVolume`,
  `pricePosition: "above-value" | "inside-value" | "below-value"`, `lowVolumeNodes`, `binCount`,
  `periodStart`, `periodEnd`, `method` — and `liquidity` (`LiquidityObservation`) with `sweeps[]`
  (each `{ date, direction: "above-high" | "below-low", extreme, close, penetrationPercent,
  relativeVolume }`), `lookback`, `method`, `caveat`.

**`analysis.fundamentalScores`** returns Piotroski, Altman Z, and DuPont computed from reported annual
statements, spread flat into the response alongside `periodEnd`. It throws
`"No annual statement history is available for this symbol, so the scores cannot be computed."` for
any symbol without one — which by nature includes indices, currency pairs, and futures.

**`analysis.correlation`** has an entirely optional input: `z.object({ symbols: … }).default({})`.
Omitting `symbols` uses a hardcoded twelve-symbol cross-asset default — `^GSPC`, `^IXIC`, `^JKSE`,
`^N225`, `^FTSE`, `BTC-USD`, `ETH-USD`, `GC=F`, `CL=F`, `^TNX`, `EURUSD=X`, `USDIDR=X`. Any supplied
list is sliced to sixteen. The returned `CorrelationMatrix` is
`{ labels, symbols, matrix, strongestPositive, strongestNegative, averageCorrelation, observations,
window, computedAt, method }` where `matrix` is `Array<Array<number | null>>` — series are aligned by
timestamp first, so instruments on different trading calendars are only compared on days both actually
traded, and a cell with too little overlap is `null`. `requested` and `resolved` tell you how many
symbols you asked for versus how many priced. It throws when there is not enough overlapping history
to build a matrix at all.

**`analysis.sectorRotation`** ranks eight fixed ETFs — XLK, XLF, XLE, XLV, TLT, GLD, IWM, QQQ —
against `^GSPC` over one year of daily candles. It returns `{ sectors, benchmark, leaders, laggards,
tone, computedAt, method, caveat }` where `tone` is `"risk-on" | "risk-off" | "mixed" | "unknown"`, and
`method` and `caveat` are bilingual `{ id, en }` objects. The tone is a label for the current ranking,
not a call on the cycle.

**`analysis.corporateActions`** reads five years of Yahoo chart events. `actions` is capped at 40,
each `{ type: "dividend" | "split", date, amount, ratio }`. The `note` field says exactly what the
data is: `"Announced history only. This endpoint does not publish forward-dated corporate actions."`

## `sentiment`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `sentiment.crypto` | query | public | — | `{ current, history, source, methodology }` |
| `sentiment.equity` | query | public | — | `EquitySentiment & { universeSize, priced }` |

These two are different kinds of thing and the difference matters.

`sentiment.crypto` reports the **Alternative.me Crypto Fear & Greed Index** verbatim — a published
third-party index with its own methodology — over 30 readings. A reading is
`{ value, classification, recordedAt }`.

`sentiment.equity` is **FinLens's own gauge**, computed from breadth and volatility across the curated
instrument universe. It is explicitly *not* the CNN Fear & Greed Index, which blocks automated access,
and it is labelled as FinLens's own so nobody mistakes it for the published index they may have read
about elsewhere. The shape is `{ score, classification, components, evaluated, computedAt, source,
methodology, caveat }` where `classification` is
`"extreme-fear" | "fear" | "neutral" | "greed" | "extreme-greed" | "unknown"` and each component
carries its raw input and its normalisation so the composite can be checked rather than trusted. A
component with no data is excluded rather than defaulted to neutral, which would quietly drag the
score toward 50 — hence `evaluated`, which says how many actually contributed.

## `flow`

Real level-2 depth is available to FinLens for **crypto only**, from Indodax. No free feed publishes
an equity order book — exchanges sell that data — so there is no equity DOM view here rather than a
fabricated one.

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `flow.pairs` | query | public | — | `TradablePair[]` — a bare array |
| `flow.orderBook` | query | public | `{ pair = "btcidr" }` | `OrderBookSnapshot` |
| `flow.arbitrage` | query | public | — | `ArbitrageSnapshot` |

`flow.pairs` returns the `TRACKED_PAIRS` constant directly with no wrapper: six
`{ pair, label, base }` entries — `btcidr`, `ethidr`, `solidr`, `xrpidr`, `bnbidr`, `dogeidr`.

`flow.orderBook` fetches 50 levels per side and returns `{ pair, exchange, currency, bids, asks,
bestBid, bestAsk, midPrice, spreadPercent, totalBidQuantity, totalAskQuantity, imbalancePercent,
largestBids, largestAsks, capturedAt, source, caveat }`. Each depth level is
`{ price, quantity, cumulative }`. The bilingual `caveat` states that this is a single snapshot of
visible resting orders, excluding hidden and iceberg liquidity, and that orders can be withdrawn
before any trade reaches them. Its cache TTL is 30 seconds — the shortest in the app.

Remember that `pair` is the lowercase-only input described under symbol validation above.

`flow.arbitrage` compares Indodax IDR prices against global USD prices converted at the live rate,
returning `{ rows, usdIdrRate, capturedAt, source, method, caveat }`. It **throws** when no USD/IDR
rate is available — `"A USD/IDR rate is required to compare local and global prices."` — rather than
substituting one. The premium it reports is real and is the well-documented Indonesian crypto premium,
but it is not a tradeable edge: it excludes exchange fees, withdrawal costs, spread, and settlement
time, all of which usually exceed it, and the response says so.

## `onchain`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `onchain.overview` | query | public | — | `{ stats: ChainStats, whales: WhaleActivity }` |

Bitcoin only, from Blockchain.com's keyless API. Other chains need a key, and attributing wallets to
named entities is a commercial product — so FinLens reports *what moved*, never *who moved it*.

`ChainStats` is `{ marketPriceUsd, hashRate, difficulty, transactionsLast24h, volumeBtc24h,
volumeUsd24h, totalBitcoinsInCirculation, minutesBetweenBlocks, capturedAt, source }`.

`WhaleActivity` is `{ transfers, thresholdBtc, sampledTransactions, whaleSharePercent,
totalWhaleVolumeBtc, capturedAt, source, method, caveat }` with a 10 BTC threshold. Each transfer
carries `looksLikeConsolidation`, set when the transaction has many inputs collapsing into one or two
outputs — the signature of internal wallet housekeeping rather than a transfer between parties. A
large transfer is not a trade, and the caveat says so.

## `narrative`

Crypto is the one market with a free, structured taxonomy of *themes*, so this router exists for
crypto and has no equity equivalent. Sector rotation for stocks is `analysis.sectorRotation`.

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `narrative.rotation` | query | public | — | `{ gaining, fading, totalCategories, capturedAt, source, method, caveat }` |
| `narrative.hype` | query | public | — | `{ trending, capturedAt, source, method, caveat }` |
| `narrative.cryptoGlobal` | query | public | — | `{ totalMarketCapUsd, totalVolumeUsd, bitcoinDominance, ethereumDominance, marketCapChange24h, activeCryptocurrencies, capturedAt, source }` |

`narrative.rotation` returns eight categories on each side, ranked by 24-hour market-cap change, and
filters to categories above $50M market cap first — a micro-cap theme can post a huge percentage move
on trivial flow and would otherwise dominate the list. Each category is
`{ id, name, marketCap, marketCapChange24h, volume24h, topCoins }`.

`narrative.hype` measures *attention*, not conviction or flow: assets frequently trend because they
have already moved sharply, so it lags a move rather than leading it. Each trending asset is
`{ id, symbol, name, marketCapRank, trendingRank }`.

All three are backed by CoinGecko. `COINGECKO_API_KEY` raises the rate limit but is not required —
the endpoints work without it.

## `intelligence`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `intelligence.news` | query | public | see below | `NewsFeed` |
| `intelligence.newsFilters` | query | public | — | `{ markets, topics, topicLabels, marketsWithoutLocalFeed, feedCount, publishers }` |
| `intelligence.macro` | query | public | — | `MacroSnapshot` |
| `intelligence.globalMacro` | query | public | — | `GlobalMacroSnapshot` |
| `intelligence.earningsCalendar` | query | public | — | `{ events, updatedAt, source }` |
| `intelligence.economicCalendar` | query | public | — | `{ events, updatedAt, source }` |

### `intelligence.news`

The largest input in the API:

```ts
{
  category: z.enum(["all", "macro", "geopolitics", "central-bank", "earnings"]).default("all"),
  /** The reader's markets, home market first. Orders, never filters. */
  markets: z.array(z.string().trim().length(2)).max(12).default([]),
  /** Narrows the feeds read to those covering these asset classes. */
  assets: z.array(z.enum(["equity", "fx", "commodity", "crypto", "bond", "macro"])).max(6).default([]),
  /** Narrows the results to articles linked to these markets. */
  filterMarkets: z.array(z.string().trim().length(2)).max(12).default([]),
  topics: z.array(z.string().trim().max(40)).max(12).default([]),
  sort: z.enum(["newest", "relevance"]).default("newest"),
  limit: z.number().int().min(5).max(120).default(60),
}
```

`markets` and `filterMarkets` are both ISO-2 market code lists and they do different jobs. `markets`
is the reader's own markets, home market first — it selects and *orders* feeds and never removes an
article. `filterMarkets` narrows the results to articles actually linked to those markets. `assets`
narrows which feeds are read. Confusing the first two is the most likely mistake a new caller makes.

Only `category`, `markets`, and `assets` participate in the cache key. Filtering and sorting run
**after** the cache, so changing a filter or flipping the sort order is instant and costs no provider
requests.

`NewsFeed` is
`{ items, refreshedAt, sources?, coverage?: { feedsRead, feedsSelected?, marketsWithoutLocalFeed }, sort? }`.
`coverage.feedsRead` counts feeds that actually answered, not feeds selected — reporting the number
selected meant the figure never moved even when every source was down, which is precisely when a
reader needs to know.

A `MarketNews` item:

```ts
{ title, description, source, url, publishedAt,
  category: "macro" | "geopolitics" | "central-bank" | "earnings",
  sentiment: "positive" | "negative" | "neutral",
  relevance: number,
  linkedSymbols: string[],
  linkedInstruments: InstrumentLink[],
  markets: string[],
  topics: string[],
  language: string | null,
  whyItMatters: string }
```

`linkedInstruments` carries the canonical FinLens instrument id and is what `market.detail` matches
against; `linkedSymbols` is the provider-symbol list kept for deep links.

Sorting by `"relevance"` uses relevance first with recency as the tie-break, which is what lifts the
reader's home market above an equally recent foreign story. `"newest"` is strictly by publication
time.

### `intelligence.newsFilters`

A pure constant assembly with no network call. Its purpose is so the UI never invents a tag the linker
does not have. `topics` is the 15-slug vocabulary — `interest-rates`, `inflation`, `employment`,
`growth`, `earnings`, `dividends`, `mergers-acquisitions`, `ipo`, `regulation`, `commodities`,
`crypto`, `currency`, `trade-tariffs`, `energy`, `supply-chain` — and `topicLabels` gives each a
bilingual `{ id, en }` name, so the UI never has to title-case a slug (which produced "Ipo" for IPO
and "Mergers Acquisitions" for M&A). `marketsWithoutLocalFeed` is `["KR", "TW"]`. `feedCount` is the
number of configured syndicated feeds and `publishers` is the deduplicated publisher list derived from
them.

### The macro and calendar procedures

`intelligence.macro` reads five FRED series — `CPIAUCSL`, `UNRATE`, `FEDFUNDS`, `DGS10`, `T10Y2Y` —
and returns `{ updatedAt, metrics, regime, sources }`. Each metric is
`{ id, label, unit, description, date, current, change1m, change1y }`. Note that `change1y` is not
uniform: CPI uses a percentage change while the rate and yield series use a level change, because a
percentage change of a rate is not a meaningful number. `regime` is
`{ label: { id, en }, tone: "calm" | "watch" | "stress", explanation: { id, en } }` — both halves are
bilingual objects, and the thresholds behind the tone are visible in the source. It requires
`FRED_API_KEY`.

`intelligence.globalMacro` is the keyless World Bank complement, covering countries FRED does not.
Its series are annual and lag, so they describe structural conditions rather than this month's
reading. It returns `{ indicators, countries, updatedAt, source, unavailable: string[] }`, where each
country is `{ code, name, observations: Array<{ indicatorId, year, value }> }` and a failed indicator
is named in `unavailable` rather than silently dropped.

`intelligence.earningsCalendar` parses Alpha Vantage's CSV over a three-month horizon, capped at 30
events, each `{ symbol, name, reportDate, fiscalDateEnding, estimate, currency }`.

`intelligence.economicCalendar` reads FRED's release calendar over a 45-day forward horizon, capped at
20 events, each `{ id, title, date, category, impact }` where
`category: "inflation" | "labor" | "growth" | "rates" | "macro"` and `impact` are both assigned by
regex over the release title.

## `reports`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `reports.summary` | query | public | — | `{ generatedAt, marketTone, highlights, assetMoves, macro, calendar, economicCalendar, methodology, disclaimer }` |

The daily brief. All four legs degrade independently — an unconfigured FRED key yields a placeholder
`MacroSnapshot` whose regime reads "Macro indicators unavailable" rather than failing the whole
report, and both calendars fall back to an empty event list with a source string that says so.

`assetMoves` covers the same five instruments as the dashboard, each with a label, symbol, change, and
an explanation of why that instrument is used as the reference. `marketTone` is derived by counting
positive against negative moves. `methodology` is an array of plain statements about where each figure
came from, and `disclaimer` is the literal string
`"Research and analysis only — not personalized financial advice."`

> **Known defect.** In `getSummaryReport` (`server/marketData.ts`), one highlight interpolates
> `macro.regime.label` and `macro.regime.explanation` into a template literal. Both are bilingual
> `{ id, en }` objects, so that string renders as `Regime makro: [object Object]. [object Object]`.
> TypeScript does not flag object interpolation, so `tsc --noEmit` stays clean and this ships. The
> router test does not catch it either, because its mock returns plain strings for those two fields.

## `profile`

The reader's own country and the countries they follow.

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `profile.catalogue` | query | public | — | `{ markets, source }` |
| `profile.markets` | query | public | `{ codes: string[] }`, 1–12, each exactly 2 chars | `{ markets, fx, updatedAt, source }` |

`profile.catalogue` is metadata only and makes no provider requests, so the country picker is instant
and works offline. Each entry is `{ code, name, region, currency, exchange, timeZone, session,
benchmark, benchmarkLabel, tickerSuffix, benchmarkAvailable }`, where `benchmarkAvailable` is false
for the countries whose index no free provider quotes.

`profile.markets` builds the board. The home market comes first and the rest keep the order the reader
chose them in — that ordering is the reader's own priority, not the server's to re-sort. Each entry is
`{ market, session, benchmark, usdRate, notes }`:

- `benchmark` is `null` when the catalogue has no index for that country (with an explanatory string
  pushed into `notes`), and an object with `unavailable: "Index price unavailable on this refresh"`
  when the index exists but the quote failed.
- The benchmark's `currency` comes from the **exchange's** catalogue entry, not the provider. Some
  index feeds return a blank currency that would otherwise default to `"USD"` and mislabel a local
  index.
- `usdRate` is how many units of the local currency one US dollar buys, or `null` — with a note
  explaining that amounts stay in the local currency when no free provider publishes the rate.

Duplicate codes are removed and the list is sliced to twelve. It throws
`"No recognised markets were selected"` when no supplied code matches the catalogue.

## `fx`

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `fx.rates` | query | public | `{ base: 3 chars, default "USD" }` | `FxRates` |
| `fx.history` | query | public | `{ base: 3 chars, quote: 3 chars }` | `Candle[]` — a bare array |
| `fx.correlation` | query | public | — | `{ labels, matrix, window, updatedAt }` |

`FxRates` is `{ base, rates: Record<string, number>, updatedAt, nextUpdateAt, source }`. `updatedAt`
is the **provider's own as-of time**, not the moment FinLens fetched it — which is the figure a
reader needs when deciding whether a converted number is current. The rate chain is keyless-first:
Frankfurter (ECB reference rates, no quota, ~30 currencies), then open.er-api.com (~160 currencies,
daily), and only then ExchangeRate-API if `EXCHANGERATE_API_KEY` is configured. The keyed provider is
last precisely so FinLens works with an empty `.env`.

`fx.history` synthesises a Yahoo symbol as `"<BASE><QUOTE>=X"` and returns 6 months of daily candles
as a **plain array** of `{ timestamp, open, high, low, close, volume }`. Both legs are required — there
are no defaults — and both are upper-cased in the resolver rather than by the schema.

`fx.correlation` covers five fixed pairs — `EURUSD=X`, `GBPUSD=X`, `USDJPY=X`, `AUDUSD=X`, `USDCAD=X` —
over six months of daily returns. Cells are `number | null`: only sessions both pairs actually traded
are compared, a missing return is dropped rather than substituted with zero, and the local `pearson`
returns `null` on fewer than three overlapping points or zero variance. Returning `0` there would have
been a substantive false claim — `0.000` in a correlation matrix reads as "genuinely uncorrelated",
which is very different from "we could not tell".

## `watchlist` — protected

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `watchlist.list` | query | **protected** | — | `WatchlistItem[]` |
| `watchlist.add` | mutation | **protected** | `{ symbol, assetClass: 1–32 chars, label?: ≤120 chars }` | `void` |
| `watchlist.remove` | mutation | **protected** | `{ symbol }` | `void` |

`WatchlistItem` is `{ id, userId, symbol, assetClass, label, createdAt }`.

`watchlist.add` is an **upsert** against the `(userId, symbol)` unique index, so re-adding a symbol
updates its `assetClass` and `label` instead of failing. Both mutations return `undefined`, not the
affected row.

## `portfolio` — protected

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `portfolio.list` | query | **protected** | — | `PortfolioPosition[]` |
| `portfolio.overview` | query | **protected** | — | `{ positions, refreshedAt, fxAsOf }` |
| `portfolio.add` | mutation | **protected** | see below | `void` |

`PortfolioPosition` is `{ id, userId, symbol, assetClass, quantity, costBasis, currency, openedAt,
createdAt, updatedAt }`. **`quantity` and `costBasis` are strings, not numbers.** MySQL `decimal`,
PostgreSQL `numeric`, and SQLite `text` all surface as strings, and keeping them that way end to end
preserves exact decimals instead of rounding them through a float. The same applies to `alerts`'
`threshold`.

`portfolio.add` takes:

```ts
{ symbol: symbolInput,
  assetClass: z.string().min(1).max(32),
  quantity: z.string().regex(/^\d+(\.\d+)?$/),
  costBasis: z.string().regex(/^\d+(\.\d+)?$/),
  currency: z.string().length(3).optional(),  // accepted, but the traded currency wins
  openedAt: z.coerce.date() }
```

The `currency` field is accepted for compatibility and then **ignored whenever a quote is available**.
The cost basis is denominated in whatever the instrument actually trades in, so the resolver resolves
the currency from `getQuote(symbol)` and only falls back to the client's value. A client that sent
`"USD"` for every position — including IDR-denominated ones — is exactly what this fixes. If neither
source yields a currency the mutation throws `BAD_REQUEST` naming the symbol, and the position is not
saved.

`portfolio.overview` is the valuation. It fetches **one** FX rate table for the whole run so every
position converts against the same snapshot rather than a per-position race, and returns each stored
row spread with:

```ts
{ quote, valueCurrency, marketValue, costValue, costValueOriginal,
  unrealizedPnl, unrealizedPnlPercent, unavailable }
```

Everything is expressed in the instrument's own trading currency; the client converts once more for
display if the reader asked for a different one. `costValueOriginal` is the cost as it was actually
entered, kept for the audit trail. Two failure modes are marked rather than guessed:

- A position whose quote failed returns `unavailable: "Price unavailable on this refresh"` with
  `quote: null` and `marketValue: null`.
- A position that could not be converted returns
  ``unavailable: `No ${position.currency}/${valueCurrency} rate on this refresh` `` with
  `costValue: null` and both P&L fields `null`.

`fxAsOf` is the FX provider's own as-of time, or `null` when FX was unavailable.

## `alerts` — protected

| Procedure | Kind | Access | Input | Returns |
| --- | --- | --- | --- | --- |
| `alerts.list` | query | **protected** | — | `PriceAlert[]` |
| `alerts.add` | mutation | **protected** | `{ symbol, direction: "above" \| "below", threshold: decimal string }` | `void` |

`PriceAlert` is `{ id, userId, symbol, direction, threshold, isActive, scheduleCronTaskUid,
lastTriggeredAt, createdAt, updatedAt }`. `isActive` is a number (1/0), not a boolean, because the
three SQL dialects disagree about booleans.

Alerts are evaluated by the scheduled refresh endpoint below, not by any tRPC procedure.

## Procedures the API does not have

Worth stating explicitly, because the underlying functions exist and it is easy to assume the router
exposes them:

- **No `portfolio.remove` and no `alerts.remove`.** `removePosition` and `removePriceAlert` are
  implemented and exported from `server/db/index.ts` but are not wired into `appRouter`.
  `watchlist.remove` is the only delete procedure in the API.
- **No admin procedures**, as noted above.
- Five procedures are real, typed, and callable but currently have no client call site:
  `market.quote`, `narrative.hype`, `narrative.cryptoGlobal`, `portfolio.list`, and `system.health`.
  (`portfolio.overview` supersedes `portfolio.list` in the UI.)

---

# REST: scheduled cache refresh

The one non-tRPC route on the server.

```
POST /api/scheduled/refresh-market-cache
```

Registered as a plain Express handler in `server/_core/index.ts` and implemented in
`server/scheduledRefresh.ts`. It is registered **before** the `/api/trpc` middlewares, so it is not
covered by the per-IP rate limit or the batch cap — its only protection is the shared secret.

## Authentication

Guarded by a shared secret rather than a user session, because the caller is a cron job, not a person.
Set `CRON_SECRET` and send it either way:

```bash
curl -X POST https://your-host/api/scheduled/refresh-market-cache \
  -H "Authorization: Bearer $CRON_SECRET"

# or
curl -X POST https://your-host/api/scheduled/refresh-market-cache \
  -H "X-Cron-Secret: $CRON_SECRET"
```

`Authorization: Bearer` takes precedence; `X-Cron-Secret` is the fallback. Both the provided value and
the configured secret are SHA-256 hashed to a fixed 32 bytes before `timingSafeEqual`, which keeps the
comparison constant-time regardless of length. The hashing replaced a length pre-check that compared
UTF-16 code units while `timingSafeEqual` compares UTF-8 bytes, so a header containing any character
above U+007F could pass the check and then throw `ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH` — which fell
into the 500 handler and returned a stack trace to an unauthenticated caller.

**With `CRON_SECRET` unset the endpoint is disabled outright**, not left open. The 403 body
distinguishes the two cases so an operator can tell a misconfiguration from a wrong secret:

```json
{ "error": "A valid cron secret is required." }
```

```json
{ "error": "This endpoint is disabled because CRON_SECRET is not configured." }
```

The authorisation check runs *outside* the handler's `try` block, deliberately, so a rejection can
never be reinterpreted by the 500 handler below it.

## What it does

Three things, in order:

1. Warms the provider cache by calling `getDashboardSnapshot()`.
2. Evaluates every active price alert. For each, it fetches a fresh `getQuote(alert.symbol)` and
   triggers when `direction === "above" && price >= threshold`, or otherwise when
   `price <= threshold`. A triggered alert is stamped via `markAlertTriggered(alert.id)`. Each alert
   is evaluated inside its own `try`/`catch`, so one failure logs
   `[Market Refresh] Alert <id> could not be evaluated` and the run continues.
3. Prunes expired cache rows, best-effort. Expired rows are never read but still occupy the cache
   table, and on SQLite that means the local database file only ever grows. A prune failure logs a
   warning rather than failing the request.

With no database connection, `listActiveAlerts` returns `[]` and both `markAlertTriggered` and
`pruneExpiredCache` are no-ops, so the endpoint still succeeds as a cache warmer.

## Response

Success — HTTP 200:

```json
{
  "ok": true,
  "refreshedAt": "2026-08-30T04:00:03.118Z",
  "triggeredAlertIds": [7, 12],
  "alertsEvaluated": 19,
  "degraded": ["news: News providers unavailable on this refresh"],
  "elapsedMs": 4213
}
```

`degraded` is the point of the response. It is built from the dashboard snapshot's own `unavailable`
map, formatted `"<key>: <message>"`, with the keys being `quotes`, `fx`, and `news`. Returning it lets
a monitor alert on **partial** success instead of trusting a bare `ok: true`. An empty array means all
three legs answered.

Failure — HTTP 500:

```json
{ "error": "…", "timestamp": "2026-08-30T04:00:07.902Z" }
```

The stack is logged server-side and never returned, because it leaks absolute filesystem paths.

Every run also logs a one-line summary at info level with the elapsed time, alerts evaluated, alerts
triggered, and the degraded list when it is non-empty.

---

# Notes for client authors

**Query defaults.** `client/src/main.tsx` configures react-query with `staleTime: 60_000`,
`refetchOnWindowFocus: false`, `refetchOnReconnect: true`, `retry: 1`, and exponential backoff capped
at 8 s. This is a quota decision, not a preference: each page chooses a `refetchInterval` matched to
its provider's cache TTL, and a refetch on every tab switch was defeating those choices and spending
free-tier quota re-fetching data the server was about to serve from cache anyway. Sixty seconds of
staleness is longer than the shortest server TTL (the order book, at 30 seconds) but sits far inside
the rest.

**Server-side caching and deduplication.** Every provider call goes through `cached()` in
`server/cache.ts`, which deduplicates concurrent identical requests in memory as well as by TTL. A
dashboard that fans out to the same symbol from several panels issues one upstream request, not
several. A cache-table *write* failure is swallowed and the freshly fetched value is still returned —
a rejecting write used to surface to the reader as "the provider did not respond", which sent every
investigation in the wrong direction. Set `FINLENS_DEBUG_CACHE=1` to trace every hit, in-flight join,
and upstream latency per key.

**Unmatched paths return HTML.** Both the development and production handlers end with an
`app.use("*")` catch-all that serves the SPA's `index.html`. A typo'd API path that is neither
`/api/trpc/*` nor the cron route therefore returns **200 with HTML**, not a 404. If a request that
should be JSON comes back as a page, check the path before anything else.
