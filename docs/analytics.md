# FinLens Analytics

This document describes everything FinLens computes from market data — the technical indicator set, the quantitative statistics, the volume profile, the fundamental scorecards, and the 47-metric derived matrix — and the rules those computations run under. It is a reference for the arithmetic and, more importantly, for the invariants that keep the arithmetic honest: a figure FinLens shows is either something a provider reported, or something FinLens computed from operands it actually had. There is no third case, and there are no placeholder numbers.

Verified against the source on 2026-08-30.

---

## 1. Where the analytics live

Seven modules under `server/analytics/`, plus the older core engine in `server/technical.ts`:

| File | What it owns |
| --- | --- |
| `server/technical.ts` | The original indicator set (SMA, EMA, RSI, MACD, Bollinger, stochastic, ATR, OBV, Ichimoku) and the consolidated Buy/Sell/Neutral signal |
| `server/analytics/statistics.ts` | Returns, volatility, risk ratios, drawdown, correlation primitives, Hurst, VaR, momentum |
| `server/analytics/indicators.ts` | The secondary battery: ADX, CCI, MFI, Williams %R, Aroon, VWAP, CMF, Keltner, Donchian, ROC, StochRSI, Bollinger bandwidth, relative volume |
| `server/analytics/advancedIndicators.ts` | Trailing-stop systems, pivot and retracement levels, trend-quality oscillators |
| `server/analytics/volumeProfile.ts` | Volume profile (POC / value area / low-volume nodes) and liquidity-sweep detection |
| `server/analytics/marketStructure.ts` | Cross-asset correlation matrix and sector rotation |
| `server/analytics/fundamentalScores.ts` | Piotroski F-Score, Altman Z''-Score, DuPont decomposition |
| `server/analytics/derivedMetrics.ts` | The fundamental metric matrix with reported/derived/unavailable provenance |

**Every one of these modules is pure.** None imports a provider, a fetch helper, or the cache. Each takes candles or plain numbers and returns a value. The only cross-module imports inside `server/analytics/` are `indicators.ts` and `marketStructure.ts` pulling helpers from `./statistics`; `advancedIndicators.ts`, `derivedMetrics.ts`, and `fundamentalScores.ts` import nothing at all.

That purity is deliberate, and `server/analysisService.ts` says why in its own header: the orchestration layer computes nothing itself, so the maths is testable without a network. Fetching, caching, and error handling live in `analysisService.ts`; the maths lives here and can be exercised against synthetic series with known properties.

### The candle shape

`server/technical.ts` exports the canonical shape, and every candle-consuming module except one imports it as a type:

```ts
export type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
```

The exception is `advancedIndicators.ts`, which declares and exports its own looser local type:

```ts
export type Candle = { high: number; low: number; close: number; open?: number; volume?: number };
```

The two are structurally compatible in the direction that matters — a full `technical.ts` candle satisfies the loose one — which is why `analysisService.ts` can hand the same array to `buildIndicatorSnapshot` and `buildAdvancedSnapshot`. It also means the advanced module has to defend itself against absent volume at runtime, which it does (see §4.3).

---

## 2. The two invariants

Everything below rests on two rules. They are the reason the analytics layer can be trusted, and they are the two things most likely to be broken by a well-meaning change.

### 2.1 Percentages are normalised at the provider parser, never guessed from magnitude

**A percentage is converted to percent units at the boundary where it enters FinLens, once. Nothing downstream may infer a unit from a value's size.**

Yahoo publishes margins, returns, yields, and growth rates as fractions. `server/providers/yahooFundamentals.ts` converts them there:

```ts
/** Fraction to percentage, preserving null. */
const toPercent = (value: number | null): number | null => (value === null ? null : value * 100);
```

and applies it to `dividendYield`, `profitMargin`, `operatingMargin`, `returnOnEquity`, `returnOnAssets`, `revenueGrowth`, and `earningsGrowth`. The Alpha Vantage path has its own equivalent in `server/marketData.ts`:

```ts
/** Alpha Vantage returns fractions as strings; FinLens speaks percentages. */
const percentFrom = (field: string) => {
  const value = Number(overview[field]);
  return Number.isFinite(value) ? value * 100 : null;
};
```

The rule exists because the alternative was tried and failed. `derivedMetrics.ts` used to guess: anything at or below 1.5 was treated as a fraction and multiplied by 100, anything above it was passed through. Apple's return on equity is roughly 165% — which, as a fraction, is 1.646, on the wrong side of that line. It rendered as **"1.65%"**, labelled `origin: "reported"`, and therefore looked authoritative. The regression is pinned by two tests in `server/analytics/derivedMetrics.test.ts`: a reported 164.6 must survive untouched, and a reported dividend yield of 0.34 must *not* be rescaled upward, because 0.34% is a real yield and not 34% in disguise. No magnitude test can separate those two cases; only knowing the provider's convention can.

The consequence for `derivedMetrics.ts` is stated in the type itself:

```
Every field named as a margin, return, yield, or growth is in PERCENT
units (23.4 means 23.4%). Providers are normalised at their own parsers, so
nothing here may guess a unit from a value's magnitude.
```

Reported values are passed through untouched; derivations multiply by 100 through the `percentOf` helper. The client agrees — `client/src/pages/Markets.tsx` formats a `percent`-unit metric directly, with a comment recording that the server has already normalised it.

One stale comment survives at `server/marketData.ts:257`, on the Yahoo fundamentals shaping: *"Yahoo reports these as fractions; the client formats them as percentages."* That is no longer true — `yahooFundamentals.ts` has already applied `toPercent` by the time those fields arrive. The behaviour is correct; only the comment is wrong.

