import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

vi.mock("./marketData", () => ({
  getDashboardSnapshot: vi.fn(async () => ({ quotes: [], fx: { base: "USD", rates: { EUR: 0.9 }, updatedAt: "2026-01-01T00:00:00.000Z", nextUpdateAt: null }, news: [], refreshedAt: "2026-01-01T00:00:00.000Z" })),
  getQuote: vi.fn(async (symbol: string) => ({ symbol, name: "Test Instrument", price: 100, change: 1, changePercent: 1, currency: "USD", marketState: "REGULAR", updatedAt: "2026-01-01T00:00:00.000Z" })),
  searchInstruments: vi.fn(async (query: string) => [{ symbol: query.toUpperCase() === "BBCA" ? "BBCA.JK" : "AAPL", name: "Search Result", exchange: "IDX", assetType: "EQUITY", currency: "IDR", region: "Indonesia", isIndonesia: true }]),
  getTechnical: vi.fn(async () => ({ candles: [], analysis: { signal: "Neutral", score: 0, confidence: "low", summary: "test", reasons: [], values: {} }, computedAt: "2026-01-01T00:00:00.000Z" })),
  getFundamentals: vi.fn(async (symbol: string) => ({ symbol, name: "Test Instrument", pe: "20", sourceAsOf: "2026-01-01T00:00:00.000Z" })),
  getFxRates: vi.fn(async (base: string) => ({ base, rates: { EUR: 0.9 }, updatedAt: "2026-01-01T00:00:00.000Z", nextUpdateAt: null })),
  getYahooCandles: vi.fn(async () => [{ timestamp: 1_700_000_000_000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }]),
  getFxCorrelation: vi.fn(async () => ({ labels: ["EURUSD"], matrix: [[1]], window: "6mo daily returns", updatedAt: "2026-01-01T00:00:00.000Z" })),
  getNews: vi.fn(async () => ({ items: [{ title: "Apple update", description: null, source: "Test Wire", url: "https://example.com/aapl", publishedAt: "2026-01-01T00:00:00.000Z", category: "earnings", sentiment: "neutral", relevance: 80, linkedSymbols: ["AAPL"], linkedInstruments: [{ id: "finlens:equity:us:aapl", symbol: "AAPL", name: "Apple", assetClass: "equity" }], markets: ["US"], topics: ["earnings"], whyItMatters: "Earnings context." }, { title: "Central bank update", description: null, source: "Test Wire", url: "https://example.com/news", publishedAt: "2026-01-01T00:00:00.000Z", category: "central-bank", sentiment: "neutral", relevance: 80, linkedSymbols: ["EURUSD"], linkedInstruments: [{ id: "finlens:fx:spot:eurusd", symbol: "EURUSD=X", name: "Euro / US Dollar", assetClass: "fx" }], markets: [], topics: ["interest-rates"], whyItMatters: "Policy affects FX." }], refreshedAt: "2026-01-01T00:00:00.000Z" })),
  getMacroSnapshot: vi.fn(async () => ({ updatedAt: "2026-01-01T00:00:00.000Z", metrics: [], regime: { label: "Macro watch", tone: "watch", explanation: "test" }, sources: ["FRED"] })),
  getEarningsCalendar: vi.fn(async () => ({ events: [{ symbol: "AAPL", name: "Apple", reportDate: "2026-02-01", fiscalDateEnding: null, estimate: null, currency: "USD" }], updatedAt: "2026-01-01T00:00:00.000Z", source: "Alpha Vantage" })),
  getInstrumentEarnings: vi.fn(async () => ({ upcoming: { symbol: "AAPL", name: "Apple", reportDate: "2026-02-01", fiscalDateEnding: null, estimate: null, currency: "USD" }, recent: [{ fiscalDateEnding: "2025-12-31", reportedDate: "2026-01-28", reportedEPS: "2.50", estimatedEPS: "2.40", surprise: "0.10", surprisePercentage: "4.17" }], updatedAt: "2026-01-01T00:00:00.000Z", source: "Alpha Vantage" })),
  getPeerComparison: vi.fn(async (symbols: string[]) => ({ peers: symbols.map(symbol => ({ symbol, name: "Test Peer", sector: "Technology", industry: "Software", marketCap: 100_000, pe: 20, profitMargin: 0.2, returnOnEquity: 0.3, revenueGrowthYoY: 0.1, beta: 1.1, sourceAsOf: "2026-01-01T00:00:00.000Z" })), updatedAt: "2026-01-01T00:00:00.000Z", source: "Alpha Vantage" })),
  getGlobalMarketSnapshot: vi.fn(async () => ({ regions: [{ id: "americas", label: "Americas", session: "New York", instruments: [{ symbol: "^GSPC", label: "S&P 500", quote: { price: 100, changePercent: 1, currency: "USD" }, unavailable: null }] }], updatedAt: "2026-01-01T00:00:00.000Z", source: "Yahoo Finance" })),
  getEconomicCalendar: vi.fn(async () => ({ events: [{ id: 1, title: "Consumer Price Index", date: "2026-02-10", category: "inflation", impact: "Rates and FX context." }], updatedAt: "2026-01-01T00:00:00.000Z", source: "FRED" })),
  getSummaryReport: vi.fn(async () => ({ generatedAt: "2026-01-01T00:00:00.000Z", marketTone: "Mixed", highlights: ["test"], assetMoves: [], macro: { updatedAt: "2026-01-01T00:00:00.000Z", metrics: [], regime: { label: "Macro watch", tone: "watch", explanation: "test" }, sources: ["FRED"] }, calendar: { events: [], updatedAt: "2026-01-01T00:00:00.000Z", source: "Alpha Vantage" }, economicCalendar: { events: [], updatedAt: "2026-01-01T00:00:00.000Z", source: "FRED" }, methodology: [], disclaimer: "Research only" })),
}));

