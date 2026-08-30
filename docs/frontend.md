# FinLens frontend

This document describes the FinLens client: how the React tree is assembled and why the provider order is load-bearing, what each route renders, which shared primitives exist and when to reach for each, how react-query is configured and what that configuration is defending against, and how the four reader-orientation systems — theme, language, display currency, and market profile — actually work. It closes with the checklist a new screen has to satisfy. Everything here is drawn from the source under `client/`; where a rule exists because something once went wrong, the reason is stated, because those are the rules people otherwise undo.

## Where things live

```
client/
  index.html                  page shell + pre-paint theme script
  src/
    main.tsx                  React root, QueryClient, tRPC client
    App.tsx                   provider stack + route table
    index.css                 the entire token layer and base styles
    pages/                    15 page components, one per route (+ NotFound)
    components/               FinLens components
      ui/                     53 vendored shadcn/ui "new-york" primitives
      ui-kit.tsx              7 hand-written FinLens primitives
      navigation.ts           the single navigation source of truth
    contexts/                 Theme, Language, MarketProfile, Currency
    hooks/                    useAuth, useMoney, useMobile, + 2 vendored
    lib/                      format, glossary, trpc, utils
```

Two path aliases are declared, and they are declared twice: `vite.config.ts` (`resolve.alias`) and `tsconfig.json` (`paths`) must agree, and `vitest.config.ts` repeats them a third time. `@` resolves to `client/src`, `@shared` to `shared/`. Vite additionally maps `@assets` to `attached_assets`. Vite's `root` is `client/`, and the production build lands in `dist/public`.

There are **no client-side tests**. `vitest.config.ts` sets `include: ["server/**/*.test.ts", "server/**/*.spec.ts"]` and `environment: "node"`. The client's accessibility invariants are nonetheless enforced — `server/accessibility.test.ts` reads client source files as text with `readFileSync` and asserts on string literals. That is a real safety net with a real cost: renaming an asserted literal (`"Toggle navigation"`, `"Change language"`, `"Change theme"`, `"{precise}"`, `"{entry.formula}"`, `aria-pressed`, `overflow-x-auto`, `tabIndex={0}`) fails the suite even when the guarantee still holds.

## Bootstrap: `main.tsx`

The root render is two providers deep, tRPC outside react-query:

```tsx
createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
```

The tRPC client is a single `httpBatchLink` pointed at `/api/trpc`, with `superjson` as the transformer and a custom `fetch` that forces `credentials: "include"` so the session cookie travels with every request.

`client/src/lib/trpc.ts` is four lines, and it is the whole type story:

```ts
import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "../../../server/routers";
export const trpc = createTRPCReact<AppRouter>();
```

The relative import of `AppRouter` (a type-only import, so nothing server-side is bundled) gives the client end-to-end inference over every procedure with no codegen step. Change a procedure's input on the server and `tsc --noEmit` fails in the page that calls it.

### Query defaults, and what they were defending against

```ts
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
      retryDelay: attempt => Math.min(1_000 * 2 ** attempt, 8_000),
    },
  },
});
```

Every one of these overrides an unhelpful default:

| Option | Why |
| --- | --- |
| `staleTime: 60_000` | react-query defaults to `0`, so every remount refetched. 60 s of staleness is at or inside every server-side cache TTL except the order book's, which is 30 s. |
| `refetchOnWindowFocus: false` | This is the important one. Each page picks a `refetchInterval` matched to its provider's cache TTL; a refetch on every tab switch defeated those choices and spent free-tier quota re-fetching data the server was about to serve from cache anyway. |
| `refetchOnReconnect: true` | Kept on: coming back from an offline gap is a genuine reason to be stale. |
| `retry: 1` | A provider that just refused is unlikely to answer an instant retry, and every page renders an explicit error state rather than hanging. |
| `retryDelay` | Exponential, capped at 8 s. |

A consequence worth internalising: `refetchInterval` is not the only refresh trigger. A query with a 12-hour interval still refetches on mount and on reconnect once it is past 60 s of staleness.

Errors are logged centrally by subscribing to both the query cache and the mutation cache — except unauthorised errors, which are swallowed:

```ts
const isUnauthorized = (error: unknown) =>
  error instanceof TRPCClientError && error.message === UNAUTHED_ERR_MSG;
```

`UNAUTHED_ERR_MSG` lives in `shared/const.ts`, so the client matches the exact string the server throws rather than a copy of it. Signed-out browsing is a normal state — every public page works without a session — so an unauthorised query is not an incident. The sign-in dialog is opened by the control the reader actually clicked, never by a background failure.