> **Note on `fundamentalScores.ts`.** This module is the exception, and it is deliberate: `duPontAnalysis` returns **raw ratios**, not percent units. `returnOnEquity` is `netIncome / shareholderEquity`, so 0.1667 means 16.67%. The client multiplies by 100 at the render site (`client/src/pages/Analysis.tsx`). Piotroski's criterion `detail` strings likewise format their ratios by multiplying inline. There is no single project-wide unit convention to state; state it per module.

### 2.2 A derivation runs only when every operand is present

**No metric is ever computed from a substituted, defaulted, or zeroed input. If an operand is missing, the metric is explicitly unavailable and names what was missing.**

`derivedMetrics.ts` states it in its header — *"A derivation runs only when every operand it needs is present; otherwise the metric is `unavailable` and says which input was missing. There are no placeholder numbers anywhere in this file"* — and enforces it with a division that refuses to produce anything from a zero or missing denominator:

```ts
const div = (numerator: number | null, denominator: number | null): number | null => {
  const top = num(numerator);
  const bottom = num(denominator);
  if (top === null || bottom === null || bottom === 0) return null;
  const result = top / bottom;
  return Number.isFinite(result) ? result : null;
};
```

The same rule runs throughout the analytics layer under a different name: **return `null`, never a padded value**. Every function in `indicators.ts`, and every function in `advancedIndicators.ts` bar `pivotPoints` (§4.3), returns `null` when the series is too short. `advancedIndicators.ts` puts the reasoning bluntly: *"A moving average of four candles labelled as a 20-period average is a lie, and the whole point of these panels is that a reader can trust the label."* The estimators in `statistics.ts` carry explicit minimum samples, listed in §5. `marketStructure.buildCorrelationMatrix` returns `null` cells where the overlap was too thin, and `averageCorrelation` returns `null` rather than `0` when there are no off-diagonal pairs — a zero average correlation is a finding, and fabricating one is worse than showing nothing. `buildVolumeProfile` returns `null` rather than a degenerate profile. `getInstrumentAnalysis` throws rather than degrading when there are fewer than 30 bars.

---

## 3. The provenance model: reported, derived, unavailable

Free providers are patchy in *different* places. Yahoo omits return on assets for some issuers. SEC EDGAR publishes raw statement lines and no ratios at all. Alpha Vantage's free tier runs out after twenty-five requests a day. A panel that shows only what a provider happened to return is therefore full of holes that have nothing to do with the company being examined.

So every metric in the matrix has two paths — take it from the provider when reported, otherwise compute it from statement lines that *are* present — and carries a label saying which happened. `MetricOrigin` is the three-way outcome, resolved in strict precedence by the `metric()` helper in `derivedMetrics.ts`:

| Origin | When | `basis` | `inputs` |
| --- | --- | --- | --- |
| `reported` | A finite provider value exists | "Reported by the data provider." | empty |
| `derived` | No provider value, but the derivation produced a non-null result | "FinLens calculation: `<formula>`" | the statement lines used |
| `unavailable` | Neither | "Not reported, and cannot be computed: `<inputs>` unavailable." | the inputs the derivation would have needed |

The `inputs` array is not decoration. It is what lets a reader audit the arithmetic on a specific metric for a specific issuer without reading the source, and it is what makes an `unavailable` row informative rather than blank. Each `Metric` also carries a bilingual `label` and `basis` (`{ id, en }`), so the provenance statement itself is readable in both languages.

The same instinct appears elsewhere in the layer:

- `buildAdvancedSnapshot` returns an `unavailable: string[]` built by reflecting over its own result and collecting every key whose value is `null`. A reader can see that an indicator is missing because the history is too short, rather than wondering whether the panel is broken.
- `piotroskiScore` returns `score`, `evaluated`, and `maximum` separately, so a 6/9 built from four available tests is distinguishable from one built from nine.
- `altmanZScore` returns `zone: "unknown"` and `score: null` rather than a number assembled from too few terms.
- `buildCorrelationMatrix` reports `observations` as the *minimum* pairwise overlap across all compared pairs — a floor, not an average — so the weakest comparison in the matrix is the one the reader is told about.

**Why it exists:** the point of a free-data terminal is that its limitations are visible. A missing number that says it is missing costs the reader nothing. A missing number silently replaced by a zero, a neutral 50, or a plausible-looking substitute costs them the ability to tell the difference between a company with no debt and a provider that did not report debt.

---

## 4. The technical indicator set

Three layers, computed from the same standardised candles. They are separate modules because they arrived at different times, not because they are conceptually distinct — but they do reach the UI by different paths (§4.4).

### 4.1 The core engine and the consolidated signal — `server/technical.ts`

| Function | Parameters |
| --- | --- |
| `sma(values, period)` | arbitrary |
| `ema(values, period)` | seeded with the SMA of the first `period` values |
| `rsi(values, period = 14)` | Wilder smoothing; returns 100 when average loss is zero |
| `macd(values)` | 12 / 26 / 9 |
| `bollinger(values, period = 20, deviation = 2)` | population standard deviation |
| `stochastic(candles, period = 14)` | %K only |
| `atr(candles, period = 14)` | Wilder smoothing |
| `obv(candles)` | cumulative |
| `ichimoku(candles)` | conversion 9, base 26, span B 52, span A = (conversion + base) / 2 |

`macd` is quadratic. It rebuilds an EMA over every prefix of the close series to produce the MACD *line series* before taking the 9-period signal EMA of it:

