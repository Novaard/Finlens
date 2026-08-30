# Data providers and the cache

Every number FinLens shows comes from one of the upstream sources described here. This document covers all of them — what each one supplies, whether it needs a key, what its limits are, and what happens when it fails — plus the shared HTTP layer they all sit behind and the `cached()` wrapper that fronts them. It is written for someone who has just cloned the repository: the hard-won details (Yahoo's cookie+crumb handshake, its dead `quoteSummary` statement modules, the CDATA rule in the RSS parser, the browser User-Agent requirement, the merged FX chain) are called out where they belong rather than left to be rediscovered. For the shorter Indonesian-language overview aimed at readers rather than maintainers, see [`docs/free-data-sources.md`](free-data-sources.md).

Two rules from [`CLAUDE.md`](../CLAUDE.md) shape everything below. **Free sources only** — free-tier APIs with keys are acceptable, paid plans are not. And **no synthetic market data** — every figure comes from a provider response or a deterministic computation over one, carries a visible as-of time, and renders as an explicit unavailable state when the provider fails. Nothing is substituted, zeroed, or estimated to fill a hole.

## Where provider code lives

`server/providers/` holds thirteen source modules plus one test file. There is no barrel/index — consumers import each module by path (`./providers/fx`, `./providers/sec`, and so on).

| File | Upstream |
| --- | --- |
| `http.ts` | none — the shared outbound HTTP layer |
| `yahooBatch.ts` | Yahoo Finance spark and predefined-screener endpoints |
| `yahooFundamentals.ts` | Yahoo Finance `quoteSummary` |
| `yahooTimeseries.ts` | Yahoo Finance `fundamentals-timeseries` |
| `sec.ts` | SEC EDGAR |
| `fx.ts` | Frankfurter, open.er-api.com, ExchangeRate-API |
| `rss.ts` | none — the feed parser |
| `news.ts` | 84 publisher and institution RSS feeds |
| `worldBank.ts` | World Bank Open Data |
| `narrative.ts` | CoinGecko |
| `sentiment.ts` | Alternative.me, plus one purely computed gauge |
| `onchain.ts` | Blockchain.com |
| `orderBook.ts` | Indodax |
| `rss.test.ts` | the only test file in the directory |

Three providers are **not** in this directory. Alpha Vantage, FRED, and NewsAPI are written inline in `server/marketData.ts`, each guarded by its `ENV` key. So is the Yahoo chart endpoint. That matters for one reason: `marketData.ts` declares its *own* copy of the browser User-Agent constant and its own `jsonRequest` / `textRequest` pair (`server/marketData.ts:88-117`) rather than importing from `providers/http.ts`. The two are close but not identical: `http.ts` names the failing host in its error message and `marketData.ts` does not, the `marketData.ts` pair hard-codes its 12-second timeout with no per-call override, and its `textRequest` sends no `Accept` header at all. If you are chasing a header or timeout question, check which of the two wrappers the call actually goes through.

## The shared HTTP layer

`server/providers/http.ts` is small and worth reading in full. It exports `BROWSER_USER_AGENT`, `SEC_USER_AGENT`, `fetchJson`, `fetchText`, `firstSuccessful`, and `settledValues`.

### The browser User-Agent is not optional

Several free providers reject requests that do not look like a browser, and Yahoo Finance is the extreme case: with no `User-Agent` header it answers `429 Edge: Too Many Requests` to *every* endpoint, from the first request, regardless of volume. The failure looks exactly like a rate limit and is not one, and it silently blanks every price surface in the app. Every request through `http.ts` therefore sends:

```
User-Agent:      Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36
Accept-Language: en-US,en;q=0.9
Accept:          application/json                                (fetchJson)
Accept:          application/xml, text/xml, text/plain, */*      (fetchText)
```

Caller-supplied headers are spread last, so they override these defaults.

SEC is the exception that proves the rule: it wants a *descriptive* User-Agent carrying a contact address and answers `403` without one ([SEC webmaster FAQ](https://www.sec.gov/os/webmaster-faq#developers)). `SEC_USER_AGENT` supplies `FinLens Market Intelligence (contact: ideolatechnology@gmail.com)`, and `sec.ts` passes it explicitly on both of its endpoints.

### Timeouts, and what they actually cover

The default timeout is 12 seconds, overridable per call via `timeoutMs`. Be precise about what it bounds: the `AbortController` timer is cleared in the `finally` of the internal `request()` function, which returns as soon as the `Response` object exists. `response.json()` and `response.text()` are then awaited with no deadline. **The timeout covers reaching the response headers, not downloading the body.** A provider that streams a body very slowly is not timed out.

### Error messages

A non-2xx response throws `Upstream request failed (<status>) for <host>`. Only the host is included, never the full URL — several providers carry the API key in the query string, and this keeps keys out of logs and error surfaces.

### Composition helpers

`firstSuccessful(attempts)` runs labelled attempts in order, returns the first that resolves along with its label, logs each failure as a warning, and rethrows the *last* error if every attempt fails, so the caller sees a real reason rather than a generic one. It is used in exactly one place: the FX chain in `fx.ts`.

`settledValues(promises)` wraps `Promise.allSettled` and drops rejected legs. This is the mechanism behind the whole degradation policy — one dead provider takes out its own panel rather than blanking a page. It is used by `yahooBatch.ts` (chunked screener quotes), `news.ts` (per-feed reads), `marketData.ts`, and `analysisService.ts`.

## Source reference

| Source | Key | Known limits | Used for |
| --- | --- | --- | --- |
| Yahoo Finance — chart | none | browser UA required | Candles, and the quote `meta` block |
| Yahoo Finance — spark | none | max 20 symbols per request | Batch quotes for screener and watchboard |
| Yahoo Finance — predefined screener | none | max 250 rows per screen | Eight saved screens with valuation fields |
| Yahoo Finance — search | none | — | Instrument autocomplete |
| Yahoo Finance — quoteSummary | none, but needs cookie+crumb | 401 without a valid crumb | Global company profile, ratios, income statement |
| Yahoo Finance — fundamentals-timeseries | none, no crumb | — | Balance sheet and cash flow, all markets |
| SEC EDGAR | none | SEC asks for ≤10 requests/second | US 10-K/10-Q financials from XBRL facts |
| Alpha Vantage | `ALPHA_VANTAGE_API_KEY` | 25 requests/day on the free tier | Last-resort fundamentals, earnings, IDX daily bars |
| FRED | `FRED_API_KEY` | — | US macro series, release calendar |
| World Bank | none | no quota | Annual cross-country macro indicators |
| Frankfurter (ECB) | none | no quota, ~30 currencies | Primary FX rates |
| open.er-api.com | none | ~160 currencies, daily updates | FX fallback, and the gap-filler for Frankfurter |
| ExchangeRate-API v6 | `EXCHANGERATE_API_KEY` | — | Last FX fallback |
| 84 RSS feeds | none | per-request feed cap of 26 | The news network |
| NewsAPI | `NEWS_API_KEY` | Developer plan: 100 req/day, 24h delay, **development use only** | Optional extra news leg |
| CoinGecko | optional `COINGECKO_API_KEY` | key only raises the rate limit | Category taxonomy, trending, global stats, spot prices |
| Alternative.me | none | — | Crypto Fear & Greed Index |
| Blockchain.com | none | — | Bitcoin chain statistics, mempool whale sample |
| Indodax | none | — | Crypto level-2 depth and IDR tickers |

### Yahoo Finance

Yahoo is the backbone: prices, candles, search, screens, and global fundamentals. It is also the most fragile relationship in the system, because Yahoo has progressively closed endpoints that used to be open. Three quirks are load-bearing.

**`/v7/finance/quote` is gone for anonymous clients** — it now answers 401. The quote path therefore reads the `meta` block of `/v8/finance/chart` instead (`server/marketData.ts:119-192`). Because that endpoint carries no `previousClose`, and because its `chartPreviousClose` is the close *before the requested range began*, the prior session is derived from the series itself: the second-to-last valid close, with `chartPreviousClose` only as a fallback. The same reasoning appears in `yahooBatch.ts:80-82`. `yahooRequest` in `marketData.ts` tries `query1` and falls back to `query2` on any failure.

**Batch quotes come from `/v7/finance/spark`** (`server/providers/yahooBatch.ts`). `/v8/finance/chart` handles one symbol per request, which is far too slow for a screener over hundreds of instruments; spark still serves batches and carries the full `meta` block plus a short close series. Yahoo rejects requests above 20 symbols, so `fetchBatchQuotes` chunks the list into groups of 20 and issues them in parallel through `settledValues`. A failed chunk is dropped rather than fatal — callers compare the returned length against the requested count to report partial coverage. A quote with no derivable price is dropped rather than emitted with nulls, and `rangePercentile` stays null unless both 52-week bounds exist and the high exceeds the low.

The predefined screener at `/v1/finance/screener/predefined/saved` (count capped at 250, 15s timeout) carries fields spark does not: market cap, trailing and forward P/E, price-to-book, EPS, 50- and 200-day averages, and three-month average volume. Eight screens are declared in `PREDEFINED_SCREENS`, each with an Indonesian and English label: `day_gainers`, `day_losers`, `most_actives`, `growth_technology_stocks`, `undervalued_growth_stocks`, `undervalued_large_caps`, `aggressive_small_caps`, `most_shorted_stocks`. The call throws when the response contains no `quotes` array.

#### The cookie + crumb handshake

`quoteSummary` rejects anonymous requests with `401 Invalid Crumb`. Access requires a two-step handshake, implemented in `createSession()` at `server/providers/yahooFundamentals.ts:38-58`:

1. `GET https://fc.yahoo.com` with `redirect: "manual"`, and harvest `Set-Cookie`. That host issues a cookie even on a 404, which is the cheapest way to obtain a session without loading a full page.
2. `GET https://query1.finance.yahoo.com/v1/test/getcrumb` with that cookie.
3. Send both — `Cookie:` header and `&crumb=` query parameter — on every `quoteSummary` request.

The crumb is validated before use. A response that is not ok, is empty, is longer than 40 characters, or contains a `<` is rejected: a valid crumb is a short opaque token, and an HTML error page is not one. Silently accepting an error page as a crumb produces a confusing 401 on the *next* call instead of a clear failure here.

The session is memoised in a module-level promise with a one-hour TTL, and is rebuilt once automatically when `quoteSummary` answers 401 or 403 — treated as an aged-out crumb rather than as an unknown symbol. A failed `createSession` clears the memo so the next caller gets a fresh attempt rather than a cached failure.

One caveat worth knowing before you debug a hang: the two handshake fetches use bare `fetch` with **no abort signal at all**. Only the `quoteSummary` request itself carries one (`AbortSignal.timeout(15_000)`). None of the three go through `http.ts`, so a hung Yahoo handshake has no deadline.

#### quoteSummary's dead statement modules, and the timeseries replacement

`MODULES` requests nine modules: `assetProfile`, `summaryDetail`, `financialData`, `defaultKeyStatistics`, `incomeStatementHistory`, `balanceSheetHistory`, `cashflowStatementHistory`, `earningsTrend`, and `price`. (`price` is there solely because it is the only module carrying a display name; `assetProfile` has none.)

Two of those are dead. `incomeStatementHistory` still answers, but `balanceSheetHistory` and `cashflowStatementHistory` return empty arrays for every symbol tested. The visible symptom was BBCA.JK showing a market cap and a P/E but no assets, no cash flow, and therefore no leverage, liquidity, or cash-conversion metrics at all. They are still requested — they cost nothing extra and may come back — so **the module list alone is misleading about where balance-sheet data comes from.** It comes from a different endpoint.

That endpoint is `fundamentals-timeseries` (`server/providers/yahooTimeseries.ts`):

```
https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{symbol}
  ?symbol={symbol}&type={series}&merge=false&period1=473385600&period2={now}
```

It needs no key and no crumb, and covers every market Yahoo lists. `type` is a comma-joined list of 24 series names, each prefixed `annual` or `quarterly` — `TotalRevenue`, `TotalLiabilitiesNetMinorityInterest`, `StockholdersEquity`, `ReconciledDepreciation`, `OrdinarySharesNumber`, and so on, mapped from FinLens field names in the `FIELDS` record. `period1` is the Unix timestamp for 1985, early enough to mean "everything" for any listed company while avoiding a hard-coded recent date that would go stale.

Each line item arrives as its own series, which has a useful consequence: a line a particular issuer does not report simply comes back empty rather than breaking the request. **An empty series is meaningful, not a failure.** A bank files no classified balance sheet, so `annualCurrentAssets` is absent for BBCA.JK because the concept does not apply, not because Yahoo is withholding it. Periods are keyed by `asOfDate` so line items reported on different dates land in the right period; only periods carrying at least one value are emitted; the result is sorted newest first.

`fetchYahooFundamentals` then **merges the two sources** period by period in `mergeStatements`. `quoteSummary` wins wherever it has a value, because that is the same figure the Yahoo website shows; the timeseries fills everything else, which in practice is the entire balance sheet and cash flow statement. Periods present in only one source are kept. A timeseries failure is swallowed to an empty array rather than failing the whole fundamentals lookup.

Capital expenditure is signed differently in the two paths and both are handled explicitly. In the `quoteSummary` path Yahoo reports capex negative, so free cash flow is `operatingCashFlow + capitalExpenditures`. In the merge path it is `operatingCashFlow - Math.abs(capex)`, and only when Yahoo did not publish `FreeCashFlow` directly. Total debt in the `quoteSummary` path is short-term plus long-term wherever either leg is present, because long-term debt alone understates leverage for any issuer that funds itself on the short end — most banks and most retailers. It stays null only when both legs are missing.

Yahoo wraps most numbers as `{ raw, fmt }`. Only `raw` is treated as trustworthy; `fmt` is never parsed.

#### Percent units are fixed at the provider boundary

`toPercent` multiplies Yahoo's fractions by 100 for `profitMargin`, `operatingMargin`, `returnOnEquity`, `returnOnAssets`, `revenueGrowth`, `earningsGrowth`, and `dividendYield`, so every downstream consumer can rely on one unit. This is not stylistic. Guessing the unit further downstream from the magnitude is what turned Apple's 165% return on equity into "1.65%". The same rule holds in `deriveRatios` in `sec.ts`: margins and returns come back as percentages so that every provider path agrees. `debtToEquity` is the deliberate exception — it stays a ratio (1.5x, not 150%).

#### Failure mode

`fetchYahooFundamentals` returns **`null`, not an error**, when Yahoo has no fundamental coverage: a 404, an empty result array, or a payload with no sector, no statements, and no market cap. That is the normal case for indices, FX pairs, futures, and many ETFs, so callers fall through without treating it as a failure. Any other non-ok status throws.

### SEC EDGAR

`server/providers/sec.ts` reads two keyless endpoints, both with a 30-second timeout and the SEC User-Agent:

- `https://www.sec.gov/files/company_tickers.json` — the ticker directory
- `https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json` — XBRL company facts

SEC is preferred over Alpha Vantage for US issuers because it *is* the filing, and it has no daily quota where Alpha Vantage's free tier allows 25 requests per day. SEC asks for no more than 10 requests per second.

The ticker directory (~800 KB, ~10k companies) is held in a module-level promise for the process lifetime: it changes at most daily and every lookup needs it. A failed load clears the promise so the next caller gets a fresh attempt rather than a cached failure. `resolveCik` short-circuits before any network call for symbols SEC cannot cover — anything containing `.`, `=`, `^`, or `-USD` returns null immediately, since SEC covers US registrants only and an exchange-suffixed symbol never matches. CIKs are zero-padded to ten digits for the `data.sec.gov` path.

Two quirks in the XBRL data yield wrong numbers if you do not handle them.

**Concept aliases.** Filers pick different XBRL tags for the same line item — a retailer reports `Revenues` where a software company reports `RevenueFromContractWithCustomerExcludingAssessedTax`. `CONCEPTS` lists aliases for twelve concepts, and `conceptFacts` merges facts from *every* alias tag rather than taking the first one present. That is the important part: filers migrate tags over time. NVIDIA reported revenue under one tag until FY2022 and under another since, so taking the first tag that happened to exist would have pinned that company to 2022 figures presented as current. The merge is unit-guarded — only tags sharing a unit are merged, so a per-share figure (`USD/shares`) can never be mixed into a monetary (`USD`) series. (Note that the docblock directly above `CONCEPTS` still says "the first tag present on a company wins". That comment is stale; `conceptFacts` below it is the actual behaviour.)

**Restatements.** A single period appears many times across filings — an original 10-K plus later comparatives — so `selectFacts` keeps one value per period end, preferring the most recently *filed*.

Revenue is the spine of a period: one without revenue is not treated as a usable statement. Annual periods are limited to the last five 10-K ends, quarterly to the last eight 10-Q ends, newest first. `sourceAsOf` is the newest `filed` date across every extracted fact — an as-of drawn from the data, not from the time of the fetch.

`fetchSecFundamentals` returns null for any symbol SEC does not cover, and also when neither annual nor quarterly periods could be built.

`deriveRatios` accepts `undefined`/`null` and returns an all-null `NO_RATIOS` object, because a company can legitimately have no annual period yet — the code names ticker XOM, which now resolves to a holding company with only quarterly filings. Such a company must render as "not available", never crash the page. Every ratio requires a non-zero denominator, and debt-to-equity additionally guards against non-positive equity by passing null as the denominator.

### The fundamentals chain

The three fundamentals sources are assembled in `getFundamentals` (`server/marketData.ts:349-384`), not in `providers/`:

1. **SEC EDGAR** — tried first. Failures are caught to null and logged.
2. **Yahoo `quoteSummary` + timeseries** — also caught to null and logged. Yahoo covers every market it lists, so it carries non-US issuers entirely and fills the profile fields SEC does not publish (sector, industry, beta, market cap, analyst target).
3. **Alpha Vantage** — consulted only when both returned nothing.

Only if all three come back empty does the call throw, with a message naming all three and explaining that indices, currency pairs, and futures have no company financials by nature. When SEC has data but no annual period, the newest quarterly period is used and flagged, rather than showing an empty panel.

### Alpha Vantage, FRED, NewsAPI

All three are inline in `server/marketData.ts` and all three are guarded by their `ENV` key. Alpha Vantage and NewsAPI each sit behind a keyless primary — SEC and Yahoo for fundamentals, the syndicated feeds for news. FRED has none: without its key the macro panel and the economic calendar report unavailable.

**Alpha Vantage** (`ALPHA_VANTAGE_API_KEY`, 25 requests/day free) is used for `GLOBAL_QUOTE` and `TIME_SERIES_DAILY` (an IDX-specific attempt before falling through to Yahoo), `OVERVIEW`, `INCOME_STATEMENT`, `BALANCE_SHEET`, `CASH_FLOW`, `EARNINGS`, and `EARNINGS_CALENDAR`. The daily quota is why it is last in the fundamentals chain.

**FRED** (`FRED_API_KEY`) supplies five US macro series — `CPIAUCSL`, `UNRATE` and `FEDFUNDS` monthly, `DGS10` and `T10Y2Y` daily — via `series/observations`, plus a release calendar via `releases/dates`. `getFredObservations` throws when the key is absent, so the macro panel reports unavailable rather than showing a partial or invented snapshot.

**NewsAPI** (`NEWS_API_KEY`) is an optional extra leg on top of the syndicated feeds. `getNewsApiArticles` returns an empty array when the key is absent and catches its own errors to an empty array, so the 84 keyless feeds remain the dependable baseline. FinLens previously depended on NewsAPI entirely; its Developer plan is licensed for development and testing only (100 requests/day, 24-hour article delay) and forbids production use, which is what motivated the RSS network.

### World Bank

`https://api.worldbank.org/v2/country/{codes}/indicator/{id}?format=json&per_page=…&mrnev=1` — keyless, no quota, 20-second timeout. `mrnev=1` asks for the latest non-empty value per country, avoiding decades of history just to find the current reading.

World Bank exists because the macro view was FRED-only and therefore US-only: Indonesia, the home market, had no macro coverage at all. The trade-off is frequency — World Bank series are annual and publish with a lag, describing structural conditions rather than the current month. Both FRED and World Bank are surfaced, clearly labelled.

Six indicators are tracked across ten entities (IDN, USA, CHN, JPN, IND, DEU, GBR, SGP, EUU, WLD — Indonesia first, and the declared order is preserved in the response so it stays first):

| Indicator | Series |
| --- | --- |
| GDP growth | `NY.GDP.MKTP.KD.ZG` |
| Inflation | `FP.CPI.TOTL.ZG` |
| Unemployment rate | `SL.UEM.TOTL.ZS` |
| GDP per capita | `NY.GDP.PCAP.CD` |
| Current account balance | `BN.CAB.XOKA.GD.ZS` |
| Real interest rate | `FR.INR.RINR` |

Each carries a bilingual label and description and a `higherIsBetter` flag, explicitly documented as tone only, never advice.

`fetchGlobalMacro` fetches all six in parallel with `Promise.allSettled` and reports any failed or empty indicator **by name** in an `unavailable` array rather than dropping it silently, so a partial snapshot is visibly partial. It throws only when every indicator returned nothing.

### The FX chain

`server/providers/fx.ts` tries three providers in a fixed order via `firstSuccessful`:

1. **Frankfurter** — `https://api.frankfurter.dev/v1/latest?base=` — ECB reference rates, no key, no quota, roughly thirty currencies.
2. **open.er-api.com** — `https://open.er-api.com/v6/latest/{base}` — no key, roughly 160 currencies, updated daily.
3. **ExchangeRate-API v6** — `https://v6.exchangerate-api.com/v6/{key}/latest/{base}` — only when `EXCHANGERATE_API_KEY` is configured.

The keyed provider is last precisely so FinLens works with an empty `.env`.

**The merge is the part that matters.** When Frankfurter wins, `fetchFxRates` makes a *second* call to open.er-api and merges the two. ECB rates are kept wherever one exists; only gaps are filled from the wider provider, so no rate is ever silently replaced by a less authoritative one. Without this, a reader in Riyadh, Ho Chi Minh City, or Buenos Aires gets no rate at all. When the merge actually fills something, the reported source names the count:

```
Frankfurter (ECB reference rates) + open.er-api.com for N currencies the ECB does not publish
```

If the second call fails or fills nothing, the ECB-only result is returned unchanged.

Two smaller details. Frankfurter omits the base currency from its own rates map, so `fx.ts` injects the identity rate (`{ [base]: 1, ...payload.rates }`) and consumers never have to special-case it; the other two providers' maps are used as-is. And `FxRates.updatedAt` carries the **provider's** as-of time, not the fetch time — Frankfurter's `date` (midnight UTC), the other two's `time_last_update_utc` — falling back to `new Date()` only if the provider omitted the field. `nextUpdateAt` is populated only where the provider publishes one; Frankfurter does not, so it is null there.

### The news network

Two modules: `rss.ts` parses, `news.ts` decides what to read and merges the results.

#### The parser, and the CDATA rule

`rss.ts` is a hand-written RSS 2.0 / Atom extractor with no XML dependency, pulling title, link, `publishedAt`, summary, and publisher. A malformed entry is skipped rather than failing the whole feed.

**`unwrapCdata` must run before any tag stripping.** `<![CDATA[Some headline]]>` contains no `>`, so it matches the tag pattern `<[^>]*>` in its entirety — stripping first deletes the headline along with its wrapper, leaving an empty title, which made `parseFeed` drop the entry for having no title. According to the comment in `rss.ts` and the regression test that now guards it, this silently emptied 23 of the 84 registered feeds, including every Indonesian source. The 84 total is independently verifiable from `FEEDS.length`; the 23 figure is what the source records.

`stripTags` then runs the tag pass **twice**, with entity decoding in between, because a feed that escaped its HTML (`&lt;p&gt;`) only reveals those tags after the entities are decoded. Without the second pass, tags reach the news card. Inside `decodeEntities`, `&amp;` is decoded last so that `&amp;lt;` does not turn into `<`.

`parseFeed` handles both element-text links (RSS) and attribute links (Atom `<link href="…"/>`), and accepts `pubDate`, `published`, `updated`, or `dc:date` as the timestamp. An entry with no title, no link, or no parseable date is dropped — no blank cards. A feed entry's own `<source>` element wins over the caller's publisher fallback, because RSS `<source>` names the originating publication when a feed aggregates several. Summaries are truncated to 600 characters and set to null when identical to the title.

#### The feed registry

`news.ts` registers exactly **84 keyless feeds**, 84 distinct publishers: 65 in English and 19 across ten other languages (6 Indonesian, 3 Spanish, 2 Portuguese, 2 Italian, and one each of German, French, Dutch, Swedish, Norwegian, and Polish). The list is grouped by region and role — global market wire (CNBC, Yahoo Finance, MarketWatch, Nasdaq, Seeking Alpha, FT, The Economist, Investing.com); central banks and public agencies (Fed, ECB, BoE, BoJ, RBA, BoC, SNB, Riksbank, SEC, BLS, BEA, EIA); Indonesia (Kontan, CNBC Indonesia, detikFinance, Antara, Tempo, Katadata); Asia-Pacific; Europe; Americas; Middle East and Africa; and asset-class feeds for crypto, commodities, and FX.

Every URL in the file was fetched and parsed before being listed; feeds returning 403/404 or no items were dropped rather than shipped dead. Google News RSS is deliberately excluded because its terms restrict it to personal feed readers rather than application use.

Two markets in the catalogue have no reachable free local feed — **South Korea and Taiwan** — and are named in `MARKETS_WITHOUT_LOCAL_FEED`. That list reaches the UI through the news coverage payload, so a reader from those markets is told why their local panel is thin instead of being shown nothing with no explanation.

#### Selection and merging

`selectFeeds` orders feeds local → global → regional when the reader named markets, and global → regional → local when they did not, then applies a default cap of 26. The ordering is the whole point: when the cap bites, it is always foreign coverage that gets dropped, never the reader's home market. A feed naming three or fewer markets counts as that market's own press; one naming more is regional coverage, useful but not allowed to crowd out the local press it sits alongside.

`fetchSyndicatedNews` reads the selected feeds in parallel through `settledValues` and reports both `selected` (how many feeds were chosen) and `answered` (how many actually returned at least one article). The UI surfaces `answered`, because reporting `selected` meant the figure never moved even when every source was down — precisely when a reader needs to know.

`dedupeAndSort` deduplicates on both a canonicalised URL and a normalised headline, and sorts newest-first *before* deduplicating so the surviving copy is the one with the most recent timestamp rather than whichever feed answered first. Title dedupe only applies above 12 characters. `canonicalUrl` strips the hash, the query string, a leading `www.`, and a trailing slash, because several publishers emit the same story repeatedly with different campaign parameters — one Tempo tender notice appeared seven times in a twenty-item feed.

Each article carries a `feed` provenance block (id, markets, assets, language) so downstream relevance filtering knows that an article from a markets-only feed is financial by construction, even when its headline is in a language the keyword filter does not read.

`news.ts` also exports `fetchSymbolNews`, which reads Yahoo's per-symbol syndication feed and swallows every error into an empty array. It is currently exported but has no call site outside `providers/` — do not assume it is part of the live news path. The same is true of `MARKETS_WITH_LOCAL_FEED`.

### CoinGecko

`server/providers/narrative.ts` uses four endpoints, all working without a key. When `COINGECKO_API_KEY` is set it is sent as an `x-cg-demo-api-key` header, which only raises the rate limit.

| Endpoint | Timeout | Purpose |
| --- | --- | --- |
| `/api/v3/coins/categories` | 20s | Narrative rotation |
| `/api/v3/search/trending` | 15s | Attention / hype snapshot |
| `/api/v3/global` | 15s | Total market cap, dominance |
| `/api/v3/simple/price` | 15s | Spot USD prices for the arbitrage comparison |

Narrative rotation exists because crypto is the one market with a free structured taxonomy of *themes*. There is no equivalent free taxonomy for equities, so equity sector rotation is computed separately from sector ETF performance in `server/analysisService.ts`.

`fetchNarrativeRotation` drops categories with no measured 24-hour move, then applies a $50M market-cap floor before ranking, because a micro-cap theme can post a huge percentage move on trivial flow and would otherwise dominate the list. The method string reports both how many categories were evaluated and how many met the floor. It throws when CoinGecko returns no categories.

`fetchCryptoSpotUsd` maps only six hardcoded symbols to CoinGecko ids (BTC, ETH, SOL, XRP, BNB, DOGE) — exactly the assets the Indodax arbitrage comparison needs — and returns `{}` when none resolve.

### Alternative.me, and the equity gauge

`server/providers/sentiment.ts` holds two deliberately distinct things, and the difference matters.

The **crypto Fear & Greed Index** from `https://api.alternative.me/fng/?limit={days}` (15s, keyless) is a published third-party index with its own methodology, reported verbatim. It throws if no readings parse.

`computeEquitySentiment` is **FinLens's own gauge** and makes no network call at all — it is pure computation over inputs the app already has. It averages four components normalised to 0..100: breadth (advancing share), inverted VIX (12 reads as calm, 40 as panic, clamped rather than extrapolated), the share trading above its own 50-day average, and median one-month momentum (±10% maps to the full range). A component with no data is **excluded**, not defaulted to neutral, which would quietly drag the score toward 50; `evaluated` reports how many actually contributed, and the score is null when none did. It is labelled as FinLens's own, with a caveat naming the CNN Fear & Greed Index explicitly, because CNN blocks automated access and nobody should mistake this for that published index.

### Blockchain.com

`server/providers/onchain.ts` covers **Bitcoin only**, from two keyless public endpoints: `https://api.blockchain.info/stats` (15s) for chain statistics, and `https://blockchain.info/unconfirmed-transactions?format=json` (20s) for whale-scale transfers. Ethereum and other chains need an API key (Etherscan and equivalents), and wallet-to-entity attribution is a commercial product (Arkham, Nansen, Chainalysis) — so FinLens reports *what moved*, never *who moved it*.

The whale feed is a live mempool sample, not a historical database: it changes every call and is not exhaustive. Transfers below the threshold (default 10 BTC) are excluded, the top 25 by size are returned, and each carries a `looksLikeConsolidation` flag set when inputs ≥ 5 and outputs ≤ 2, the classic wallet-consolidation shape. The response ships a bilingual caveat stating plainly that a large transfer is not a trade — exchanges consolidate their own wallets constantly.

Satoshi conversion divides by `1e8` for both `total_btc_sent` and `totalbc`, and any non-finite provider field becomes null rather than zero. **One exception to the no-fabricated-zeros rule lives here:** `whaleSharePercent` is `0`, not null, when the sampled mempool is empty (`onchain.ts:145`). Every neighbouring case — order-book imbalance, Pearson correlation, sentiment component scores — returns null for an uncomputable ratio. Fix it if you touch this file; do not cite it as precedent.

### Indodax

`server/providers/orderBook.ts` provides real level-2 depth for **crypto only**, from Indodax's keyless public API: `https://indodax.com/api/depth/{pair}` (15s, 150 levels per side available) and `https://indodax.com/api/ticker/{pair}` (12s). No free feed provides an equity order book — exchanges sell that data — so FinLens ships no equity DOM view rather than a fabricated one.

`fetchOrderBook` throws when either side of the book comes back empty, computes `spreadPercent` against the mid, and returns `imbalancePercent` as null (not 0) when total resting quantity is zero. It ships a bilingual caveat that depth excludes hidden and iceberg liquidity and that orders can be withdrawn — depth is not a commitment.

`fetchArbitrage` compares Indodax IDR prices against global USD prices converted at the live FX rate, across six pairs (`btcidr`, `ethidr`, `solidr`, `xrpidr`, `bnbidr`, `dogeidr`). One unavailable pair yields a null `localPrice` rather than blanking the whole comparison. The response carries the formula and a caveat that the premium is not a tradeable edge: it excludes fees, withdrawal and network costs, spread, and transfer time, which together usually exceed it, and the two prices are captured seconds apart rather than simultaneously.

## As-of times

Every provider that returns a composite carries an explicit timestamp field, and where the provider publishes its own as-of, that is what gets reported rather than the fetch time.

| Type | Field | Meaning |
| --- | --- | --- |
| `BatchQuote` | `updatedAt` | Yahoo's `regularMarketTime` when present |
| `FxRates` | `updatedAt` | The FX provider's own as-of |
| `SecFundamentals` | `sourceAsOf` | Newest filing date across the extracted facts |
| `ChainStats` | `capturedAt` | Fetch time |
| `OrderBookSnapshot` | `capturedAt` | Fetch time |
| `WhaleActivity` | `capturedAt` | Fetch time |
| `NarrativeRotation` | `capturedAt` | Fetch time |
| `GlobalMacroSnapshot` | `updatedAt` | Fetch time (observations carry their own `year`) |
| `EquitySentiment` | `computedAt` | Computation time |

## The cache

`server/cache.ts` is a 59-line wrapper around the `provider_cache` table that gives every outbound provider call one TTL policy. Its entire public surface is one function:

```ts
cached<T>(key: string, provider: string, ttlMs: number, request: () => Promise<T>): Promise<T>
```

### How it works

**Read first.** `getCachedValue` returns the payload only when the row's `expiresAt` is still in the future — expiry is enforced in the SQL `WHERE` clause, not in JS. A miss is signalled by `undefined`.

**In-flight deduplication.** A module-level `Map<string, Promise<unknown>>` keyed by cache key. A second caller for the same key while a request is outstanding joins the existing promise instead of issuing a second upstream call. Without this, a dashboard that fans out to the same symbol from several panels issues several identical upstream requests before the first is written to the cache. The entry is removed in a `finally`, so it clears on both success and failure. The map is process-local: it is not shared across workers or restarts, only the database row is.

(A theoretical edge, currently unreachable: `inFlight.set(key, task)` runs *after* the async IIFE starts, so if `request()` ever threw *synchronously*, the `finally` would delete before the `set` and leave a permanently-rejected promise poisoning that key for the process lifetime. Every current caller either passes an `async` function or an arrow that immediately returns one — `() => fetchFxRates(base)`, `() => fetchGlobalMacro()` — so this cannot fire today.)

**The write is best-effort and cannot fail the read.** A cache-table write error used to reject *after* the provider had already answered, and surfaced to the reader as "the provider did not respond", which sent every investigation in the wrong direction. It is now caught, logged as a warning, and the fetched value is returned anyway.

**There is no negative caching.** A rejected request is never written to `provider_cache`, and the in-flight entry is removed on rejection, so the very next caller retries the failing provider immediately. There is no backoff, no failure TTL, and no circuit breaker anywhere in `cache.ts`. For the keyed providers with hard daily quotas — Alpha Vantage at 25 requests/day — this matters: a run of failures burns quota with no throttle. Treat it as a known characteristic, not a bug you have just found.

Set `FINLENS_DEBUG_CACHE=1` to trace every hit, join, and miss with upstream latency in milliseconds. This variable is read directly from `process.env` in `cache.ts` and is deliberately not declared in `server/_core/env.ts`.

### Storage

`setCachedValue` upserts on `cacheKey`, with a dialect-specific spelling — `ON DUPLICATE KEY UPDATE` for MySQL, `ON CONFLICT … DO UPDATE` for PostgreSQL and SQLite — writing `provider`, `payload`, `expiresAt = now + ttlMs`, and `updatedAt`. The table is `(id, cacheKey unique, provider, payload JSON, expiresAt, createdAt, updatedAt)` with an index on `expiresAt`.

Expired rows are never read, but they are only *deleted* by `pruneExpiredCache`, which runs from the CRON-guarded refresh endpoint (`server/scheduledRefresh.ts`) — not on a timer, and not by `cached()` itself. On SQLite that means the local database file only ever grows until a cron run happens.

One correction to the file itself: the docblock at the top of `cache.ts` still says that when `DATABASE_URL` is unset the storage helpers no-op and the wrapper becomes a transparent pass-through. That is no longer true. `server/db/connection.ts` defaults an unset `DATABASE_URL` to `file:./data/finlens.db` and self-creates the file, its directory, and the schema. The pass-through case now happens only when the connection genuinely *fails* — a bad connection string or an unwritable path — which `getConnection` logs and caches as `null` rather than throwing, deliberately, so a bad database string cannot take the app down.

### Cache keys carry a version, and you must bump it

Every cache key carries an explicit version segment — `fundamentals:v10:{symbol}`, `news:v11:{category}:{markets}:{assets}`, `yahoo:quote:v3:{symbol}`. **When the shape or the units of a cached payload change, bump the version.** Rows written under the old key then become unreachable instead of deserialising into a stale shape that no longer matches what the code expects. This is the mechanism that makes a change like "percentages are now normalised at the provider boundary" safe to deploy: without a bump, cached fractions would keep rendering as percentages for the remainder of the old TTL — up to twelve hours for fundamentals.

### TTLs

TTLs are declared per call site, never centrally. The current set:

| TTL | Keys |
| --- | --- |
| 30 s | `flow:orderbook:v2:{pair}` |
| 60 s | `flow:arbitrage:v2`, `yahoo:quote:v3:{symbol}` |
| 3 min | `yahoo:global-watch:v3`, `markets:profile:v1:{codes}`, `screener:universe:v1` |
| 5 min | `market:candles:v2:{symbol}:{range}:{interval}`, `onchain:overview:v2`, `screener:predefined:v1:{id}` |
| 15 min | `analysis:instrument:v2:…`, `sentiment:equity:v2`, `news:v11:…`, `fx:correlation:daily:6mo:v2` |
| 30 min | `analysis:correlation:v1:{symbols}`, `analysis:sector-rotation:v2`, `yahoo:search:v2:{query}` |
| 1 h | `sentiment:crypto-fng:v2`, `fx:rates:v2:{base}` |
| 6 h | `analysis:fundamental:v1:{symbol}`, `fred:macro:v2` |
| 12 h | `fundamentals:v10:{symbol}`, `alpha:fundamentals:v4:{symbol}`, `alpha:peers:v4:…`, `alpha:earnings-calendar:v1`, `alpha:earnings:{symbol}`, `fred:economic-calendar:v1`, `market:corporate-actions:v1:{symbol}` |
| 24 h | `worldbank:macro:v1` |

### What bypasses the cache

Three tRPC procedures call their provider directly with no `cached()` wrapper, so every client request reaches CoinGecko (`server/routers.ts:214-218`):

- `narrative.rotation`
- `narrative.hype`
- `narrative.cryptoGlobal`

If you are reasoning about CoinGecko rate limits, these are the exception to "`cached()` is the universal provider gateway".

Filtering and sorting deliberately run *outside* the cache where they can. `getNews` caches the merged feed in publication order and applies the reader's ordering and filters afterwards, so changing a filter is instant and costs no provider requests.

## Failure semantics, in one place

The house rules that recur across every module:

- **Null, never zero, for something uncomputable.** Pearson correlation returns null for fewer than three overlapping points, mismatched lengths, or zero variance — 0.000 in a correlation matrix reads as "genuinely uncorrelated", which is very different from "we could not tell". Only sessions both instruments actually traded are used; a missing return is dropped, never substituted with 0. Order-book imbalance, sentiment components, and the World Bank / SEC value extractors follow the same rule. The one documented exception is `whaleSharePercent`, noted above.
- **Null return for "no coverage", throw for "something broke".** `fetchYahooFundamentals` and `fetchSecFundamentals` return null when the symbol simply is not covered — normal for indices, FX pairs, and futures — so callers fall through. Genuine errors throw.
- **Partial is reported as partial.** `fetchGlobalMacro` names the indicators that returned nothing. `fetchSyndicatedNews` reports how many feeds answered, not how many were selected. `fetchBatchQuotes` returns fewer rows than requested so callers can detect it. The scheduled-refresh endpoint returns a `degraded` array so a monitor can alert on partial success rather than trusting a bare `ok: true`.
- **One dead provider degrades one panel.** That is `settledValues`, used everywhere a page aggregates independent sources.
- **Every composite carries its as-of and its `source` string**, and a caveat where the number invites over-reading (order book depth, the Indonesian crypto premium, whale transfers, narrative rotation, the equity sentiment gauge). Those caveats are bilingual, ID and EN, because they are user-facing.

## Test coverage

Be careful what you claim here. **`server/providers/` contains exactly one test file:** `rss.test.ts`, five cases covering the CDATA rule, entity-escaped markup, Atom attribute links, and dropping bad entries. One more provider function is covered from outside the directory — `news.ts`'s `dedupeAndSort`, in `server/instrumentIdentity.test.ts`. There is no test coverage for the Yahoo crumb handshake, the FX merge, SEC alias merging, or `cache.ts` itself. Verify before asserting that any provider is tested.

```bash
npx vitest run
```
