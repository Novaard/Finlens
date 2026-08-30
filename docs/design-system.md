# FinLens design system

This is the visual and interaction contract every FinLens screen follows: the token layer, the five
palettes, the shared primitives, and the invariants a new screen has to satisfy. It is the companion
to [`docs/frontend.md`](frontend.md), which covers the React plumbing — provider order, routing,
query configuration, and the currency and market-profile systems. Where the two overlap, this
document is about what a screen looks like and frontend.md is about how it is wired.

Everything below was read out of `client/src/index.css`, `client/index.html`, and the components
named in each section.

## Principles

**Dense, but never ambiguous.** FinLens is a data terminal, not a marketing page. The spacing scale
steps in 8px rather than the Tailwind default of 16px; page titles are 20px, panel titles 14px,
eyebrows 10px, and supporting copy 10–12px. The density is paid for by structure: every panel carries
an eyebrow and a title, and every page showing provider data carries an as-of pill in its
`PageHeader`.

**Every number is explained, and the explanation is unconditional.** Any metric a reader could
misread has an entry in `client/src/lib/glossary.ts` and an `InfoTip` next to it. The tooltip shows
the whole explanation at once: the plain reading, the precise definition, the formula FinLens
actually computes, and the source. There is no audience mode gating any of it (see
[Explanations](#explanations-infotip-metriclabel-plainnote)).

**Colour is never the only signal.** A direction is always accompanied by an arrow from
`directionSymbol` (`▲ ▼ •`) or by a signed number. The token block in `index.css` carries this rule
as a comment above the `bull`/`bear` definitions, because it is the one that gets forgotten.

**No panel disappears quietly.** Loading, error, and empty are all rendered explicitly through
`StateBlock`. A panel that collapses to nothing when its provider fails looks identical to a panel
with nothing to report, and the data-integrity rule in [`CLAUDE.md`](../CLAUDE.md) forbids that
ambiguity.

## The token layer

Every colour in the app resolves through a semantic token defined in `client/src/index.css`. An
`@theme inline` block maps Tailwind's `--color-*` utilities onto raw `--*` variables, and each
palette redefines only the raw variables under its own `[data-theme]` selector. That indirection is
the whole reason a palette can be swapped by changing one attribute.

| Group | Tokens |
| --- | --- |
| Surfaces | `background`, `surface`, `surface-raised`, `surface-sunken`, `card`, `popover` |
| Text | `foreground`, `muted-foreground`, `card-foreground`, `popover-foreground`, `accent-foreground`, `secondary-foreground` |
| Lines | `border`, `border-strong`, `input`, `ring` |
| Brand and intent | `primary`, `primary-foreground`, `destructive`, `destructive-foreground`, `accent`, `secondary` |
| Market direction | `bull`, `bull-muted`, `bear`, `bear-muted`, `flat` |
| Status | `warn`, `warn-muted`, `info`, `info-muted` |
| Charts | `chart-1` … `chart-8`, `grid` |
| Sidebar | `sidebar`, `sidebar-foreground`, `sidebar-primary`, `sidebar-primary-foreground`, `sidebar-accent`, `sidebar-accent-foreground`, `sidebar-border`, `sidebar-ring` |

Write `className="bg-card text-foreground border-border"`, never `className="bg-[#111827] text-white"`.
Hardcoded palette values are what forced the old `!important` light-mode overrides; those overrides
are gone and the only `!important` left in the stylesheet is inside the 180ms theme-transition rule.

The rule holds for FinLens's own pages and components. Seven literal palette classes survive inside
the vendored shadcn primitives under `client/src/components/ui/` — `bg-black` overlays in
`alert-dialog`, `dialog`, `drawer`, and `sheet`; `text-white` on the destructive `button` and
`badge`; and a `bg-white` `slider` thumb. Leave those alone unless you are rewriting the primitive.

Layout scale lives on bare `:root` and is identical across every theme, so only colour varies:

```css
:root {
  --radius: 0.75rem;
  --space-1: 0.25rem;  /* … through --space-6: 2rem */
  --header-height: 3.5rem;
  --page-max: 1680px;  /* what DashboardLayout's main container maxes out at */
}
```

## Themes

Five palettes are declared once, as a `const` array in `client/src/contexts/ThemeContext.tsx`, each
carrying its appearance, a bilingual label and hint, and a two-colour swatch for the picker chip.

| Id | Label (EN / ID) | Appearance | Character |
| --- | --- | --- | --- |
| `terminal` | Terminal / Terminal | dark | Near-black with an emerald instrument — the FinLens signature |
| `midnight` | Midnight / Tengah Malam | dark | Deep navy with azure, calmer for long sessions |
| `graphite` | Graphite / Grafit | dark | Neutral greys with amber, lowest colour fatigue |
| `light` | Daylight / Terang | light | Bright workspace, emerald instrument |
| `paper` | Paper / Kertas | light | Warm and low-glare, indigo instrument |

Note that the palette id `light` is presented to readers as **Daylight**; the id is not the label.

`system` is a preference, not a palette. It follows the OS and resolves to `terminal` when the OS is
dark and `light` when it is not, through two named constants (`SYSTEM_DARK`, `SYSTEM_LIGHT`). The
provider subscribes to the `prefers-color-scheme` media query, so a reader on `system` flips palette
without reloading.

### Three stamped attributes, two axes

The theme effect writes three things onto `<html>`, plus `style.colorScheme` so the browser paints
native form controls and scrollbars to match:

| Stamped | Purpose |
| --- | --- |
| `data-theme` | Which palette is active. Selects the `[data-theme="…"]` block in `index.css`. |
| `data-appearance` | `dark` or `light`. `index.css` redefines Tailwind's `dark:` variant as `@custom-variant dark (&:is([data-appearance="dark"] *))`, so `dark:` keys off this attribute — not off a media query and not off the class. |
| `.dark` class | Exists for exactly one consumer: the vendored shadcn chart primitive (`components/ui/chart.tsx`) injects a `<style>` block whose dark selector is prefixed `.dark`. Removing the class would silently break chart series colours and nothing else. |

The palette axis and the dark/light axis are independent, which is what lets three dark palettes and
two light ones share one set of `dark:` rules.

### The anti-flash script, and the duplication it costs

`ThemeProvider` applies `data-theme` in an effect, which runs after the browser has already painted.
A reader on a light theme would see a dark flash on every load. `client/index.html` therefore runs a
synchronous IIFE in `<head>`, before the module script, that resolves the preference and stamps the
same attributes before first paint.

That script duplicates the provider's logic by hand — its own `{terminal, midnight, graphite,
light, paper}` appearance map, its own `?theme=` → `localStorage` → default order, its own
`system → terminal | light` rule. **Adding or renaming a palette means editing both
`ThemeContext.tsx` and `index.html`.** Nothing enforces the pairing; the file says "keep the two in
sync" and that is the whole mechanism.

There is a second, weaker backstop for the case where the inline script does not run at all:
`:root:not([data-theme])` in `index.css` defines eleven terminal-palette tokens. It is not a sixth
theme — it is enough colour to render a plausible first paint, nothing more.

### Preference resolution

Both the provider and the inline script resolve in the same order: the `?theme=` query parameter
first, then `localStorage["finlens-theme"]`, then the fallback (the `defaultTheme` prop, which
`App.tsx` sets to `terminal`). Every storage access is wrapped in `try`/`catch`, because
`localStorage` throws outright — rather than returning `null` — when site data is blocked in a
sandboxed iframe or Safari's private mode.

One consequence worth knowing: the provider persists the resolved preference in an effect, so
loading a URL with `?theme=paper` writes `paper` to storage and it sticks after you drop the
parameter.

Switching themes adds a `theme-transition` class to `<html>` for 220ms. The matching CSS transitions
`background-color`, `border-color`, and `color` for 180ms, so only the swap pays for a global colour
transition instead of every hover on every screen paying for it permanently.

### Where a reader changes it

`ThemeSwitcher` in the header renders a dropdown grouped into "Dark themes" and "Light themes" by the
`appearance` field, each item showing its swatch and hint, with "Follow system" appended below a
separator. The same five palettes plus "Follow system" are also reachable from the command palette.

## Typography

Interface text is **Manrope**; numbers, code, and symbols are **JetBrains Mono**. Both are loaded
from Google Fonts in `client/index.html` and bound to `--font-sans` / `--font-mono` in the `@theme`
block.

Financial figures must align digit-for-digit down a column, so tabular numerals are forced globally
on the `.tabular` class and on every `table td` / `table th`:

```css
.tabular, table td, table th {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
}
```

## Shared primitives

`client/src/components/ui-kit.tsx` holds seven hand-written FinLens primitives. They exist so that
loading, error, and empty states look and behave identically everywhere — which the data-integrity
policy requires each panel to have. Every page under `client/src/pages/` imports from it.

| Primitive | What it is for |
| --- | --- |
| `PageHeader` | Page eyebrow, title, optional description, optional action, and the `RefreshStatus` pill |
| `Panel` | The standard card: `rounded-xl border bg-card`, rendered as a `<section>` |
| `PanelHeader` | Eyebrow, title, and an action slot that is allowed to wrap to its own row |
| `StateBlock` | The single loading / error / empty presentation |
| `RangeBar` | Where a price sits in its 52-week range, with the numeric bounds printed underneath |
| `Sparkline` | Compact trend line, deliberately decorative |
| `Stat` | A labelled number in a sunken tile, optionally tinted by direction |

Details that are easy to undo by accident:

- `StateBlock` takes exactly three variants — `loading`, `error`, `empty` — mapping to `Loader2`,
  `AlertTriangle`, and `Inbox`. It sets `role="alert"` on error and `aria-busy` while loading.
- `PageHeader` omits the provenance pill entirely unless at least one of `updatedAt`, `loading`, or
  `error` is passed, so a page with no data to refresh (the 404 route) does not sit in a permanent
  "awaiting refresh" state.
- `RangeBar` is `role="img"` with a bilingual `aria-label` stating the percentile, and prints
  low / percentile / high as text.
- `Sparkline` is `aria-hidden` with `focusable="false"`: it carries no axis and no labels, and the
  same information is available numerically in the change column beside it. Fewer than two points
  renders the em-dash.
- `Stat` renders its value in a `div`, not a `p`, because callers pass block content such as
  `RangeBar` and a block element inside a paragraph is invalid HTML.

Three component-layer classes back these up, defined in `index.css`: `.panel`
(`rounded-xl border border-border bg-card`), `.panel-sunken`
(`rounded-lg border border-border bg-surface-sunken`), and `.eyebrow` (10px uppercase, tracked,
muted).

Do not confuse `ui-kit.tsx` with `client/src/components/ui/`, which holds the generated shadcn
"new-york" primitives. New FinLens surfaces compose ui-kit; ui/ is vendored.

### The provenance pill

`RefreshStatus` (`components/RefreshStatus.tsx`) is not decoration. The data-integrity policy
requires every number to carry a visible as-of time, so a data page without one is incomplete. It is
reached only through `PageHeader` — one pill per page, not per panel. It has four states (data
source unavailable, refreshing, "Updated <relative time>", awaiting refresh) and is
`aria-live="polite"`, so refresh chatter does not interrupt a screen reader mid-sentence.

Green is reserved for "we know when this data is from". With no timestamp and no in-flight refresh
the pill stays neutral rather than signalling health it cannot vouch for.

## Explanations: `InfoTip`, `MetricLabel`, `PlainNote`

FinLens used to split every explanation across a Beginner/Expert "insight level" switch. **That
feature is deleted.** There is no `useInsightLevel` hook, no audience toggle in the chrome, and no
explanation anywhere in the client that is gated on who is reading.

What replaced it is simpler: every explanation renders unconditionally.

- `InfoTip` shows the whole glossary entry in one tooltip — the term, the plain-language reading
  (`glossary.beginner`), the precise definition (`glossary.expert`), then the formula and the source
  where the entry has them. A reader who opened a tooltip has already asked for the detail, and
  hiding the formula behind a mode only meant the people who needed it never found it.
- `PlainNote` — formerly rendered only in beginner mode — is now always visible. Those short lines
  are the disclaimers: what a heuristic label does *not* assert. A professional reader needs them at
  least as much as a beginner does. Ten of the fifteen page files use it.
- `MetricLabel` pairs a glossary term with its `InfoTip` and is the intended way to caption a number.
  It currently has no callers outside `InfoTip.tsx`; pages compose a label and an `InfoTip` by hand.

The trigger is a real focusable `<button>` with a bilingual `aria-label` ("Penjelasan: X" /
"Explain: X"), so the explanation is reachable by keyboard and on touch, where hover does not exist.
The icon stays 16px but a `before:-inset-2` pseudo-element extends the pointer target past the 24px
minimum — growing the icon itself would coarsen every dense metric row it sits in.

`server/accessibility.test.ts` guards the deletion. It asserts that `InfoTip.tsx` contains
`{precise}` and `{entry.formula}` and that neither it nor `DashboardLayout`, `CommandPalette`,
`Report`, `Markets`, `Intelligence`, or `Analysis` re-introduces `useInsightLevel`.

The glossary itself holds 44 entries across nine sections (technical, price/market, fundamentals,
macro, FX, portfolio, news, data quality, quantitative). Ten carry a `formula` and five carry a
`source`. Both the `beginner` and `expert` fields survive as the two paragraphs of one tooltip — the
data shape outlived the mode.

> The header comment in `client/src/lib/glossary.ts` is stale. It still describes the beginner/expert
> split as "the same progressive-disclosure contract the Beginner/Expert insight level uses" and says
> `formula` is "shown to expert readers only". Neither is true any more; trust `InfoTip.tsx` and the
> test, not the comment.

## Navigation chrome

`client/src/components/navigation.ts` is the single source of truth for navigation: four sections —
Orient, Analyse, Context, Mine — holding fourteen items between them, each with a bilingual label and
a one-line bilingual `hint`. Both the sidebar and the command palette read from it, so adding one
entry adds the page to both. It also exports `ALL_NAV_ITEMS` and `findNavItem(path)`, used for the
mobile header title and the 404 page.

`DashboardLayout` mounts a `SidebarProvider` with `--sidebar-width: 260px` and renders an
icon-collapsible sidebar, a sticky 56px header, a skip-to-main-content link, and the page inside a
second, compact `ErrorBoundary` so a panel that throws leaves the sidebar and header usable instead
of blanking the terminal.

**Navigation sections are collapsible.** Each section label is a `<button>` with `aria-expanded` and
a chevron that rotates when open. Open state is remembered per section under the
`finlens-nav-sections` localStorage key, as `{ [sectionId]: boolean }`; *absent means open*, so a
section added later shows up rather than hiding. Persisting is best-effort and wrapped in
`try`/`catch` like every other storage access. A folded section that contains the current page shows
a small dot beside its label, so a reader is never lost inside a fold. Collapsing applies only to the
expanded sidebar: in icon-collapse mode the section labels are hidden and every item renders
regardless of fold state.

The header search control is rendered as a fake input rather than a button, so it reads as "search"
at a glance, and shows `⌘K` on Mac and `Ctrl K` elsewhere. It opens the command palette, which also
answers `Cmd/Ctrl+K` and a bare `/` when the reader is not typing in a field.

The four display controls sit together at the header's right edge, in this order: market profile,
display currency, language, theme. Below the 768px mobile breakpoint they collapse to icon-only, the
search control collapses to an icon, the header gains a sidebar trigger and the active page's title,
and the sidebar itself becomes an 18rem sheet overlay.

## Number formatting

Every displayed number goes through `client/src/lib/format.ts`. Do not call `toLocaleString`
directly in a component.

`formatNumber`, `formatCurrency`, `formatPercent`, `formatSigned`, `formatCompact`, `formatDate`,
`formatTime`, `formatDateTime`, `formatRelative`, `directionOf`, plus the `Direction` type and the
`directionTextClass` / `directionBadgeClass` / `directionSymbol` maps.

The rules those encode:

- `null`, `undefined`, and non-finite values render as `EMPTY` (`—`), never as `0`. A misleading zero
  is a data-integrity failure, not a formatting choice.
- Fractional precision scales with magnitude: 6dp below 1, 4dp below 10, 2dp otherwise — FX needs
  four decimals, an index needs two.
- `formatPercent` and `formatSigned` use `signDisplay: "exceptZero"`, because `+0.4%` and `-0.4%`
  must never look alike.
- `formatCurrency` drops decimals for IDR and for any magnitude at or above 10,000, and falls back to
  `"<number> <code>"` when `Intl` rejects the code — which happens for some crypto and index
  pseudo-currencies.

Monetary values additionally go through the `useMoney` hook so a display-currency switch reaches
them; ratios, percentages, share counts, and index levels must keep using `lib/format` directly. See
[`docs/frontend.md`](frontend.md#display-currency) for the full conversion rule.

## Motion

Every keyframe animation sits inside `@media (prefers-reduced-motion: no-preference)`, including the
theme-transition rule. Four utilities are defined:

| Class | Effect |
| --- | --- |
| `.finlens-enter` | 320ms fade and 6px rise on page entry |
| `.finlens-stagger > *` | The same, with 40ms steps up to a 240ms cap from the seventh child on |
| `.flash-up` / `.flash-down` | 700ms background tint using `--bull-muted` / `--bear-muted` when a live value changes |

The flash classes are defined but currently have no callers in `client/`. They reuse the direction
tokens rather than literal colours, so if you wire them up they follow the active palette for free.

## Accessibility invariants

`server/accessibility.test.ts` asserts these at the source level. It reads client files as text with
`readFileSync`, so it breaks on refactors that rename the literals it looks for — treat a failure as
"check the guarantee still holds", not as a false positive to be silenced.

| Invariant | How it is asserted |
| --- | --- |
| Global `:focus-visible` outline exists and is never removed | The stylesheet matches `:focus-visible { … outline: … }` and contains no `outline: none` or `outline: 0` |
| Every animation is reduced-motion gated | Each `animation: finlens-*` rule must have an enclosing `prefers-reduced-motion: no-preference` block |
| Icon-only controls are labelled | `DashboardLayout` contains "Toggle navigation" and "Change language"; `ThemeSwitcher` contains "Change theme" |
| No explanation is gated behind an audience mode | `InfoTip.tsx` contains `{precise}` and `{entry.formula}`; six named surfaces plus `InfoTip` contain no `useInsightLevel` |
| Filter and study toggles expose pressed state | `Screener`, `Markets`, and `MarketCharts` contain `aria-pressed` |
| Wide tables scroll inside their own panel | `Screener`, `Peers`, and `Workspace` wrap any `<table>` in `overflow-x-auto` |
| The price chart is keyboard navigable | `MarketCharts` has `tabIndex={0}`, `onKeyDown`, `ArrowRight`, `ArrowLeft` (it also handles `Home`, `End`, and `Escape`) |
| Pinch zoom is never disabled | The viewport meta contains neither `maximum-scale` nor `user-scalable=no` |

These are the only client-side assertions in the suite — Vitest's `include` is server-only, so there
are no component tests. Anything the test above does not cover is checked by eye; see
[`docs/theme-language-validation.md`](theme-language-validation.md).

## What a new screen has to do

1. Compose `PageHeader` + `Panel`/`PanelHeader` rather than hand-rolling cards.
2. Pass `updatedAt`, `loading`, and `error` to `PageHeader` so the provenance pill is real.
3. Render `StateBlock` for all three of loading, error, and empty. Never collapse to nothing.
4. Use semantic tokens only. No `text-white`, no `bg-[#…]`.
5. Format every number through `lib/format`, and every monetary number through `useMoney`.
6. Pair every direction colour with `directionSymbol` or a signed value.
7. Give every metric that could be misread a glossary entry and a `MetricLabel` or `InfoTip`.
8. Write user-facing copy in both Indonesian and English.
9. Add the route to `navigation.ts` — one entry puts it in both the sidebar and the command palette.
10. Check the screen in at least one dark and one light palette, in both locales, at 375px and
    1280px.