```ts
const lineSeries = values.map((_, index) => {
  const prefix = values.slice(0, index + 1);
  const fast = ema(prefix, 12);
  const slow = ema(prefix, 26);
  return fast === undefined || slow === undefined ? undefined : fast - slow;
}).filter((value): value is number => value !== undefined);
```

It is correct and, at the series lengths FinLens uses, fast enough — but it is O(n²) and worth knowing about before feeding it a long intraday series.

**`buildTechnicalSnapshot`** is the consolidated Buy/Sell/Neutral signal, and it is a transparent heuristic in the sense CLAUDE.md requires: every reading that contributed is returned in `reasons`, and every underlying value is returned in `values`.

Up to six indicators each contribute a score; the signal is their **unweighted arithmetic mean, multiplied by 100**:

| Reading | Score |
| --- | --- |
| RSI | +1 below 30, −1 above 70, 0 otherwise |
| MACD histogram | +2 above `0.000001`, −2 below `-0.000001`, 0 inside the dead band |
| Price vs SMA20 and EMA20 | +2 when above **both**, −2 otherwise — binary, no neutral |
| Bollinger | +0.5 below the lower band, −0.5 above the upper, 0 inside |
| Stochastic %K | +0.5 below 20, −0.5 above 80, 0 between |
| Ichimoku | +2 when close > conversion **and** conversion > base, −2 otherwise |

Two properties of that table are easy to misread:

- **The oscillators are contrarian and the trend readings are not.** RSI and stochastic score *positively* when oversold. A powerful uptrend that pushes RSI above 70 therefore subtracts from its own score.
- **The score is not bounded to ±100 and is not a percentage.** The maximum attainable sum is `1 + 2 + 2 + 0.5 + 0.5 + 2 = 8` across six readings, an average of 1.333, so a maximally aligned reading yields **133**. Do not render it as a percentage or clamp a UI axis at 100.

The thresholds are `score >= 30` → Buy, `score <= -30` → Sell, otherwise Neutral. `confidence` counts how many indicators produced a reading at all: 6 or more is `high`, 4 or more `medium`, otherwise `low`. `reasons` is capped at five entries.

Returned values are rounded before leaving the function — RSI, SMA20, EMA20, Bollinger bounds, stochastic, and the Ichimoku lines to 2 dp; MACD, MACD signal, and ATR to 4 dp; OBV to 0 dp — and the local `round` helper returns `null` for `undefined` or non-finite input rather than `NaN`.

> **Language gap.** `buildTechnicalSnapshot`'s `summary` and `reasons` are hard-coded Indonesian string literals with no English counterpart (`"RSI menunjukkan kondisi oversold."`). The `analytics/` modules carry `{ id, en }` pairs for most reader-facing text instead, though some `method` and `caveat` strings there are still English-only. If you are extending the signal, follow the `analytics/` convention rather than the local one.

### 4.2 The secondary battery — `server/analytics/indicators.ts`

`adx` (with +DI / −DI), `cci(20)`, `moneyFlowIndex(14)`, `williamsR(14)`, `aroon(25)`, `vwap(20)`, `chaikinMoneyFlow(20)`, `keltnerChannels(20, 2)`, `donchianChannels(20)`, `rateOfChange(12)`, `stochasticRsi(14)`, `bollingerBandwidth(20, 2)`, `relativeVolume(20)`, assembled by `buildIndicatorSnapshot`.

Minimum series length, at default parameters:

| Requirement | Functions |
| --- | --- |
| `2 × period + 1` candles | `adx` (29), `stochasticRsi` (29) — `adx` additionally needs at least `period` DX values |
| `period` candles | `cci`, `williamsR`, `aroon`, `donchianChannels`, `bollingerBandwidth`, `chaikinMoneyFlow` |
| `period + 1` candles | `moneyFlowIndex`, `keltnerChannels`, `relativeVolume` |
| more than `period` | `rateOfChange` |
| at least 2 candles in the slice | `vwap` |

Three behaviours are worth calling out because each is a place where a naive implementation fabricates a number:

- `moneyFlowIndex` returns `100` when there was positive flow but no negative flow, and `null` when both are zero. It never returns a fabricated neutral 50.
- `chaikinMoneyFlow` skips zero-range bars entirely — *"A bar with no range carries no information about buying or selling pressure"* — instead of dividing by zero, and returns `null` if the counted volume ends up zero.
- `buildIndicatorSnapshot` derives two word labels from ADX and reports `"unknown"` for both when ADX is `null`, rather than defaulting to `"weak"` / `"flat"`. `trendStrength` is `strong` at ADX ≥ 25, `moderate` at ≥ 20, else `weak`; `trendDirection` is `flat` when `|+DI − −DI| < 2`, otherwise whichever DI leads.

### 4.3 The third layer — `server/analytics/advancedIndicators.ts`

`parabolicSar` (Wilder step 0.02, max 0.2), `supertrend` (ATR 10, multiplier 3), `pivotPoints` (classic and fibonacci), `fibonacciRetracement` (120-bar lookback; ratios 0, 0.236, 0.382, 0.5, 0.618, 0.786, 1), `trix(15)`, `ultimateOscillator(7/14/28, weighted 4:2:1)`, `vortex(14)`, `choppinessIndex(14)`, `elderRay(13)`, `accumulationDistribution`, `forceIndex(13)`, `detrendedPriceOscillator(20)`, `historicalVolatility(21, 252)`, assembled by `buildAdvancedSnapshot`.

