# Theme and language validation

FinLens renders the same screens under five palettes, two appearances, and two locales. Nothing in
the test suite renders a component, so every visual and copy guarantee across those combinations is
checked by eye. This document is the procedure for doing that: which combinations exist, how to force
one without clicking through the UI, what to look at in each, and which things deliberately do not
follow the theme or the locale. For what the palettes and tokens actually are, see
[`docs/design-system.md`](design-system.md).

This replaces an earlier pass/fail matrix recorded on 17 August 2026. That matrix covered only
`terminal`, `light`, and `system` — it predates the `midnight`, `graphite`, and `paper` palettes and
the 30 August 2026 UI overhaul — so its results no longer describe the product. Results are not
recorded here at all: they go stale the moment a palette or a page changes, and a stale "pass" is
worse than no record.

## The axes

**Theme preference — six values.** Five palettes (`terminal`, `midnight`, `graphite`, `light`,
`paper`) plus `system`. Appearance is *derived*, not independent: `terminal`, `midnight`, and
`graphite` are dark; `light` and `paper` are light; `system` resolves to `terminal` under a dark OS
and `light` under a light one. There is no combination of a dark palette with a light appearance, so
there are six theme cells, not ten.

**Locale — two values.** `id-ID` (the default) and `en-US`.

**Viewport.** The mobile breakpoint is 768px (`useIsMobile`). Below it the sidebar becomes an 18rem
sheet overlay, the header gains a sidebar trigger and the active page's title, the search control
collapses to an icon, and the market-profile, currency, and theme controls collapse to icon-only.
375px and 1280px sit cleanly on either side of that line.