## The provider stack, and why the order is not arbitrary

```tsx
<ErrorBoundary>
  <ThemeProvider defaultTheme="terminal">
    <LanguageProvider>
      <MarketProfileProvider>
        <CurrencyFromProfile>
          <TooltipProvider>
            <CommandPaletteProvider>
              <Toaster />
              <Router />
```

Three of those nestings are load-bearing and must not be reshuffled.

**`ErrorBoundary` sits above `ThemeProvider` and `LanguageProvider`** so it can catch a crash *inside* those providers. That is why it cannot call `useLanguage` — it has no provider above it — and instead reads the persisted locale straight from storage:

```ts
function isIndonesianLocale(): boolean {
  try { return (localStorage.getItem("finlens-locale") ?? "id-ID") !== "en-US"; }
  catch { return true; }
}
```

**`CurrencyProvider` must sit below `MarketProfileProvider`**, because the reader's home market seeds the default display currency. `App.tsx` bridges the two with a dedicated component rather than hoisting the dependency:

```tsx
function CurrencyFromProfile({ children }: { children: React.ReactNode }) {
  const { homeCurrency } = useMarketProfile();
  return <CurrencyProvider homeCurrency={homeCurrency}>{children}</CurrencyProvider>;
}
```

**`CommandPaletteProvider` must sit below `LanguageProvider` and `ThemeProvider`**, because the palette both reads and writes locale and theme (`const { isIndonesian, setLocale, locale } = useLanguage();` and `const { setTheme, preference } = useTheme();`). `Toaster` is in the same position for the same reason — it calls `useTheme()` to follow FinLens's own appearance.

Every `use*` hook throws a named error when called outside its provider (`useTheme must be used within ThemeProvider`, and the equivalents in `LanguageContext`, `CurrencyContext`, `MarketProfileContext`, `CommandPalette`), so a bad move in the stack fails loudly rather than rendering a subtly wrong screen.

## Routes

Routing is wouter's `Switch`/`Route`. `App.tsx` declares a `ROUTES` array of 14 entries plus a catch-all, and every route — including the 404 — is wrapped in `DashboardLayout`, so a mistyped URL still leaves the reader with navigation instead of a dead end.

| Path | Page component | Primary tRPC procedures | Refresh |
| --- | --- | --- | --- |
| `/` | `Home` | `market.dashboard` | 60 s |
| `/global` | `GlobalMarkets` | `market.global` | 3 min |
| `/report` | `Report` | `reports.summary`, `intelligence.globalMacro` | 5 min; macro `staleTime` 12 h |
| `/markets` | `Markets` | `market.detail`, `intelligence.macro`, `watchlist.add` | 60 s; macro 30 min |
| `/screener` | `Screener` | `screener.run`, `screener.options` | 60 s; options `staleTime` Infinity |
| `/analysis` | `Analysis` | `analysis.instrument`, `analysis.fundamentalScores` | 15 min |
| `/research` | `Research` | `market.detail`, `market.earnings` | 12 h |
| `/peers` | `Peers` | `market.peerComparison` | 12 h |
| `/fx` | `FxLab` | `fx.rates`, `fx.history`, `fx.correlation` | 1 h; history and correlation 15 min |
| `/intelligence` | `Intelligence` | `intelligence.news`, `intelligence.newsFilters` | 15 min; filters `staleTime` Infinity |
| `/flows` | `Flows` | `sentiment.crypto`, `sentiment.equity`, `flow.pairs`, `flow.orderBook`, `flow.arbitrage`, `onchain.overview`, `narrative.rotation` | 30 min / 15 min / Infinity / 60 s / 60 s / 5 min / 30 min |
| `/earnings` | `Earnings` | `market.earnings` | 12 h |
| `/calendar` | `Calendar` | `intelligence.economicCalendar`, `intelligence.earningsCalendar` | 6 h / 12 h |
| `/workspace` | `Workspace` | `watchlist.list/add/remove`, `portfolio.overview/add`, `alerts.list/add` | portfolio 60 s |
| *(anything else)* | `NotFound` | — | — |

Components issue their own queries too, and those intervals follow the same TTL-matching discipline: `YourMarketsPanel` → `profile.markets` (3 min), `MacroStructure` → `analysis.correlation` and `analysis.sectorRotation` (30 min), `CorporateActions` → `analysis.corporateActions` (12 h), `CommandPalette` and `InstrumentSearch` → `market.search`, `CurrencyContext` → `fx.rates`, `MarketProfileContext` → `profile.catalogue`, `useAuth` → `auth.me` / `login` / `register` / `logout`.