Minimum series length, at default parameters: `parabolicSar` 5, `supertrend` 12, `elderRay` 13, `forceIndex` 14, `vortex` 15, `choppinessIndex` 15, `historicalVolatility` `period + 1`, `ultimateOscillator` 29, `detrendedPriceOscillator` 31 (`period + floor(period / 2) + 1`), `trix` 46, `fibonacciRetracement` 10 bars inside the lookback window.

Specific behaviours that a reimplementation would get wrong:

- **`fibonacciRetracement` takes its direction from which extreme came *last*.** `highIndex > lowIndex` means `"retracement-from-high"`. Retracing a rally and retracing a decline invert every level, so mixing them up produces a plausible-looking and entirely wrong ladder. It also refuses a window with no range (`!(high > low)`).
- **`forceIndex` returns `null` if *any* candle in the series is missing volume**, because a force index is a running EMA and one hole corrupts everything after it. `accumulationDistribution` instead skips bad bars and returns `null` only when nothing at all could be counted — it is a sum, so a skipped bar is a smaller sum rather than a wrong one.
- **`historicalVolatility` refuses a window containing a non-positive price, but only within the lookback window.** A bad price older than the window is correctly ignored rather than poisoning the reading; `server/analytics/advancedIndicators.test.ts` asserts both directions. It uses sample variance (`n − 1`) and annualises by `sqrt(tradingDays)`, default 252.
- **`pivotPoints` is the only function here that cannot return `null`** — it always produces levels from the supplied previous candle. `buildAdvancedSnapshot` guards it instead, requiring at least two candles and a non-null last close.
- **`supertrend` initialises `trendUp = true`.** A series that never crosses either band reports `"up"` by default rather than an unknown state.

`buildAdvancedSnapshot` closes with the reflection that produces the `unavailable` list:

```ts
snapshot.unavailable = Object.entries(snapshot)
  .filter(([key, value]) => key !== "unavailable" && value === null)
  .map(([key]) => key);
```

### 4.4 Overlaps that are real, and what they mean

The three layers grew separately and genuinely duplicate a few things. None of it is a bug, but none of it is interchangeable either.

**Two implementations of "Wilder's smoothing" coexist.** `indicators.ts` returns accumulated **sums**:

```ts
accumulator = accumulator - accumulator / period + values[index];
```

while `advancedIndicators.ts` returns **averages**:

```ts
running = (running * (period - 1) + values[index]) / period;
```

They differ by a factor of `period`. Both are correct in context — ADX divides one smoothed series by another, so the scale cancels — but do not move one into the other.

**"ATR" is not one number in this codebase.** `technical.atr()` uses Wilder smoothing. `indicators.keltnerChannels` takes a plain arithmetic mean of the last `period` true ranges:

```ts
const ranges = trueRanges(candles).slice(-period);
const atr = mean(ranges);
```

The two disagree for the same period, and the Keltner channel width reflects the simple mean.

**Other overlaps, listed once so they are not mistaken for bugs:** `statistics.realisedVolatility` and `advancedIndicators.historicalVolatility` compute the same quantity — annualised standard deviation of log returns, ×100 — by two independent implementations (the former uses the shared sample `standardDeviation` over `window + 1` closes; the latter inlines its own sample variance over exactly `period` returns). `technical.bollinger` and `indicators.bollingerBandwidth` overlap, both on population standard deviation. `indicators.relativeVolume` and the inline relative-volume calculation inside `volumeProfile.detectLiquiditySweeps` are separate implementations.

**Path difference.** Outside its own test, `buildTechnicalSnapshot` is called only from `server/marketData.ts`, where it is attached to the candle payload of `getTechnical`:

```ts
return { candles, analysis: buildTechnicalSnapshot(candles), computedAt: new Date().toISOString() };
```

It is *not* part of the deep analysis pipeline. `analysisService.getInstrumentAnalysis` runs `buildQuantSnapshot`, `buildIndicatorSnapshot`, `buildAdvancedSnapshot`, `buildVolumeProfile`, and `detectLiquiditySweeps` — but not `buildTechnicalSnapshot`. The Buy/Sell/Neutral signal and the deep analysis panels are two different surfaces reading two different endpoints.

---

## 5. Quantitative statistics — `server/analytics/statistics.ts`

The exported surface: `mean`, `standardDeviation`, `simpleReturns`, `logReturns`, `realisedVolatility`, `sharpeRatio`, `sortinoRatio`, `maxDrawdown`, `pearson`, `linearRegression`, `betaAgainst`, `zScore`, `hurstExponent`, `meanReversionHalfLife`, `returnDistribution`, `valueAtRisk`, `conditionalValueAtRisk`, `momentum`, and `buildQuantSnapshot`.

Annualisation everywhere assumes 252 trading days, defined once:

```ts
/** Trading days per year, the convention these annualised figures assume. */
const PERIODS_PER_YEAR = 252;
```

`standardDeviation` defaults to the **sample** estimator (`n − 1`); pass `sample = false` for the population form. `hurstExponent` and `returnDistribution` use the population form internally; `realisedVolatility` and `zScore` use the sample form.

### Minimum samples

Each of these returns `null` rather than a padded value:

| Function | Minimum |
| --- | --- |
| `standardDeviation` | 2 values (sample) or 1 (population) |
| `maxDrawdown` | 2 closes |
| `pearson`, `linearRegression` | 3 points, and equal lengths |
| `sharpeRatio`, `sortinoRatio` | 20 returns |
| `zScore` | exactly `window` closes |
| `meanReversionHalfLife` | 30 closes |
| `returnDistribution`, `valueAtRisk`, `conditionalValueAtRisk` | 30 returns |
| `hurstExponent` | 64 log returns, and 3 usable regression points |
| `momentum` | more than `periods` closes |

