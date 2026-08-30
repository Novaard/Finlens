import { describe, expect, it } from "vitest";
import { articleRelevance, companyAliases, describeInstrument } from "./instrumentIdentity";
import { dedupeAndSort } from "./providers/news";

describe("describeInstrument", () => {
  it("gives every asset class a stable, readable id", () => {
    expect(describeInstrument("BBCA.JK", "Bank Central Asia").id).toBe("finlens:equity:id:bbca");
    expect(describeInstrument("AAPL", "Apple Inc.").id).toBe("finlens:equity:us:aapl");
    expect(describeInstrument("^JKSE").id).toBe("finlens:index:id:jkse");
    expect(describeInstrument("EURUSD=X").id).toBe("finlens:fx:spot:eurusd");
    expect(describeInstrument("GC=F").id).toBe("finlens:commodity:futures:gc");
    expect(describeInstrument("BTC-USD").id).toBe("finlens:crypto:global:btc");
  });

  it("resolves venue and currency from the symbol alone", () => {
    const tokyo = describeInstrument("7203.T");
    expect(tokyo.market).toBe("JP");
    expect(tokyo.currency).toBe("JPY");

    const amsterdam = describeInstrument("ASML.AS");
    expect(amsterdam.market).toBe("NL");
    expect(amsterdam.currency).toBe("EUR");
  });

  it("reads a Yahoo USD-base FX symbol as a pair", () => {
    expect(describeInstrument("IDR=X").pair).toEqual({ base: "USD", quote: "IDR" });
    expect(describeInstrument("EURIDR=X").pair).toEqual({ base: "EUR", quote: "IDR" });
  });

  it("keeps an unknown suffix rather than treating it as a US ticker", () => {
    const identity = describeInstrument("ABC.XYZ");
    expect(identity.market).toBeNull();
    expect(identity.root).toBe("ABC");
  });
});

describe("companyAliases", () => {
  it("strips legal form so a headline name still matches", () => {
    expect(companyAliases("PT Bank Central Asia Tbk.")).toContain("Bank Central Asia");
    expect(companyAliases("Apple Inc.")).toContain("Apple");
  });

  it("drops fragments too short to be safe", () => {
    expect(companyAliases("PT ABC Tbk")).toEqual([]);
  });
});

describe("articleRelevance", () => {
  const buka = describeInstrument("BUKA.JK", "Bukalapak");
  const antm = describeInstrument("ANTM.JK", "Aneka Tambang");
  const eurusd = describeInstrument("EURUSD=X");

  it("does not match a ticker that is an ordinary word", () => {
    // "Buka" is the Indonesian verb "opens". This exact headline was filed
    // under Bukalapak before tickers required ticker-shaped context.
    const score = articleRelevance(buka, {
      title: "PT Pertamina Patra Niaga RU Cilacap Buka Tender Penggantian Column Assy",
    });
    expect(score).toBe(0);
  });

  it("matches a ticker written in ticker form", () => {
    expect(articleRelevance(antm, { title: "Kinerja Antam (ANTM) tumbuh" })).toBeGreaterThan(0);
    expect(articleRelevance(buka, { title: "Saham BUKA menguat hari ini" })).toBeGreaterThan(0);
  });

  it("matches a company by name", () => {
    expect(articleRelevance(antm, { title: "Aneka Tambang reports higher profit" })).toBeGreaterThan(0);
  });

  it("requires both sides of an FX pair to be named", () => {
    // "Dollar" alone appears in nearly every currency story.
    expect(articleRelevance(eurusd, { title: "Canadian dollar slides as trade war escalates" })).toBe(0);
    expect(articleRelevance(eurusd, { title: "Euro climbs against the dollar after ECB meeting" })).toBeGreaterThan(0);
  });
});

describe("dedupeAndSort", () => {
  const article = (url: string, title: string, publishedAt: string) => ({
    title,
    description: null,
    url,
    publishedAt,
    source: { name: "Test" },
  });

  it("collapses the same story published under tracking variants", () => {
    const result = dedupeAndSort([
      article("https://example.com/a?utm_source=rss", "One story", "2026-01-01T00:00:00.000Z"),
      article("https://www.example.com/a", "One story", "2026-01-01T00:00:00.000Z"),
      article("https://example.com/a#comments", "One story", "2026-01-01T00:00:00.000Z"),
    ]);
    expect(result).toHaveLength(1);
  });

  it("collapses the same headline republished under a different URL", () => {
    const result = dedupeAndSort([
      article("https://example.com/one", "Pertamina opens a tender for a column assembly", "2026-01-02T00:00:00.000Z"),
      article("https://example.com/two", "Pertamina opens a tender for a column assembly!", "2026-01-01T00:00:00.000Z"),
    ]);
    expect(result).toHaveLength(1);
    // The surviving copy is the newest one.
    expect(result[0].url).toBe("https://example.com/one");
  });

  it("keeps distinct stories and orders them newest first", () => {
    const result = dedupeAndSort([
      article("https://example.com/old", "Older story", "2026-01-01T00:00:00.000Z"),
      article("https://example.com/new", "Newer story", "2026-01-05T00:00:00.000Z"),
    ]);
    expect(result.map(item => item.title)).toEqual(["Newer story", "Older story"]);
  });
});