`Workspace` gates each user-scoped query on `enabled: Boolean(user)`, so a guest never fires them and never sees an unauthorised error.

Two routing details are easy to trip over:

- **Only `/markets` is deep-linkable.** It reads `?symbol=` through wouter's `useSearch()` — not `window.location.search` — because the URL is the single source of truth for which instrument is shown. An earlier version recomputed the parameter from `window.location.search` on every render while an effect copied it back into state, which meant selecting a different instrument re-ran the effect with the stale parameter and immediately reverted the selection. `Analysis`, `Research`, `Earnings` and `Peers` hold their symbol in component state with hardcoded initial values (`"BBCA.JK"`, `"AAPL"`, `"AAPL"`, `["AAPL", "MSFT", "NVDA"]`) and cannot be linked to a symbol.
- **wouter is patched.** `patches/wouter@3.7.1.patch` makes `Switch` publish its route paths on `window.__WOUTER_ROUTES__`. `package.json` declares the dependency as `^3.3.5` while the patch pins 3.7.1, so a bump past 3.7.1 will fail the patch apply.

### Navigation

`client/src/components/navigation.ts` is the single source of truth. It exports `NAV_SECTIONS` — four sections grouped by *task* rather than by data type, so a newcomer can find things by what they are trying to do:

| Section | ID / EN label | Pages |
| --- | --- | --- |
| `orient` | Orientasi / Orient | `/`, `/global`, `/report` |
| `analyse` | Analisis / Analyse | `/markets`, `/screener`, `/analysis`, `/research`, `/peers`, `/fx` |
| `context` | Konteks / Context | `/intelligence`, `/flows`, `/earnings`, `/calendar` |
| `personal` | Milik Saya / Mine | `/workspace` |

Every `NavItem` carries a bilingual `label` and a bilingual one-line `hint`. Both the sidebar and the command palette read from this file, so **one entry adds a page to both**. `ALL_NAV_ITEMS` (flattened) and `findNavItem(path)` are also exported; `DashboardLayout` uses the latter for the mobile header title, and `NotFound` renders the former as its list of destinations.

### The chrome

`DashboardLayout` splits in two: the default export mounts `SidebarProvider` with `--sidebar-width: 260px`, and `DashboardLayoutContent` renders the chrome. That chrome is a collapsible icon sidebar built from `NAV_SECTIONS`, a sticky 56 px header, a skip link to `#finlens-main`, and the page body inside a **second, compact `ErrorBoundary`** — a panel that throws leaves the sidebar and header usable instead of blanking the terminal. The main container is capped at `max-w-[var(--page-max)]` (1680 px).

Collapsed section state persists under `finlens-nav-sections`, where *absent means open*, so a section added later shows up rather than hiding. A folded section holding the current page shows a dot indicator so the reader is not lost.

The header search control is rendered as a fake input rather than a button, so it reads as "search" at a glance, and it shows `⌘K` on Mac and `Ctrl K` elsewhere. To its right sit the four display controls in fixed order — `MarketProfileSwitcher`, `CurrencySwitcher`, `LanguageSwitcher`, `ThemeSwitcher` — all but the language switcher collapsing to icon-only on mobile via a `compact` prop driven by `useIsMobile()` (768 px breakpoint; returns `false` until the first effect runs).

`DashboardLayoutSkeleton.tsx` exists in the components folder but is imported by nothing. It is not part of the loading path.

### Two search surfaces

They are easy to conflate, so: the **command palette** (`CommandPalette.tsx`) is provider-scoped, opens on `Cmd/Ctrl+K` (toggle) or `/` when the reader is not typing in an input, textarea or contenteditable, and navigates away — selecting an instrument goes to `/markets?symbol=<encoded>`. Beyond instrument results it offers Recent, Try an instrument (six starters), Go to (every nav item), Theme (all five palettes plus Follow system), and Display (the two locales). It sets `shouldFilter={!isSearching}` because cmdk filters client-side by default, which would hide server results whose labels do not literally contain the query.

The **inline `InstrumentSearch`** is page-local autocomplete with no navigation, and requires two characters before firing — a single letter matched almost everything and spent a provider request per keystroke.

The only thing they share is the `finlens-search-history` localStorage key (8 entries max), so a symbol looked up in one appears in the other.

## The shared ui-kit

`client/src/components/ui-kit.tsx` exports exactly seven primitives. They exist so loading, error and empty states look and behave identically everywhere, which the data-integrity policy requires each panel to have. All 15 pages import from it, as do `CorporateActions`, `FundamentalMatrix`, `MacroStructure` and `YourMarketsPanel`.