### Things worth knowing before you read a number

- **Sharpe and Sortino are computed against a zero risk-free rate in production.** Both accept an annual `riskFreeRate` in percent and de-annualise it (`riskFreeRate / 100 / 252`) before comparing against period returns. Both default to `0`, `buildQuantSnapshot`'s second parameter defaults to `0`, and `analysisService.ts` calls `buildQuantSnapshot(candles)` with no second argument. Read the published figure as excess return over zero, not over a real short rate.
- **`meanReversionHalfLife` rejects a half-life longer than the sample itself.** It fits an Ornstein–Uhlenbeck model by regressing price deltas on the lagged level and returns `null` on a non-negative slope. The extra guard exists because a trending series produces a slope that is negative only by floating-point noise, which yields an astronomically large and meaningless half-life.
- **`returnDistribution` reports *excess* kurtosis** — the `− 3` is applied — so 0 means normal and positive means fat tails. The field is named `excessKurtosis` in the snapshot.
- **Value at Risk is historical, not parametric.** It sorts actual returns ascending and reads the index at `floor((1 - confidence) × length)`, clamped to at least 0. This reads the real distribution rather than assuming normality, which understates tail risk in markets. `conditionalValueAtRisk` averages everything below that cutoff, with the cutoff floored at 1.
- **`betaAgainst` is a dead export.** It is implemented (slope = beta, intercept annualised ×252×100 = alpha) but has no call site anywhere in `server/`, `client/`, or `shared/`. FinLens does not currently surface beta computed this way — the `beta` that reaches the UI comes from a provider, through the fundamentals path.

### `buildQuantSnapshot`

Returns 17 numeric fields (two realised-volatility windows, Sharpe, Sortino, max and current drawdown, `zScore20`, Hurst, half-life, skewness, excess kurtosis, VaR95, CVaR95, and momentum at 21 / 63 / 126 / 252 bars) plus `sampleSize` and a `regime` label.

The regime is read **purely from the Hurst exponent**:

| Hurst | Regime |
| --- | --- |
| `null` | `insufficient-data` |
| `< 0.45` | `mean-reverting` |
| `> 0.55` | `trending` |
| otherwise | `random-walk` |

Nothing else feeds it. It is a description of series memory over the sampled window, not a forecast, and the `hurstExponent` docstring says so: *"H ≈ 0.5 random walk · H < 0.5 mean-reverting · H > 0.5 trending. This is an estimate over a short window and should be read as a tendency, not a fact."*

---

## 6. Volume profile and liquidity sweeps — `server/analytics/volumeProfile.ts`

This module is the honest, computable part of "order flow" analysis. A real Depth of Market view needs live level-2 exchange data, which no free equity feed provides. What OHLCV *does* support is distributing each bar's volume across the price range it covered.

### `buildVolumeProfile(candles, bins = 40, valueAreaPercent = 70)`

Each bar's volume is spread across the price buckets its range overlaps, weighted by how much of the bar's range each bucket covers. A zero-range bar still traded, so its whole volume is attributed to the single bucket containing its close.

The value area is built by walking outward from the Point of Control, always taking the richer neighbour, until the accumulated volume reaches `valueAreaPercent` of the total — the standard construction. `lowVolumeNodes` are buckets holding under 30% of the average bucket volume: thin areas price historically traversed quickly rather than settling in.

It returns `null` on three conditions, and never a degenerate profile:

1. fewer than 10 usable candles (finite high and low, and volume > 0),
2. a non-positive price span,
3. zero total volume.

The approximation is carried in the payload rather than hidden in the source. `method` reads: *"Each bar's volume is distributed uniformly across the price range it covered."*

### `detectLiquiditySweeps(candles, lookback = 20, minPenetration = 0.1)`

Flags bars that traded beyond the prior `lookback`-bar extreme by at least `minPenetration` percent and closed back inside it — the shape people mean by a "liquidity hunt" or stop run. The above-high and below-low checks are independent `if` blocks, so a single wide bar can register both.

It always returns an object, never `null`, carrying the last 25 sweeps newest-first plus `method` and `caveat` strings. The caveat is explicit that this is descriptive only:

> Descriptive only. Daily candles cannot show whether stops were actually triggered — that needs tick and order-book data, which no free feed supplies.

A test in `server/analytics/analytics.test.ts` asserts the caveat still mentions "order-book", so removing the honesty statement breaks the build.

---

## 7. Cross-asset structure — `server/analytics/marketStructure.ts`

### Correlation

`buildCorrelationMatrix` computes Pearson correlation on **daily simple returns**, never on price levels. The module header explains why: two assets that both drift upward have correlated prices even when their day-to-day moves are unrelated, which is the classic way to produce an impressive and meaningless matrix.

Series are aligned by **intersecting timestamps**, not positionally:

```ts
const shared = Array.from(left.returns.keys()).filter(timestamp => right.returns.has(timestamp));
```

Returns are stored in a `Map<number, number>` keyed by candle timestamp, so instruments on different trading calendars — a US stock and an IDX stock — are only compared on the days both actually traded.

Honesty properties:

- The whole matrix is `null` when fewer than two series have more than 10 candles.
- Individual cells are `null` where `pearson` could not be computed; the diagonal is `1`.
- `averageCorrelation` is `null` when there are no off-diagonal pairs, not `0`.
- `observations` is the **minimum** pairwise overlap across all compared pairs.
- The payload carries a bilingual `method` string stating that it is computed on returns, not price levels.

