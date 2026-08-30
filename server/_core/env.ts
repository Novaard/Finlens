/**
 * Every environment variable FinLens reads, in one place.
 *
 * Nothing here is required: FinLens runs with a completely empty `.env`. Each
 * key only adds depth. Keep this in step with `.env.example` — a key declared
 * here and undocumented there is a key nobody will ever set.
 */
export const ENV = {
  /** Signs the session cookie. Mandatory in production; see `server/auth.ts`. */
  cookieSecret: process.env.JWT_SECRET ?? "",
  /** Driver is chosen from the URL scheme. Empty means SQLite at ./data/finlens.db. */
  databaseUrl: process.env.DATABASE_URL ?? "",
  /** Bootstraps the first account as owner; see `server/db/index.ts`. */
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",

  // Optional provider keys. Every one of these has a keyless fallback.
  /** Non-US fundamentals fallback. Free tier: 25 requests/day. */
  alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY ?? "",
  /** FX fallback. Frankfurter and open.er-api already cover this keyless. */
  exchangeRateApiKey: process.env.EXCHANGERATE_API_KEY ?? "",
  /** Extra news leg, merged with the 84 keyless syndicated feeds. */
  newsApiKey: process.env.NEWS_API_KEY ?? "",
  /** US macro series at monthly frequency. */
  fredApiKey: process.env.FRED_API_KEY ?? "",
  /** Raises CoinGecko's rate limit; `server/providers/narrative.ts` works without it. */
  coinGeckoApiKey: process.env.COINGECKO_API_KEY ?? "",
};