Keep this distinct from `client/src/components/ui/`, which holds 53 vendored shadcn/ui "new-york" primitives generated per `components.json`. The ui-kit is FinLens's own vocabulary; `ui/` is the library underneath it.

| Primitive | Use it for | Notes |
| --- | --- | --- |
| `Panel` | Every bordered content block | Renders a `<section class="panel">` |
| `PanelHeader` | The eyebrow + title bar inside a panel | The `action` slot is width-capped: an uncapped wide action (the six pair buttons on Capital Flows) could not shrink and pushed the page into horizontal scroll at 375 px |
| `PageHeader` | The top of every page | Renders the `RefreshStatus` pill only when `updatedAt`, `loading` or `error` is passed, so a data-free page (the 404) shows no permanent "awaiting refresh" state |
| `StateBlock` | Loading, error and empty states | Exactly three variants (`"loading" \| "error" \| "empty"` → `Loader2` / `AlertTriangle` / `Inbox`); sets `role="alert"` on error and `aria-busy` on loading |
| `RangeBar` | Where a price sits in its 52-week range | `role="img"` with a bilingual `aria-label`, and prints low / percentile / high beneath the bar so position is readable without the visual |
| `Sparkline` | A compact trend line beside a number | Deliberately decorative: `aria-hidden`, no axis, no labels, and an em-dash when given fewer than two points. The same information must be available numerically nearby |
| `Stat` | A labelled number with an optional delta | Its value is a `div`, not a `p`, because callers pass rich block content such as `RangeBar` |

Two more components are effectively part of this vocabulary:

**`RefreshStatus`** is the provenance pill. It is not decoration — the data-integrity policy requires each number to carry a visible as-of time, so a panel without one is incomplete. It has four states (unavailable / refreshing / updated *relative time* / awaiting refresh), is `aria-live="polite"`, and turns green *only* when there is a timestamp or an in-flight refresh. With no timestamp it stays neutral rather than signalling health it cannot vouch for.

**`InfoTip` / `MetricLabel` / `PlainNote`** (`InfoTip.tsx`) explain a metric in place, in the reader's language, from `lib/glossary.ts`. `MetricLabel` is the standard way to caption a number. `PlainNote` is an always-visible plain-language or disclaimer line.

Every tooltip renders the whole explanation — plain reading, precise definition, the formula FinLens actually computes, and the source — **unconditionally**. FinLens used to gate this behind a Beginner/Expert "insight level"; that feature is deleted. Hiding the formula behind a mode meant the people who needed it never found it, and hiding `PlainNote` in beginner mode hid exactly the sentences a professional reader needs in order to know what a heuristic label does *not* assert. `server/accessibility.test.ts` keeps it deleted: it asserts `InfoTip.tsx` contains `{precise}` and `{entry.formula}` and that neither it nor `DashboardLayout`, `CommandPalette`, `Report`, `Markets`, `Intelligence` or `Analysis` mentions `useInsightLevel`.

The trigger is a real focusable `<button>` with a bilingual `aria-label` ("Penjelasan: X" / "Explain: X"), so the explanation is reachable by keyboard and on touch, where hover does not exist. The icon stays 16 px but a `before:-inset-2` pseudo-element extends the pointer target past the 24 px minimum — growing the icon itself would coarsen every dense metric row it sits in.

`lib/glossary.ts` holds 44 entries, each with bilingual `term`, `beginner` and `expert` text plus optional `formula` and `source`. It exports `GLOSSARY`, `GlossaryKey` and `glossaryKeys`. Note that the file's own header comment is stale: it still describes the beginner/expert split as the contract "the Beginner/Expert insight level uses" and says `formula` is "shown to expert readers only". The *data shape* survived the deletion; the mode did not.

## Formatting

`lib/format.ts` is the only place numbers become strings, and `lib/utils.ts` is nothing but the standard shadcn `cn` helper.

The core rule: `EMPTY = "—"`. Every numeric formatter opens with `if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;`, and the date and time formatters with `if (!value) return EMPTY;`, so a missing number renders as an explicit em-dash rather than a misleading zero. That is the data-integrity policy expressed in a single guard clause.

Beyond that:

- Fractional precision scales with magnitude — 6 dp below 1, 4 dp below 10, otherwise 2 — so an FX rate gets 4 dp and an index gets 2.
- `formatPercent` and `formatSigned` use `signDisplay: "exceptZero"`, because +0.4 % and −0.4 % must never look alike.
- `formatCurrency` drops decimals for IDR and for any magnitude ≥ 10 000, and falls back to `"<number> <code>"` when `Intl` throws on a code it does not recognise (some crypto and index pseudo-currencies).
- Direction is a three-value type (`up` / `down` / `flat`) with three lookup maps: `directionTextClass`, `directionBadgeClass`, and `directionSymbol` (`▲ ▼ •`). **Colour alone must never carry the meaning** — pair the class with the arrow or an explicit sign.

One sharp edge: `formatNumber` sets `minimumFractionDigits: options?.maximumFractionDigits ?? fractionDigitsFor(value)`. Passing only `maximumFractionDigits` therefore pins the minimum to the same value, forcing exact-width output. Treat the two options as coupled, not independent.

## Theming

Five palettes are declared once, in a `THEMES` const in `ThemeContext.tsx`. Each entry carries an id, an appearance, a bilingual label, a bilingual hint, and a two-colour `swatch` used by the picker chip.

| id | Appearance | Label (EN / ID) |
| --- | --- | --- |
| `terminal` | dark | Terminal / Terminal |
| `midnight` | dark | Midnight / Tengah Malam |
| `graphite` | dark | Graphite / Grafit |
| `light` | light | Daylight / Terang |
| `paper` | light | Paper / Kertas |

Note that the `light` palette is *presented* as "Daylight". `"system"` is a preference, not a palette: it resolves to `terminal` when the OS is dark and `light` when it is not, via the named constants `SYSTEM_DARK` and `SYSTEM_LIGHT`. The provider subscribes to `prefers-color-scheme`, so a `system` reader flips without a reload.

### Three stamped attributes, two axes

The theme effect stamps three things on `<html>`, plus `style.colorScheme`:

```ts
root.dataset.theme = theme;                          // which palette
root.dataset.appearance = appearance;                // "dark" | "light"
root.classList.toggle("dark", appearance === "dark");
root.style.colorScheme = appearance;                 // native controls, scrollbars
```

The two *axes* are `[data-theme]` and `[data-appearance]`. Tailwind's `dark:` variant is redefined in `index.css:17` to key off the attribute, not the class:

```css
@custom-variant dark (&:is([data-appearance="dark"] *));
```

The `.dark` class is therefore not redundant with the attribute — it has exactly one consumer in the whole client, the vendored shadcn chart primitive, whose injected `<style>` block prefixes its dark selector with `.dark` (`ui/chart.tsx:7`: `const THEMES = { light: "", dark: ".dark" }`). Remove the class and chart series colours break, silently and only there.

`LanguageProvider` stamps a fourth root attribute, `lang`, on every locale change.

### Anti-flash, and the duplication it costs

`ThemeProvider` applies the attributes in an *effect*, which runs after the browser has already painted — a reader on a light theme would see a dark flash on every load. `client/index.html` therefore runs a synchronous IIFE in `<head>`, before the module script, that mirrors the provider's resolution rules and stamps the same attributes pre-paint. It hardcodes its own palette→appearance map and its own `system → terminal|light` rule.

**Adding a sixth theme means editing both `ThemeContext.tsx` and `index.html`.** Nothing enforces it; the file says "keep the two in sync" and that is the entire guarantee.

There is also a CSS-level backstop for the case where the inline script does not run: `:root:not([data-theme])` in `index.css` defines 11 tokens of the terminal palette. It is a first-paint fallback, not a sixth theme.

### Preference resolution and persistence

`?theme=` query parameter first, then `localStorage["finlens-theme"]`, then the `defaultTheme` prop (`"terminal"`, set in `App.tsx`). The storage read is wrapped in try/catch because `localStorage` *throws* rather than returning null when site data is blocked — private browsing, sandboxed iframes, third-party cookie blocking. The inline script uses the same order with a hardcoded `terminal` fallback.

Switching themes adds a `theme-transition` class to `<html>` for 220 ms, so the crossfade is paid for only during the swap rather than as a permanent global transition rule. The matching CSS lives inside a `prefers-reduced-motion: no-preference` guard.

`useTheme()` returns `{ preference, theme, appearance, isDark, setTheme, toggleAppearance, themes }`. `theme` is never `"system"`. `toggleAppearance` is exported but currently has no consumers, and it is lossy by design — it jumps to the canonical `light`/`terminal` palettes rather than staying in the reader's chosen family.

### The token layer