`strongestPositive` (top 5) and `strongestNegative` (bottom 5, reversed) are slices of the same sorted pair list. With fewer than ten distinct pairs the same pair can appear in both.

### Sector rotation

`buildSectorRotation` ranks sectors by **three-month momentum minus the benchmark's three-month momentum** — relative strength in percentage points, not absolute return. As the method string puts it, in a falling market every sector can be down while capital still clearly favours some over others. It requires at least three sectors with more than 63 candles, or it returns `null`.

The `tone` label counts how many of the top three leaders fall in the hard-coded `DEFENSIVE_SECTORS` or `CYCLICAL_SECTORS` sets: more cyclical → `risk-on`, more defensive → `risk-off`, tie → `mixed`.

> Two entries in `DEFENSIVE_SECTORS` — `"Consumer staples"` and `"Utilities"` — are currently unreachable. The sector universe in `analysisService.ts` maps no ETF to either label (XLP and XLU are not in `SECTOR_SET`). Adding them to `SECTOR_SET` with those exact sector strings is all that would be needed.

The payload carries a bilingual `caveat` that is the no-investment-advice rule expressed in data:

> Momentum describes what has already happened. Leadership rotates without warning, and the sectors leading a three-month window are often the ones that have already run.

---

## 8. Fundamental scorecards — `server/analytics/fundamentalScores.ts`

Three published, decades-old academic models computed over a neutral `StatementPeriod` shape — not proprietary ratings and not opinions. Every score exposes the individual criteria that produced it, so a reader can check the arithmetic rather than trust a number.

`buildFundamentalScorecard(periods, marketCap)` takes an array of periods **newest first**, destructures `[current, previous]`, and returns `null` when there is no current period. Piotroski receives both periods; Altman and DuPont receive only the current one.

### Piotroski F-Score

Nine binary tests of year-on-year financial improvement: `positive_net_income`, `positive_roa`, `positive_operating_cash_flow`, `accruals` (operating cash flow exceeds net income), `lower_leverage`, `equity_ratio`, `improving_roa`, `improving_margin`, `asset_turnover`. Each carries a bilingual label and a human-readable `detail`.

The counting is the important part:

```ts
const evaluated = criteria.filter(item => item.passed !== null).length;
const score = criteria.filter(item => item.passed === true).length;
```

A criterion whose inputs are missing has `passed: null` and is **excluded from the total rather than counted as a failure**. `maximum` is always 9. When fewer than five criteria could be evaluated, the interpretation says so outright: *"Too few criteria could be evaluated to conclude anything."*

The leverage test prefers `longTermDebt` and falls back to `totalDebt`; if neither is present the criterion is `null`. The module notes that the score was designed for comparing value stocks and is far less meaningful for banks, whose balance sheets do not fit the leverage tests.

### Altman Z''-Score

FinLens uses the Z'' variant, published for non-manufacturing and emerging-market issuers, which is the appropriate choice for a universe spanning service companies and Indonesian listings.

**Read the implementation, not the formula comment.** The source carries `// Z'' = 6.56·X1 + 3.26·X2 + 6.72·X3 + 1.05·X4`, but only three terms are computed:

| Term | Ratio | Weight |
| --- | --- | --- |
| X2 | net income / total assets | 3.26 |
| X3 | operating income / total assets | 6.72 |
| X4 | market cap / total liabilities | 1.05 |

X1 (working capital / total assets, weight 6.56) is **not computed** — working capital is not in the neutral statement shape — and the 6.56 weight is never used. Net income substitutes for retained earnings in X2, and operating income for EBIT in X3.

The model refuses to produce a score from fewer than two usable terms (*"Fewer than two terms is not a Z-score, it is a fragment"*), returning `score: null` and `zone: "unknown"`. Zones: above 2.6 `safe`, above 1.1 `grey`, otherwise `distress`.

All three limitations ship in the payload's `caveat` — the omitted working-capital term, the net-income substitution, and that the model was fitted on US manufacturers decades ago and is particularly unreliable for banks and financial issuers. The distress interpretation itself ends: *"This is not a bankruptcy prediction."*

### DuPont decomposition

`ROE = net margin × asset turnover × equity multiplier`. Two companies with the same ROE can be entirely different businesses: one earning it from pricing power, another from borrowing.

Returns **raw ratios, not percent units** (see §2.1). It also reports:

- `reconciles` — `true` when the product of the three terms lands within 5% of the stated ROE. A `false` here means the statement lines are internally inconsistent, which is information about the filing rather than about the company.
- `driver` — chosen by scoring each term against a neutral baseline (`margin / 0.1`, `turnover / 1`, `leverage / 2`) and taking the largest, or `"unknown"` when any term is missing.

---

## 9. The derived metric matrix — `server/analytics/derivedMetrics.ts`

`buildFundamentalMatrix(inputs)` produces exactly **47 metrics across 8 groups**:

| Group id | Label | Metrics |
| --- | --- | --- |
| `valuation` | Valuation | 10 |
| `profitability` | Profitability | 7 |
| `growth` | Growth | 3 |
| `solvency` | Liquidity and solvency | 8 |
| `cash-flow` | Cash flow | 5 |
| `efficiency` | Efficiency | 4 |
| `per-share` | Per share | 6 |
| `shareholder-return` | Shareholder return | 4 |

Every metric resolves through the three-way precedence described in §3. Every input field on `MatrixInputs` is optional by design, and the module never invents one.

### Special cases, each with a reason

