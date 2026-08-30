import { z } from "zod";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import type { TrpcContext } from "./_core/context";
import { AuthError, loginWithPassword, registerAccount } from "./auth";
import type { User } from "../drizzle/schema";
import { TRPCError } from "@trpc/server";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { addPosition, addPriceAlert, addWatchlistItem, listAlerts, listPositions, listWatchlist, removeWatchlistItem } from "./db";
import { getDashboardSnapshot, getEarningsCalendar, getEconomicCalendar, getFundamentals, getFxCorrelation, getFxRates, getGlobalMarketSnapshot, getInstrumentEarnings, getGlobalMacroSnapshot, getMacroSnapshot, getNews, getPeerComparison, getQuote, getSummaryReport, getTechnical, getYahooCandles, searchInstruments } from "./marketData";
import { getMarketProfileSnapshot, listMarkets } from "./marketProfile";
import { LINKABLE_MARKETS, NEWS_TOPIC_LABELS, NEWS_TOPICS } from "./newsLinking";
import { FEEDS, MARKETS_WITHOUT_LOCAL_FEED, NEWS_SOURCE_LABELS } from "./providers/news";
import { describeInstrument } from "./instrumentIdentity";
import { getScreenerOptions, runScreener } from "./screener";
import {
  getArbitrage,
  getCorporateActions,
  getCorrelationMatrix,
  getCryptoSentiment,
  getEquitySentiment,
  getFundamentalScores,
  getInstrumentAnalysis,
  getOnchainOverview,
  getOrderBook,
  getSectorRotation,
} from "./analysisService";
import { fetchCryptoGlobal, fetchHypeSnapshot, fetchNarrativeRotation } from "./providers/narrative";
import { TRACKED_PAIRS } from "./providers/orderBook";


/** Strips the password hash before a user ever reaches the client. */
function toPublicUser(user: User) {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

function setSessionCookie(ctx: TrpcContext, token: string) {
  ctx.res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: ONE_YEAR_MS });
}

/** Auth failures are user-facing input errors, not server faults. */
function asTrpcAuthError(error: unknown) {
  if (error instanceof AuthError) return new TRPCError({ code: "BAD_REQUEST", message: error.message });
  return error;
}

const symbolInput = z.string().trim().min(1).max(32).transform(value => value.toUpperCase());