That is 6 × 2 × 2 = 24 cells for a full sweep. A full sweep is rarely what you want; see
[Scoping a pass](#scoping-a-pass).

## Forcing a combination

Both providers read a query parameter before storage, so a combination can be reached by URL:

```
http://localhost:3000/markets?symbol=BBCA.JK&theme=paper&locale=en-US
```

(3000 is the default; the server takes the next free port if it is busy and prints the one it
actually bound.)

`theme` accepts any palette id or `system`; an unrecognised value is ignored — the pre-paint script
coerces it to `terminal`, and the provider falls through to the stored preference and then to its
`terminal` default. `locale` accepts `id-ID` or `en-US`. `?symbol=` works on `/markets` only — every
other page keeps its instrument in local component state and cannot be deep-linked.

**The parameters are sticky.** Both providers persist the resolved value in an effect, so loading a
URL with `?theme=paper` writes `paper` into `localStorage` and it stays after you drop the parameter.
For a genuinely clean run, clear the FinLens keys first:

| Key | Holds |
| --- | --- |
| `finlens-theme` | Theme preference, including `system` |
| `finlens-locale` | Locale |
| `finlens-display-currency` | Display currency, or the literal `native` |
| `finlens-home-market` | Home market code |
| `finlens-watched-markets` | Also-watched market codes, as a JSON array |
| `finlens-market-profile-set` | Whether the profile dialog has been answered |
| `finlens-nav-sections` | Which sidebar sections are folded |
| `finlens-search-history` | Recent instrument lookups, shared by the palette and the inline search |

Clearing `finlens-market-profile-set` makes the market-profile dialog open itself on the first render
— by design, because every number reads differently depending on the answer. Expect it in any
screenshot taken from a clean profile, and answer it before judging a page.

`system` is the one preference you cannot set from the app alone: switch the OS appearance and
confirm the palette follows without a reload, since the provider subscribes to the
`prefers-color-scheme` media query.

## What to check in each cell

**First paint.** Reload with a hard refresh and watch the first frame. A dark flash on a light theme
means the inline `<head>` script in `client/index.html` has drifted out of sync with `ThemeContext` —
the two duplicate the palette list and the resolution order by hand, and nothing enforces that they
agree.

**Contrast and legibility.** Every foreground/surface pair in the two light palettes is intended to
clear WCAG AA (4.5:1). Muted text on `surface-sunken` and inside `Stat` tiles is where a regression
shows up first, since that is the darkest surface under a light palette and the lightest under a dark
one.

**Direction encoding.** Confirm that no gain or loss is distinguished by colour alone — every one
should carry `▲`/`▼` or a signed number.

**Panel states.** Every panel needs a visible loading, error, or empty presentation, and every page
showing provider data needs its provenance pill in the page header. The pill is green only when it
has a timestamp or an in-flight refresh; a neutral pill reading "awaiting refresh" is correct, not a
bug. Blocking the network in devtools is the fastest way to see the error state in a real palette.

**Copy.** Switching locale must move headings, panel titles, hints, empty states, disclaimers, and
button labels. All fifteen page files carry bilingual copy (33 files across the client do). Values
and names that come from a provider — a headline, an exchange name, an instrument's long name — stay
in the source's own language; that is data, not interface copy, and is not a localisation defect.

**Overflow.** The page body must never scroll sideways. Wide tables scroll inside their own
`overflow-x-auto` container. At 375px, check `Screener`, `Peers`, `Workspace`, and the pair buttons
in `Flows`, which is where header actions have pushed the page into horizontal scroll before.

**Sidebar folding.** Fold a section, reload, and confirm the fold survived. Navigate to a page inside
a folded section and confirm the section label shows its active-page dot. Then collapse the sidebar
to icon mode and confirm every item is still reachable — folding applies only to the expanded
sidebar.

**Keyboard.** Tab through the page and confirm the focus ring is visible on every control. `--ring` is
redefined per palette, so a ring that disappears under one theme is a token problem, not a focus
problem. The skip-to-main-content link sits after the sidebar in DOM order, so it is not the first
tab stop; it should become visible the moment it takes focus. The price chart takes focus and steps
through candles with the arrow keys, `Home`, `End`, and `Escape`.

## What deliberately does not follow

These are known and intentional; do not file them as theme or locale defects.

- `<html lang="id">` is hardcoded in `client/index.html`. `LanguageProvider` corrects it in an effect
  — unlike the theme, the locale has no pre-paint stamp.
- `<meta name="theme-color" content="#0d1117">` is a fixed near-black and does not track the active
  palette.
- Seven literal palette classes survive inside the vendored shadcn primitives under
  `client/src/components/ui/`: `bg-black` overlays in `alert-dialog`, `dialog`, `drawer`, and
  `sheet`; `text-white` on the destructive `button` and `badge`; a `bg-white` `slider` thumb.
- The `LanguageContext` `copy` dictionary has 21 keys but only four are consumed (`live`, `guest`,
  `signIn`, `signOut`, all in `DashboardLayout`). The rest of the UI is inline
  `isIndonesian ? … : …`, so a missing translation will not surface as a missing dictionary key.

## Scoping a pass

A full 24-cell sweep is for a change to the token layer, the palette set, or the chrome. For anything
narrower, the axes collapse:

- **A change to one page's copy** — that page, both locales, one palette, both viewports.
- **A change to a component's colours** — every surface that uses it, one dark and one light palette.
  A third palette only distinguishes hue, and hue is not where contrast regressions live.
- **A change to the palette set or the inline theme script** — all six theme preferences on one page,
  plus a hard refresh in each to catch the flash.
- **A change to the sidebar or header** — both viewports, both locales, one palette.

There are fourteen routes plus a catch-all; all fifteen render inside `DashboardLayout`, so chrome
findings replicate across every one of them and only need confirming on one page plus the 404.

## What is already automated

`server/accessibility.test.ts` covers the invariants that can be asserted from source text without
rendering: the global focus ring is defined and never removed, every animation is reduced-motion
gated, icon-only controls carry labels, no explanation is gated behind an audience mode, toggles
expose `aria-pressed`, wide tables sit in `overflow-x-auto`, the price chart is keyboard navigable,
and pinch zoom is not disabled. Run it before a manual pass so you are not looking for things a test
already answers:

```bash
npx vitest run --pool=forks --poolOptions.forks.singleFork server/accessibility.test.ts
```

(The single-fork flags are the same ones baked into the `test` script; Vitest's default worker pool
allocates per-worker heaps that can exhaust memory here.)

Everything else on this page needs eyes.
