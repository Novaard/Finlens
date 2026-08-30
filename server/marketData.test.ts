import { describe, expect, it } from "vitest";
import { normalizeNewsArticles } from "./marketData";

describe("news provider normalization", () => {
  it("filters irrelevant articles, deduplicates repeats, and tags market context", () => {
    const items = normalizeNewsArticles([
      { title: "ECB signals interest rate decision as euro markets react", description: "The European Central Bank discussed inflation and currency conditions.", source: { name: "Market Wire" }, url: "https://example.com/ecb", publishedAt: "2026-01-01T08:00:00Z" },
      { title: "ECB signals interest rate decision as euro markets react", description: "Duplicate delivery from provider.", source: { name: "Market Wire" }, url: "https://example.com/ecb", publishedAt: "2026-01-01T08:00:00Z" },
      { title: "Local football team wins weekend match", description: "Supporters celebrated a sporting result.", source: { name: "Sports Wire" }, url: "https://example.com/sport", publishedAt: "2026-01-01T09:00:00Z" },
    ]);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ category: "central-bank" });
    // The surviving copy is the first delivery, with its full description --
    // not the stub repeat, which would lose the market tags below.
    expect(items[0].description).toContain("European Central Bank");
    expect(items[0].topics).toContain("interest-rates");
    // The euro area shares one central bank, so an ECB decision is tagged to
    // every euro-area market rather than to no country at all.
    expect(items[0].markets).toEqual(expect.arrayContaining(["DE", "FR", "IT"]));
  });

  it("does not link an FX pair from one currency word alone", () => {
    // "Euro" appears; "dollar" does not. Linking EUR/USD here is the mistake
    // that once attached six unrelated pairs to a single Canadian-dollar story.
    const [article] = normalizeNewsArticles([
      { title: "ECB holds rates as the euro steadies", description: "Policymakers kept the deposit rate unchanged.", source: { name: "Market Wire" }, url: "https://example.com/eur", publishedAt: "2026-01-01T08:00:00Z" },
    ]);
    expect(article.linkedInstruments.filter(link => link.assetClass === "fx")).toHaveLength(0);
  });

  it("links an FX pair when both currencies are named", () => {
    const [article] = normalizeNewsArticles([
      { title: "Euro slips against the dollar after the inflation print", description: "Traders trimmed rate-cut bets.", source: { name: "Market Wire" }, url: "https://example.com/eurusd", publishedAt: "2026-01-01T08:00:00Z" },
    ]);
    expect(article.linkedInstruments.map(link => link.symbol)).toContain("EURUSD=X");
  });

  it("does not mistake the general word Europe for the euro currency keyword", () => {
    const items = normalizeNewsArticles([
      { title: "Europe’s hidden islands make a quiet summer destination", description: "Travel writers selected coastal beaches.", source: { name: "Travel Wire" }, url: "https://example.com/travel", publishedAt: "2026-01-01T10:00:00Z" },
      { title: "Anker power bank is now discounted", description: "A consumer electronics accessory deal for travellers.", source: { name: "Retail Wire" }, url: "https://example.com/power-bank", publishedAt: "2026-01-01T10:05:00Z" },
    ]);
    expect(items).toHaveLength(0);
  });

  it("keeps coverage in languages other than English", () => {
    // Every non-English feed was silently discarded while the relevance filter
    // was English-only, which made the Indonesian sources look empty.
    const items = normalizeNewsArticles([
      { title: "Laba BCA naik seiring pertumbuhan kredit", description: "Bank mencatat kenaikan pendapatan bunga bersih.", source: { name: "Kontan" }, url: "https://example.com/bca", publishedAt: "2026-01-01T08:00:00Z" },
      { title: "Bolsa de Madrid cierra en verde tras el dato de inflacion", description: "El Ibex sumo medio punto.", source: { name: "Expansion" }, url: "https://example.com/ibex", publishedAt: "2026-01-01T08:00:00Z" },
    ]);
    expect(items).toHaveLength(2);
  });

  it("ranks the reader's own market above equally recent foreign news", () => {
    const items = normalizeNewsArticles(
      [
        { title: "Federal Reserve holds interest rates steady", description: "The FOMC left the target range unchanged.", source: { name: "Wire" }, url: "https://example.com/fed", publishedAt: "2026-01-01T08:00:00Z" },
        { title: "Bank Indonesia menahan suku bunga acuan", description: "Rupiah stabil setelah keputusan.", source: { name: "Kontan" }, url: "https://example.com/bi", publishedAt: "2026-01-01T08:00:00Z" },
      ],
      ["ID", "US"],
    );
    const indonesian = items.find(item => item.markets.includes("ID"));
    const american = items.find(item => item.markets.includes("US") && !item.markets.includes("ID"));
    expect(indonesian!.relevance).toBeGreaterThan(american!.relevance);
  });
});
