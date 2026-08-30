# FinLens — project instructions

Global market-intelligence terminal. React 19 + Vite + Tailwind v4 on the client; Express + tRPC + Drizzle on the server, over SQLite, PostgreSQL, or MySQL. Indonesian-first, bilingual ID/EN.

Orientation lives in the memory bank (`finlens-overview` → `finlens-knowledge-graph`). Structural detail with diagrams lives in [`docs/code-map.md`](docs/code-map.md). Data-source policy is in [`docs/architecture.md`](docs/architecture.md) and [`docs/free-data-sources.md`](docs/free-data-sources.md).

## Hard rules

1. **No synthetic market data.** Every figure shown must come from a provider response or a deterministic computation over one, and must carry a visible as-of time. When a provider fails, render an explicit unavailable state — never a substituted or zeroed number.
2. **Free data sources only.** Free-tier APIs with keys are fine; paid plans and paid vendors are out of scope.
3. **Keep feature code out of `_core/`.** `server/_core/` is runtime glue — the Express bootstrap, tRPC setup, request context, cookie options, env, and the Vite dev middleware. FinLens logic belongs in `server/*.ts`, `server/providers/`, `server/db/`, `client/src/{pages,components,contexts,hooks,lib}`, `shared/{const,types}.ts`, and `drizzle/`.
4. **No investment advice.** Signals and regime labels are transparent heuristics over visible indicators, and must be presented as such.

## Commands

pnpm is not installed globally — use `npx --yes pnpm@10.4.1 <cmd>`. `dev` and `start` go through `scripts/dev.mjs` and `scripts/start.mjs`, which set `NODE_ENV` in Node rather than in shell syntax, so they run identically from PowerShell, cmd, and bash.

```bash
npx --yes pnpm@10.4.1 install
```

```bash
npx --yes pnpm@10.4.1 dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run
```

**Known-good baseline:** `tsc` clean; `vitest` **131 passed / 0 failed** across 14 files; `npm run build` succeeds. Any failure is a regression.

The credential tests in `server/providerCredentials.test.ts` and `server/fredCredentials.test.ts` pass without keys — they skip rather than fail when a key is absent.

The `test` script already passes `--pool=forks --poolOptions.forks.singleFork`. Vitest's default worker pool allocates a heap per worker and exhausts memory on a machine with a full system drive, which surfaces as an unrelated-looking `Worker exited unexpectedly`.

## Conventions

- **Styling:** use semantic Tailwind tokens (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`) rather than literal palette classes like `text-white` or `bg-[#0b1020]`. Literal dark-palette classes are what forced the old `!important` light-mode overrides, which have been removed — keep them gone. See [`docs/design-system.md`](docs/design-system.md).
- **Copy:** user-facing strings need Indonesian and English. Prefer adding keys to the `copy` dictionary in `LanguageContext` over new inline `isIndonesian ? … : …` ternaries.
- **Explanations are never gated.** Every metric carries an `InfoTip` from the `glossary` dictionary, and every tooltip shows the whole explanation at once: the plain-language reading, the precise definition, the formula, and the source. The old Beginner/Expert switch was removed on 2026-08-30 — it hid the formula from readers who never found the toggle, and hid the disclaimers from everyone else. Use `PlainNote` for a short unconditional caveat under a heuristic label.
- **Formatting:** much of the existing source is written as extremely long single lines. Match the local style for small edits; write new or substantially rewritten files as normally formatted TypeScript. Do not reformat untouched files — there is no git history to diff against.

## Environment

Configuration is read in `server/_core/env.ts` from a root `.env` (loaded by `dotenv/config`; `vite.config.ts` sets `envDir` to the root). See `.env.example` for every variable.

**Nothing is required.** FinLens runs with an empty `.env`: Yahoo Finance, SEC EDGAR, World Bank, Frankfurter, and the syndicated news feeds are keyless, and SQLite needs no server. Keys only add depth — `ALPHA_VANTAGE_API_KEY` (non-US fundamentals fallback, 25 requests/day), `FRED_API_KEY` (monthly US macro), `JWT_SECRET` (signs session cookies; mandatory in production), `CRON_SECRET` (guards the scheduled refresh endpoint).

`DATABASE_URL` selects the driver: `file:`/`sqlite:`/a `.db` path → SQLite (default, self-creating), `postgres://` → PostgreSQL, `mysql://` → MySQL. See [`docs/database.md`](docs/database.md).

Accounts are local (`server/auth.ts`): scrypt-hashed passwords and a signed JWT session cookie. There is no external identity provider.