These are the places where the naive derivation is wrong in a way that produces a confident, plausible, incorrect number. Several of them are pinned by tests in `derivedMetrics.test.ts`.

**A gross profit of exactly 0 against non-zero revenue is read as "not presented" and nulled out.** Banks and insurers file no gross-profit line, and one provider reports the absent line as `0` rather than `null`. A filed gross profit of exactly zero against real revenue does not occur. Without this, every bank showed a 0.0% gross margin — which reads as a finding rather than a missing concept.

**Total liabilities is never substituted for total debt.** `debtToEquity` derives only from `totalDebt`. The liabilities-based reading exists under its own honest name, `liabilitiesToEquity`. Liabilities include trade payables, deferred revenue, and — for a bank — customer deposits; putting that quantity under a label claiming to be debt reports something else entirely.

**Capital expenditure's magnitude is always subtracted.** Providers disagree on its sign, so free cash flow is `ocf - Math.abs(capex)`. Capex is a cash outflow whichever way the provider signs it; the test asserts that `+30` and `−30` both yield 70 against an operating cash flow of 100.

**`growthOf` refuses a non-positive base.** A move from a negative base has no meaningful percentage, so it returns `null` rather than a large positive number.

**`nopat` refuses an effective tax rate outside 0–60%.** A rate outside that band is a sign of a one-off item rather than a tax rate, so the derivation is refused instead of scaling return on invested capital by a nonsense number. `investedCapital` likewise requires a positive total.

**`sustainableGrowth` refuses to run when payout is `null`**, even though "no dividend" would mathematically mean full retention — because missing data and a genuine zero dividend cannot be distinguished from the input.

**Shares outstanding is the hinge for every per-share figure**, and is recovered from `marketCap / price` when a provider omits it. Market cap is recovered symmetrically from `price × sharesOutstanding`. EPS prefers the reported figure and falls back to `netIncome / shares`.

**EBITDA prefers a reported figure** and only falls back to `operatingIncome + depreciationAmortisation`. The `basis` text names which one the reader is seeing, because without depreciation EBIT and EBITDA are not the same thing.

**Two metrics have no derivation path at all** and are reported-or-nothing: `forwardPe` (which needs a forward earnings estimate FinLens does not have) and `operatingCashFlow`.

### Coverage and `missingInputs`

The matrix returns a `coverage` object counting `total` / `reported` / `derived` / `unavailable`, and a `missingInputs` string array.

`missingInputs` is **not** the union of every missing derivation operand. It is a fixed six-item vocabulary, recorded by six `need()` calls after all metrics are built:

```
price · revenue · net income · shareholder equity · total assets · shares outstanding
```

Those six are the inputs that, when absent, explain most of a sparse panel at a glance. The per-metric missing operands live in each `Metric`'s own `inputs` array and `basis` text.

### Where the matrix is built

`buildFundamentalMatrix` is called from `server/marketData.ts` only, on two of the three fundamentals paths:

| Path | Builds `matrix`? | Builds `history`? |
| --- | --- | --- |
| Yahoo | yes | yes |
| SEC EDGAR | yes | yes |
| Alpha Vantage | **no** | **no** |

The consequence is worth knowing when debugging a sparse symbol: for an instrument served only by Alpha Vantage, the 47-metric matrix does not exist, and `getFundamentalScores` throws *"No annual statement history is available for this symbol, so the scores cannot be computed."*

On the SEC path almost every entry is a FinLens calculation, because EDGAR publishes statement lines and no ratios at all; the Yahoo profile fills in the market-price side.

---

## 10. Orchestration, caching, and the API surface

`server/analysisService.ts` ties the pure analytics to live provider data and caches each result. Every exported function is a `cached(...)` wrapper around provider fetches, most of them feeding a pure builder.

### `getInstrumentAnalysis(symbol, range = "2y", interval = "1d")`

Fetches daily candles and runs four builders plus the sweep detector over the same array: `buildQuantSnapshot`, `buildIndicatorSnapshot`, `buildAdvancedSnapshot`, `buildVolumeProfile(candles, 40)`, and `detectLiquiditySweeps(candles, 20)`. It returns `barCount`, plus `periodStart`, `periodEnd`, and `computedAt` as ISO strings — the as-of times CLAUDE.md's first hard rule requires.

The two-year default is deliberate, and the docstring says why: enough for a 252-day momentum reading and a stable Hurst estimate, without pulling history so long that a structural break dominates the statistics.

Below 30 bars it throws rather than degrading:

```ts
throw new Error(`Not enough price history for ${symbol} to run the analysis (${candles.length} bars).`);
```

The error propagates out of `cached` and is never written to the cache — `setCachedValue` is only reached after `request()` resolves, and the in-flight entry is cleared in a `finally`.

### Cache keys and TTLs

All through `cached(key, provider, ttlMs, fn)` in `server/cache.ts`:

| Key | Provider tag | TTL |
| --- | --- | --- |
| `analysis:instrument:v2:{symbol}:{range}:{interval}` | `finlens-analytics` | 15 min |
| `analysis:fundamental:v1:{symbol}` | `finlens-analytics` | 6 h |
| `analysis:correlation:v1:{symbols}` | `finlens-analytics` | 30 min |
| `analysis:sector-rotation:v2` | `finlens-analytics` | 30 min |
| `sentiment:crypto-fng:v2` | `alternative-me` | 60 min |
| `sentiment:equity:v2` | `finlens-analytics` | 15 min |
| `flow:orderbook:v2:{pair}` | `indodax` | 30 s |
| `flow:arbitrage:v2` | `indodax` | 60 s |
| `onchain:overview:v2` | `blockchain-info` | 5 min |
| `market:corporate-actions:v1:{symbol}` | `yahoo-finance` | 12 h |