`index.css` carries the whole design system: an `@theme inline` block mapping Tailwind's `--color-*` utilities onto raw `--*` variables, one `[data-theme="…"]` block per palette, a base layer, and a components layer. The token vocabulary groups into surfaces and text; three elevation layers (`surface`, `surface-raised`, `surface-sunken`); brand and intent (`primary`, `destructive`, `border`, `border-strong`, `input`, `ring`); market direction (`bull`, `bull-muted`, `bear`, `bear-muted`, `flat`); status (`warn`, `warn-muted`, `info`, `info-muted`); eight chart series plus `grid`; and eight sidebar tokens.

Spacing, radius and layout scale are on `:root` and identical across all five palettes — only colour varies. The scale is dashboard-grade: an 8 px base step rather than the 16 px default. `--radius: 0.75rem`, `--space-1` … `--space-6`, `--header-height: 3.5rem`, `--page-max: 1680px`.

Typography is two Google-hosted families bound to Tailwind's font tokens: Manrope (`--font-sans`) and JetBrains Mono (`--font-mono`), loaded from `client/index.html`.

The components layer defines the four classes the ui-kit builds on: `.panel` (`rounded-xl border border-border bg-card`), `.panel-sunken` (`rounded-lg border border-border bg-surface-sunken`), `.eyebrow` (10 px uppercase tracked label), and a `.container` with responsive padding. `.flex` is also patched to `min-height: 0; min-width: 0`.

Three base-layer rules matter to every screen:

- **Tabular figures** are forced on `.tabular` and on every `table td`/`th`, because financial figures must align digit-for-digit down a column.
- **A global `:focus-visible` outline** against `--ring`. The accessibility test asserts the stylesheet matches `/:focus-visible\s*\{[^}]*outline:/` and contains no `outline: none` or `outline: 0` anywhere.
- **Every keyframe animation** (`finlens-enter`, `finlens-stagger`, `flash-up`, `flash-down`) sits inside a `prefers-reduced-motion: no-preference` block. The test walks each `animation: finlens-*` rule and proves it has an enclosing guard. Live-value flashes reuse `--bull-muted` / `--bear-muted` rather than literal colours, so they follow the active palette.

**Components must never hardcode a palette value.** `text-white`, `bg-[#0b1020]` and friends are what forced the old `!important` light-mode overrides, which have been removed. The only `!important` left in the stylesheet is inside the 180 ms theme-transition rule. Seven literal palette classes remain in the tree, all inside vendored `components/ui/` primitives (`bg-black` overlays in alert-dialog / dialog / drawer / sheet, `text-white` on the destructive button and badge, `bg-white` on the slider thumb); the rule holds for FinLens's own pages and components.

## Language

Two locales, `id-ID` and `en-US`, Indonesian by default. Resolution order is `?locale=` then `localStorage["finlens-locale"]` then `"id-ID"`, with the whole read in one try/catch — `LanguageProvider` sits above the router, so an unguarded storage throw took the entire terminal down to the error boundary.

`useLanguage()` returns `{ locale, setLocale, t, isIndonesian }`. `t(key)` is a flat lookup with the key itself as the fallback, over a `copy` dictionary of 21 keys per locale (both locales define the identical key set).

**Be honest about how bilingual copy is actually written.** Only four of the 21 dictionary keys are consumed anywhere — `live`, `guest`, `signIn`, `signOut`, all four in `DashboardLayout`. Everything else in the UI is an inline `isIndonesian ? … : …` ternary, across 32 files; `Analysis.tsx` alone has 63. `CLAUDE.md` states a preference for the dictionary over new inline ternaries, but as things stand the dictionary is effectively vestigial and the ternary is the working pattern. What is *not* negotiable either way is the rule underneath both: **every user-facing string ships in Indonesian and English.** That includes `aria-label`s, tooltip text, empty-state copy, and error messages — see `RangeBar`'s `aria-label`, `InfoTip`'s "Penjelasan: X" / "Explain: X", and `RefreshStatus`'s four labels.

The locale string is fed straight into `Intl` by every formatter in `lib/format.ts`, so switching language changes number grouping, date style and relative time as well as prose.

The language switcher itself is a private component inside `DashboardLayout` rather than a shared file: an icon + code dropdown labelled "Ganti bahasa" / "Change language", showing `ID` or `EN`.

Two known gaps: `client/index.html` hardcodes `<html lang="id">` and is only corrected after `LanguageProvider`'s effect runs — unlike the theme, the locale has no pre-paint stamp. And `<meta name="theme-color" content="#0d1117">` is a fixed near-black that does not follow the active palette.

## Display currency