import { appRouter } from "./routers";

const context = (): TrpcContext => ({
  user: null,
  req: { protocol: "https", headers: {} } as TrpcContext["req"],
  res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
});

describe("market intelligence router", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns detail with the standardized quote, technical, and fundamental payloads", async () => {
    const result = await appRouter.createCaller(context()).market.detail({ symbol: "aapl", range: "6mo", interval: "1d" });
    expect(result.quote.symbol).toBe("AAPL");
    expect(result.technical.analysis.signal).toBe("Neutral");
    expect(result.fundamentals).toMatchObject({ name: "Test Instrument", pe: "20" });
    // Related news is matched on the canonical instrument id, not on a
    // substring of the ticker.
    expect(result.relatedNews[0]).toMatchObject({ linkedSymbols: ["AAPL"] });
    expect(result.relatedNews).toHaveLength(1);
    expect(result.marketContext).toMatchObject({ session: "REGULAR", currency: "USD", usdReferenceRate: null });
  });

  it("returns autocomplete-ready search results including IDX metadata", async () => {
    const result = await appRouter.createCaller(context()).market.search({ query: "bbca" });
    expect(result[0]).toMatchObject({ symbol: "BBCA.JK", exchange: "IDX", isIndonesia: true });
  });

  it("returns categorized news and normalized FX history plus correlation", async () => {
    const caller = appRouter.createCaller(context());
    const [news, history, correlation] = await Promise.all([
      caller.intelligence.news({ category: "central-bank" }),
      caller.fx.history({ base: "eur", quote: "usd" }),
      caller.fx.correlation(),
    ]);
    expect(news.items[1]).toMatchObject({ category: "central-bank", linkedSymbols: ["EURUSD"] });
    expect(history[0]).toMatchObject({ close: 1.5 });
    expect(correlation.matrix).toEqual([[1]]);
  });

  it("returns macro context, earnings calendar, and the summary report contract", async () => {
    const caller = appRouter.createCaller(context());
    const [macro, calendar, economicCalendar, report] = await Promise.all([caller.intelligence.macro(), caller.intelligence.earningsCalendar(), caller.intelligence.economicCalendar(), caller.reports.summary()]);
    expect(macro.regime).toMatchObject({ tone: "watch" });
    expect(calendar.events[0]?.symbol).toBe("AAPL");
    expect(economicCalendar.events[0]?.category).toBe("inflation");
    expect(report).toMatchObject({ marketTone: "Mixed", disclaimer: "Research only" });
  });

  it("returns instrument-level earnings history and upcoming date", async () => {
    const earnings = await appRouter.createCaller(context()).market.earnings({ symbol: "aapl" });
    expect(earnings.upcoming?.symbol).toBe("AAPL");
    expect(earnings.recent[0]).toMatchObject({ reportedEPS: "2.50", surprisePercentage: "4.17" });
  });

  it("returns provider-backed peer comparison for selected symbols", async () => {
    const result = await appRouter.createCaller(context()).market.peerComparison({ symbols: ["aapl", "msft"] });
    expect(result.peers).toHaveLength(2);
    expect(result.peers[0]).toMatchObject({ symbol: "AAPL", sector: "Technology" });
  });

  it("returns international market groups with provider source metadata", async () => {
    const result = await appRouter.createCaller(context()).market.global();
    expect(result.regions[0]?.label).toBe("Americas");
    expect(result.source).toContain("Yahoo");
  });
});