Keys carry an explicit version segment. **Bumping `v1` → `v2` is how a shape change invalidates every stored payload without touching the table.** If you change the shape of an analytics result, bump its key.

`cached` reads the `provider_cache` table first, then deduplicates concurrent identical requests through an in-memory `inFlight` map, so a dashboard fanning several panels at the same symbol issues one upstream request. The cache write is best-effort: a write failure is warned and the fetched value is still returned — a rejecting write used to surface to the reader as "the provider did not respond", which sent every investigation in the wrong direction. Setting `FINLENS_DEBUG_CACHE=1` traces every hit, join, and miss with upstream latency. When the database handle is unavailable the cache degrades to a transparent pass-through, so the app still works but every request reaches the provider.

### Batch resilience

Correlation and rotation fetches use `settledValues` from `server/providers/http.ts`, which drops rejected promises rather than failing the batch — one dead symbol does not kill the whole matrix. The correlation result reports `requested` versus `resolved` so the reader can see the shortfall.

The default correlation set is twelve symbols, one representative per major asset class: `^GSPC`, `^IXIC`, `^JKSE`, `^N225`, `^FTSE`, `BTC-USD`, `ETH-USD`, `GC=F`, `CL=F`, `^TNX`, `EURUSD=X`, `USDIDR=X`, over 6 months of daily candles. A caller-supplied list is truncated to 16, matching the tRPC input cap. The sector-rotation universe is eight US ETFs ranked against `^GSPC` over one year: XLK, XLF, XLE, XLV, TLT, GLD, IWM, QQQ.

### tRPC surface

All `publicProcedure` queries, in `server/routers.ts`:

```
analysis.instrument          { symbol, range = "2y", interval = "1d" }
analysis.fundamentalScores   { symbol }
analysis.correlation         { symbols?: string[] }   // max 16
analysis.sectorRotation      —
analysis.corporateActions    { symbol }
sentiment.crypto             —
sentiment.equity             —
flow.pairs / flow.orderBook / flow.arbitrage
onchain.overview             —
```

Client consumers, each with a refetch interval matching its server TTL: `client/src/pages/Analysis.tsx` calls `analysis.instrument` (15 min) and `analysis.fundamentalScores`; `client/src/components/MacroStructure.tsx` calls `analysis.correlation` and `analysis.sectorRotation` (30 min each); `client/src/components/CorporateActions.tsx` calls `analysis.corporateActions` (12 h).

### Two computed surfaces outside `server/analytics/`

**Equity sentiment.** `getEquitySentiment` computes FinLens's own gauge from its own instrument universe rather than reading a published index: up to 120 equity and index symbols, batch-quoted over `3mo`/`1d`, feeding `advancing`, `declining`, VIX, `percentAboveAverage`, and `medianMomentum` into `computeEquitySentiment` (`server/providers/sentiment.ts`). That function maps four raw components onto clamped 0–100 scores — breadth (advancing share), volatility (VIX inverted, 12 → 100 and 40 → 0, clamped rather than extrapolated), participation, and momentum (`50 + median × 5`, so ±10% over a month covers the full range). A missing component is excluded rather than defaulted to neutral, which would quietly drag the composite toward 50.

> The `percentAboveAverage` component is labelled "above 50-day average" in `sentiment.ts`, but `analysisService.ts` computes it as the mean of the 3-month spark series each batch quote already carries — roughly 63 daily points, not 50. The approximation is deliberate (it avoids a second round of per-symbol requests); the label is imprecise.

**Corporate actions.** `getCorporateActions` parses dividends and splits from Yahoo's chart events endpoint over a 5-year range, sorts newest-first, caps at 40 actions, and computes a trailing-twelve-month dividend sum plus a trailing yield against a separately fetched quote. It carries a `note` stating that the endpoint publishes announced history only, never forward-dated actions.

---

## 11. Tests

Four files cover this area, and they pass 60 tests:

```bash
npx vitest run --pool=forks --poolOptions.forks.singleFork server/analytics server/technical.test.ts
```

| File | Tests |
| --- | --- |
| `server/analytics/analytics.test.ts` | 26 |
| `server/analytics/advancedIndicators.test.ts` | 21 |
| `server/analytics/derivedMetrics.test.ts` | 10 |
| `server/technical.test.ts` | 3 |

They assert **mathematical behaviour over synthetic series with known properties**, not snapshots. The header of `analytics.test.ts` states the standard: *"A trending series must read as trending; an oscillating one must read as mean-reverting."* Concretely — a 300-point rising line must produce a higher Hurst exponent than a 300-point sine wave and must yield `regime: "trending"`; the sine wave must produce a half-life while the trending line must not; a 100 → 50 → 75 series must show exactly −50% max drawdown and −25% current drawdown; identical series must correlate at 1 and inverted ones at −1; a four-candle series must return `null` from `adx` and `moneyFlowIndex` and `"unknown"` trend labels.

Because the analytics modules are pure, none of these tests touches the network, and adding a case costs nothing but a fixture. If you change a formula, the test that fails should be one that describes a property — not one that memorised a number.

---

## Related documents

- [`docs/architecture.md`](architecture.md) — data-source policy and the provider layer
- [`docs/code-map.md`](code-map.md) — module structure and data flow from provider to screen
- [`docs/free-data-sources.md`](free-data-sources.md) — which providers supply what, and at what cost
- `CLAUDE.md` — the four hard rules these invariants implement