Instruments are quoted in their home currency — BBCA.JK in IDR, Toyota in JPY, ASML in EUR — which makes cross-market comparison hard. `CurrencyContext` lets the reader pick one currency and see every monetary figure in it. `DISPLAY_CURRENCIES` holds 33 entries, each with a bilingual name and a symbol, ordered deliberately: IDR first, then USD, EUR, GBP, JPY, then the rest by region. The list is as wide as the market catalogue on purpose — a reader in Riyadh or São Paulo should be able to read the whole app in their own money, not only in the handful of reserve currencies.

### What converts, and what must never

This is the rule that keeps the app from displaying nonsense, and it is stated verbatim in the context's own doc comment:

- **Convert:** prices, market cap, revenue, earnings, cash, debt, EPS, dividends.
- **Never convert:** ratios (P/E, debt/equity), percentages, share counts and volume, and **index levels** — the S&P 500 at 7,711 is an index value, not 7,711 US dollars, so restating it in rupiah would be meaningless.

The rule is enforced by one predicate:

```ts
export function isMonetaryInstrument(instrumentType: string | null | undefined, symbol?: string): boolean {
  const type = (instrumentType ?? "").toUpperCase();
  if (type === "INDEX" || type === "CURRENCY") return false;
  if (symbol && (symbol.startsWith("^") || symbol.includes("=X"))) return false;
  return true;
}
```

Callers reach it through **`useMoney()`**, which is the mandatory path for monetary values: `money()`, `compactMoney()`, `instrumentValue()`, `displayCurrency()`. `instrumentValue()` routes non-monetary instruments to `formatNumber` and never converts them. Values that are *not* money keep using the plain formatters in `lib/format` directly.

### Mechanics

`null` is a first-class preference meaning "native" — every instrument stays in its own currency. The stored value is tri-state: an **absent** key means "never chosen", so the home market can seed the default; `"native"` is the literal string written for a deliberate `null`; anything else is a currency code. Only a real choice is written back, which is what lets a later home-market change still move the default without ever overriding a deliberate one.

Three provider codes are quoted in minor units and are divided down before anything else happens: `GBp` → GBP ÷ 100, `ZAc` → ZAR ÷ 100, `ILA` → ILS ÷ 100. London listings report pence, not pounds. This correction fires *even when the reader has chosen "native"* — so "native" means no FX conversion, not no transformation.

Conversion runs through one USD-based rate table (`fx.rates` with `base: "USD"`, `staleTime` one hour, focus-refetch off). Converting A→B is A→USD→B, so a currency switch is instant and needs no refetch. When the table does not cover a currency, `convert()` returns the value in its own units with `converted: false` rather than mis-stating it. `CurrencySwitcher` mirrors that honesty in the UI: a currency the live table does not cover is rendered **disabled** with a "kurs tidak ada" / "no rate" note rather than being offered and then silently failing.

Conversion uses today's spot rate for everything. For a live price that is correct; for a figure from an old annual report it is an approximation, and the picker prints that caveat whenever conversion is active, along with `ratesSource` — the provider's own description of where the rates came from. `ratesUpdatedAt` is the provider's as-of time, not FinLens's fetch time.

## Market profile

FinLens is useless as a generic world terminal: someone in Jakarta cares about the IHSG, the rupiah and Bank Indonesia; someone in Frankfurt cares about the DAX and the ECB. `MarketProfileContext` holds the reader's answer — a home market plus any other markets they follow — and the app orients around it: which board comes first, which currency amounts default to, which news and economic events count as local.

**The choice is never inferred silently.** A browser time zone can produce a *suggestion* only, from a hand-written `ZONE_TO_MARKET` map listing 50 IANA zones that map unambiguously to one catalogue market. A zone that is missing simply means no suggestion, which is a better outcome than a confident wrong guess. The reader confirms before anything is stored, because getting this wrong changes every number they read.

The provider exposes `home`, `watched`, `ordered` (home first, then watched — the order every board should use), `configured`, `suggestion`, `catalogue`, `entryOf`, `homeCurrency`, `setHome`, `toggleWatched`, `setProfile`, `reset` and `loading`, across three storage keys (`finlens-home-market`, `finlens-watched-markets` as a JSON array, `finlens-market-profile-set` as `"1"`). `setHome` removes the new home from the watched list — a market cannot be both home and "also watched", which would show it twice.

The catalogue itself is server metadata, fetched once from `profile.catalogue` with `staleTime: Infinity` and no focus refetch. `MarketProfileSwitcher` force-opens the profile dialog on first visit — gated on `!loading` so it opens with content rather than skeletons — because leaving it unset would mean quietly defaulting a reader in Jakarta to a US-centric view.

## Client storage

Eight keys, all read and written inside try/catch, all best-effort — every context degrades to an in-memory session rather than failing.