export const appRouter = router({
  system: systemRouter,
  auth: router({
    /** The signed-in user, or null. Never exposes the password hash. */
    me: publicProcedure.query(({ ctx }) => (ctx.user ? toPublicUser(ctx.user) : null)),

    register: publicProcedure
      .input(
        z.object({
          email: z.string().trim().email().max(320),
          // Length is the property that actually matters for a KDF-hashed
          // password; composition rules mostly push people toward worse ones.
          password: z.string().min(10).max(200),
          name: z.string().trim().max(120).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          const { user, token } = await registerAccount(input);
          setSessionCookie(ctx, token);
          return toPublicUser(user);
        } catch (error) {
          throw asTrpcAuthError(error);
        }
      }),

    login: publicProcedure
      .input(z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        try {
          const { user, token } = await loginWithPassword(input);
          setSessionCookie(ctx, token);
          return toPublicUser(user);
        } catch (error) {
          throw asTrpcAuthError(error);
        }
      }),

    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  market: router({
    dashboard: publicProcedure.query(() => getDashboardSnapshot()),
    global: publicProcedure.query(() => getGlobalMarketSnapshot()),
    search: publicProcedure.input(z.object({ query: z.string().trim().max(80) })).query(({ input }) => searchInstruments(input.query)),
    quote: publicProcedure.input(z.object({ symbol: symbolInput })).query(({ input }) => getQuote(input.symbol)),
    earnings: publicProcedure.input(z.object({ symbol: symbolInput })).query(({ input }) => getInstrumentEarnings(input.symbol)),
    peerComparison: publicProcedure.input(z.object({ symbols: z.array(symbolInput).min(2).max(5) })).query(({ input }) => getPeerComparison(input.symbols)),
    detail: publicProcedure.input(z.object({ symbol: symbolInput, range: z.string().default("6mo"), interval: z.string().default("1d") })).query(async ({ input }) => {
      const [quote, technical, fundamentals, news] = await Promise.all([
        // A symbol with no quote genuinely has no page, so this one stays
        // unguarded. Everything else degrades to a marker instead of rejecting
        // the whole procedure and discarding the parts that did succeed.
        getQuote(input.symbol),
        getTechnical(input.symbol, input.range, input.interval).catch(error => ({
          candles: [],
          analysis: null,
          computedAt: new Date().toISOString(),
          unavailable: error instanceof Error ? error.message : "Technical data unavailable",
        })),
        getFundamentals(input.symbol).catch(error => ({ unavailable: error instanceof Error ? error.message : "Fundamental data unavailable" })),
        getNews("all").catch(() => ({ items: [], refreshedAt: new Date().toISOString() })),
      ]);
      const fx = quote.currency === "USD" ? null : await getFxRates("USD").catch(() => null);
      // Match on the canonical instrument id, not on substrings of the ticker.
      // The old bidirectional `includes` test linked any story about a company
      // whose ticker merely contained these letters -- "C" matched everything.
      const identity = describeInstrument(input.symbol);
      const relatedNews = news.items
        .filter(item => (item.linkedInstruments ?? []).some(link => link.id === identity.id))
        .slice(0, 3);
      return { quote, technical, fundamentals, relatedNews, marketContext: { session: quote.marketState ?? "UNKNOWN", currency: quote.currency, usdReferenceRate: fx?.rates[quote.currency] ?? null, fxUpdatedAt: fx?.updatedAt ?? null } };
    }),
  }),
  screener: router({
    options: publicProcedure.query(() => getScreenerOptions()),
    run: publicProcedure
      .input(
        z.object({
          source: z.discriminatedUnion("mode", [
            z.object({ mode: z.literal("universe") }),
            z.object({ mode: z.literal("predefined"), screenId: z.string().trim().min(1).max(64) }),
          ]).default({ mode: "universe" }),
          filters: z
            .object({
              search: z.string().trim().max(80).optional(),
              assetClasses: z.array(z.enum(["equity", "index", "fx", "commodity", "crypto", "bond", "etf"])).optional(),
              regions: z
                .array(z.enum(["indonesia", "us", "europe", "japan", "greater-china", "asia-pacific", "india", "latam", "global"]))
                .optional(),
              sectors: z.array(z.string().max(64)).optional(),
              minChangePercent: z.number().optional(),
              maxChangePercent: z.number().optional(),
              minPrice: z.number().nonnegative().optional(),
              maxPrice: z.number().nonnegative().optional(),
              minVolume: z.number().nonnegative().optional(),
              minRangePercentile: z.number().min(0).max(100).optional(),
              maxRangePercentile: z.number().min(0).max(100).optional(),
              minMarketCap: z.number().nonnegative().optional(),
              maxTrailingPe: z.number().positive().optional(),
              sortKey: z
                .enum(["symbol", "name", "price", "changePercent", "volume", "marketCap", "trailingPe", "rangePercentile"])
                .optional(),
              sortDirection: z.enum(["asc", "desc"]).optional(),
              limit: z.number().int().min(1).max(300).optional(),
            })
            .default({}),
        }),
      )
      .query(({ input }) => runScreener(input.source, input.filters)),
  }),
  /**
   * Deep analysis: quantitative statistics, extended indicators, volume
   * profile, and published fundamental scores. Everything here is computed by
   * FinLens from provider data rather than fetched as a rating.
   */
  analysis: router({
    instrument: publicProcedure
      .input(z.object({ symbol: symbolInput, range: z.string().default("2y"), interval: z.string().default("1d") }))
      .query(({ input }) => getInstrumentAnalysis(input.symbol, input.range, input.interval)),

    fundamentalScores: publicProcedure
      .input(z.object({ symbol: symbolInput }))
      .query(({ input }) => getFundamentalScores(input.symbol)),

    correlation: publicProcedure
      .input(z.object({ symbols: z.array(symbolInput).max(16).optional() }).default({}))
      .query(({ input }) => getCorrelationMatrix(input.symbols)),

    sectorRotation: publicProcedure.query(() => getSectorRotation()),

    corporateActions: publicProcedure
      .input(z.object({ symbol: symbolInput }))
      .query(({ input }) => getCorporateActions(input.symbol)),
  }),

  /** Market sentiment: a third-party crypto index and FinLens's own equity gauge. */
  sentiment: router({
    crypto: publicProcedure.query(() => getCryptoSentiment()),
    equity: publicProcedure.query(() => getEquitySentiment()),
  }),

  /**
   * Capital flow. Real level-2 depth exists only for crypto (Indodax);
   * no free feed publishes an equity order book.
   */
  flow: router({
    pairs: publicProcedure.query(() => TRACKED_PAIRS),
    orderBook: publicProcedure
      .input(z.object({ pair: z.string().trim().regex(/^[a-z0-9_]{3,20}$/).default("btcidr") }))
      .query(({ input }) => getOrderBook(input.pair)),
    arbitrage: publicProcedure.query(() => getArbitrage()),
  }),

  /** Bitcoin on-chain activity. Wallets are never attributed to owners. */
  onchain: router({
    overview: publicProcedure.query(() => getOnchainOverview()),
  }),

  /** Narrative rotation and attention, from CoinGecko's theme taxonomy. */
  narrative: router({
    rotation: publicProcedure.query(() => fetchNarrativeRotation(8)),
    hype: publicProcedure.query(() => fetchHypeSnapshot()),
    cryptoGlobal: publicProcedure.query(() => fetchCryptoGlobal()),
  }),

  intelligence: router({
    news: publicProcedure
      .input(
        z.object({
          category: z.enum(["all", "macro", "geopolitics", "central-bank", "earnings"]).default("all"),
          /** The reader's markets, home market first. Orders, never filters. */
          markets: z.array(z.string().trim().length(2)).max(12).default([]),
          /** Narrows the feeds read to those covering these asset classes. */
          assets: z.array(z.enum(["equity", "fx", "commodity", "crypto", "bond", "macro"])).max(6).default([]),
          /** Narrows the results to articles linked to these markets. */
          filterMarkets: z.array(z.string().trim().length(2)).max(12).default([]),
          topics: z.array(z.string().trim().max(40)).max(12).default([]),
          /** Newest first by default; relevance is an explicit opt-in. */
          sort: z.enum(["newest", "relevance"]).default("newest"),
          limit: z.number().int().min(5).max(120).default(60),
        }),
      )
      .query(({ input }) => getNews(input)),
    /** The filter vocabulary, so the UI never invents a tag the linker lacks. */
    newsFilters: publicProcedure.query(() => ({
      markets: LINKABLE_MARKETS,
      topics: NEWS_TOPICS,
      /** Reader-facing names, so the UI never has to title-case a slug. */
      topicLabels: NEWS_TOPIC_LABELS,
      marketsWithoutLocalFeed: MARKETS_WITHOUT_LOCAL_FEED,
      feedCount: FEEDS.length,
      publishers: NEWS_SOURCE_LABELS,
    })),
    macro: publicProcedure.query(() => getMacroSnapshot()),
    globalMacro: publicProcedure.query(() => getGlobalMacroSnapshot()),
    earningsCalendar: publicProcedure.query(() => getEarningsCalendar()),
    economicCalendar: publicProcedure.query(() => getEconomicCalendar()),
  }),
  reports: router({
    summary: publicProcedure.query(() => getSummaryReport()),
  }),
  // The reader's own country and the countries they follow. `catalogue` is
  // metadata only, so the picker stays instant and works offline.
  profile: router({
    catalogue: publicProcedure.query(() => listMarkets()),
    markets: publicProcedure
      .input(z.object({ codes: z.array(z.string().trim().length(2)).min(1).max(12) }))
      .query(({ input }) => getMarketProfileSnapshot(input.codes)),
  }),
  fx: router({
    rates: publicProcedure.input(z.object({ base: z.string().length(3).default("USD") })).query(({ input }) => getFxRates(input.base.toUpperCase())),
    history: publicProcedure.input(z.object({ base: z.string().length(3), quote: z.string().length(3) })).query(({ input }) => getYahooCandles(`${input.base.toUpperCase()}${input.quote.toUpperCase()}=X`, "6mo", "1d")),
    correlation: publicProcedure.query(() => getFxCorrelation()),
  }),
  watchlist: router({
    list: protectedProcedure.query(({ ctx }) => listWatchlist(ctx.user.id)),
    add: protectedProcedure.input(z.object({ symbol: symbolInput, assetClass: z.string().min(1).max(32), label: z.string().trim().max(120).optional() })).mutation(({ ctx, input }) => addWatchlistItem({ ...input, userId: ctx.user.id })),
    remove: protectedProcedure.input(z.object({ symbol: symbolInput })).mutation(({ ctx, input }) => removeWatchlistItem(ctx.user.id, input.symbol)),
  }),
  portfolio: router({
    list: protectedProcedure.query(({ ctx }) => listPositions(ctx.user.id)),
    overview: protectedProcedure.query(async ({ ctx }) => {
      const positions = await listPositions(ctx.user.id);
      // One rate table for the whole valuation, so every position is converted
      // against the same snapshot rather than a per-position race.
      const fx = await getFxRates("USD").catch(() => null);

      /**
       * Converts an amount between two currencies through USD.
       *
       * Returns null when either leg is missing: a portfolio figure computed
       * from an unknown rate is worse than no figure, because it looks precise.
       */
      const convert = (amount: number, from: string | null, to: string | null): number | null => {
        if (!from || !to) return null;
        if (from === to) return amount;
        const fromRate = from === "USD" ? 1 : fx?.rates[from];
        const toRate = to === "USD" ? 1 : fx?.rates[to];
        if (typeof fromRate !== "number" || typeof toRate !== "number" || fromRate === 0) return null;
        return (amount / fromRate) * toRate;
      };

      const valued = await Promise.all(positions.map(async position => {
        const quantity = Number(position.quantity);
        const costBasis = Number(position.costBasis);
        try {
          const quote = await getQuote(position.symbol);
          // Everything is expressed in the instrument's own trading currency;
          // the client converts once more for display if the reader asked for
          // a different one.
          const valueCurrency = quote.currency ?? position.currency;
          const marketValue = quantity * quote.price;
          const costInQuoteCurrency = convert(quantity * costBasis, position.currency, valueCurrency);
          const unrealizedPnl = costInQuoteCurrency === null ? null : marketValue - costInQuoteCurrency;
          return {
            ...position,
            quote,
            valueCurrency,
            marketValue,
            costValue: costInQuoteCurrency,
            /** The cost as it was actually entered, for the audit trail. */
            costValueOriginal: quantity * costBasis,
            unrealizedPnl,
            unrealizedPnlPercent:
              unrealizedPnl === null || !costInQuoteCurrency ? null : (unrealizedPnl / costInQuoteCurrency) * 100,
            unavailable: costInQuoteCurrency === null ? `No ${position.currency}/${valueCurrency} rate on this refresh` : null,
          };
        } catch {
          return {
            ...position,
            quote: null,
            valueCurrency: position.currency,
            marketValue: null,
            costValue: quantity * costBasis,
            costValueOriginal: quantity * costBasis,
            unrealizedPnl: null,
            unrealizedPnlPercent: null,
            unavailable: "Price unavailable on this refresh",
          };
        }
      }));
      return { positions: valued, refreshedAt: new Date().toISOString(), fxAsOf: fx?.updatedAt ?? null };
    }),
    add: protectedProcedure
      .input(z.object({
        symbol: symbolInput,
        assetClass: z.string().min(1).max(32),
        quantity: z.string().regex(/^\d+(\.\d+)?$/),
        costBasis: z.string().regex(/^\d+(\.\d+)?$/),
        /** Accepted for compatibility, but the traded currency always wins. */
        currency: z.string().length(3).optional(),
        openedAt: z.coerce.date(),
      }))
      .mutation(async ({ ctx, input }) => {
        // The cost basis is denominated in whatever the instrument trades in,
        // so the currency is resolved from the quote rather than trusted from
        // the client -- which used to send "USD" for every position, including
        // IDR-denominated ones.
        const quote = await getQuote(input.symbol).catch(() => null);
        const currency = quote?.currency ?? input.currency?.toUpperCase();
        if (!currency) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Could not determine the trading currency for ${input.symbol}. The position was not saved.`,
          });
        }
        return addPosition({ ...input, currency, userId: ctx.user.id });
      }),
  }),
  alerts: router({
    list: protectedProcedure.query(({ ctx }) => listAlerts(ctx.user.id)),
    add: protectedProcedure.input(z.object({ symbol: symbolInput, direction: z.enum(["above", "below"]), threshold: z.string().regex(/^\d+(\.\d+)?$/) })).mutation(({ ctx, input }) => addPriceAlert({ ...input, userId: ctx.user.id })),
  }),
});

export type AppRouter = typeof appRouter;