| Key | Owner | Holds |
| --- | --- | --- |
| `finlens-theme` | `ThemeContext` | Theme preference (may be `"system"`) |
| `finlens-locale` | `LanguageContext` | `id-ID` or `en-US` |
| `finlens-display-currency` | `CurrencyContext` | Currency code, `"native"`, or absent |
| `finlens-home-market` | `MarketProfileContext` | ISO country code |
| `finlens-watched-markets` | `MarketProfileContext` | JSON array of codes |
| `finlens-market-profile-set` | `MarketProfileContext` | `"1"` once confirmed |
| `finlens-nav-sections` | `DashboardLayout` | Folded sidebar sections (absent = open) |
| `finlens-search-history` | `CommandPalette` + `InstrumentSearch` | Up to 8 recent symbols |

(`finlens-main` is the DOM id targeted by the skip link, not a storage key.)

## Auth

`useAuth()` wraps `auth.me` / `login` / `register` / `logout`. `me` is queried with `retry: false`, no focus refetch, and `staleTime` 5 min. Every successful login, register or logout calls `utils.invalidate()` — refetching rather than writing the response into the cache, so every user-scoped query (watchlist, portfolio, alerts) re-runs as the new user. Logout additionally sets `auth.me` to `null` in its `onSuccess` before that invalidation, and swallows a failed mutation, because a failed logout still means the client should forget the session.

`SignInDialog` enforces a 10-character minimum password client-side, mirroring the server rule in `auth.register` (`z.string().min(10).max(200)`).

## Error handling

`ErrorBoundary` is mounted twice: once at the root of `App`, and once in `compact` mode around the page body inside `DashboardLayout`. On a crash it generates a short uppercase reference id, records the timestamp, and logs the id, pathname, error and component stack to the console — previously the boundary recorded nothing at all, so a crash left no trace once the reader closed the tab. The raw stack is only rendered under `import.meta.env.DEV`. The primary action clears the boundary state rather than reloading, because a reload re-enters the same deterministic crash; the secondary action navigates to `/`.

## Conventions a new screen must follow

1. **Start from `PageHeader`.** Pass `eyebrow`, `title`, a bilingual `description`, and — for any page with data — `updatedAt`, `loading` and `error`, so the provenance pill renders. A page whose numbers carry no visible as-of time is incomplete.
2. **Wrap every content block in `Panel` + `PanelHeader`.** Use `Stat` for labelled figures, `RangeBar` for 52-week position, `Sparkline` only as decoration beside a number that is also stated numerically.
3. **Render all three states with `StateBlock`.** Loading, error and empty. A panel must never collapse to nothing — a missing provider has to be visible *as* a missing provider, never as a blank space or a zero.
4. **Never fabricate a number.** Missing data goes through `lib/format`, which renders `EMPTY` (`—`). Do not substitute `0`, do not average around a hole, do not carry a stale figure forward without saying so.
5. **Money goes through `useMoney()`.** `money`, `compactMoney`, `instrumentValue`. Ratios, percentages, share counts and index levels use `lib/format` directly and must never be converted.
6. **Use semantic tokens only.** `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `text-bull` / `text-bear`. No `text-white`, no `bg-[#…]`. If you need a colour that does not exist, add a token to `index.css` for all five palettes rather than a literal to one component.
7. **Never let colour carry meaning alone.** Pair `directionTextClass` with `directionSymbol` or an explicit sign.
8. **Ship every string in Indonesian and English** — prose, `aria-label`s, tooltips, empty states, error messages.
9. **Explain the metrics.** Caption numbers with `MetricLabel`, add a glossary entry if the term is new, and use `PlainNote` for anything a heuristic label does *not* assert. Explanations are unconditional; there is no audience mode to hide detail behind.
10. **Match `refetchInterval` to the server's cache TTL** for the procedure you are calling. A shorter interval spends free-tier quota re-fetching what the server would have served from cache anyway.
11. **Gate user-scoped queries** on `enabled: Boolean(user)`.
12. **Register the page in `navigation.ts`** with a bilingual label and hint. That one entry puts it in the sidebar and the command palette, and in the 404 page's destination list.
13. **Keep accessibility intact.** Do not remove the focus ring. Put every animation inside a `prefers-reduced-motion: no-preference` guard. Give icon-only controls an `aria-label`, `aria-pressed` to toggles, and wrap wide tables in `overflow-x-auto` so the panel scrolls rather than the page body. `server/accessibility.test.ts` checks several of these by reading your source as text.
14. **No investment advice.** Signals and regime labels are transparent heuristics over visible indicators, and the screen must say so.
