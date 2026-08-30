import { describe, expect, it } from "vitest";
import { buildFundamentalMatrix } from "./derivedMetrics";

const find = (matrix: ReturnType<typeof buildFundamentalMatrix>, key: string) =>
  matrix.groups.flatMap(group => group.metrics).find(metric => metric.key === key)!;

describe("buildFundamentalMatrix — units", () => {
  /**
   * The matrix used to guess whether a reported figure was a fraction or a
   * percentage from its magnitude, treating anything at or below 1.5 as a
   * fraction. Apple's return on equity is roughly 165%, which fell on the wrong
   * side of that line and rendered as "1.65%" — labelled `origin: "reported"`,
   * so it looked authoritative.
   */
  it("passes a reported percentage through untouched, however large", () => {
    const matrix = buildFundamentalMatrix({ reported: { returnOnEquity: 164.6, profitMargin: 26.9 } });
    expect(find(matrix, "returnOnEquity").value).toBe(164.6);
    expect(find(matrix, "returnOnEquity").origin).toBe("reported");
    expect(find(matrix, "netMargin").value).toBe(26.9);
  });

  it("does not rescale a small reported percentage either", () => {
    // 0.34% is a genuine dividend yield, not 34% expressed as a fraction.
    const matrix = buildFundamentalMatrix({ reported: { dividendYield: 0.34 } });
    expect(find(matrix, "dividendYield").value).toBe(0.34);
  });

  it("derives percentages in percent units", () => {
    const matrix = buildFundamentalMatrix({ revenue: 1_000, netIncome: 250 });
    const margin = find(matrix, "netMargin");
    expect(margin.value).toBeCloseTo(25, 6);
    expect(margin.origin).toBe("derived");
  });
});

describe("buildFundamentalMatrix — no invented inputs", () => {
  it("marks a metric unavailable rather than substituting a zero", () => {
    const matrix = buildFundamentalMatrix({ revenue: 1_000 });
    const roe = find(matrix, "returnOnEquity");
    expect(roe.value).toBeNull();
    expect(roe.origin).toBe("unavailable");
    expect(roe.inputs).toContain("shareholderEquity");
  });

  it("never substitutes total liabilities for total debt", () => {
    // Liabilities include payables and, for a bank, customer deposits. Using
    // them under a "debt / equity" label reports a different quantity.
    const matrix = buildFundamentalMatrix({ totalLiabilities: 900, shareholderEquity: 100 });
    expect(find(matrix, "debtToEquity").value).toBeNull();
    // The liabilities-based reading is available under its own honest name.
    expect(find(matrix, "liabilitiesToEquity").value).toBeCloseTo(9, 6);
  });

  it("subtracts capital expenditure whichever way the provider signs it", () => {
    const positive = buildFundamentalMatrix({ operatingCashFlow: 100, capitalExpenditures: 30 });
    const negative = buildFundamentalMatrix({ operatingCashFlow: 100, capitalExpenditures: -30 });
    expect(find(positive, "freeCashFlow").value).toBe(70);
    expect(find(negative, "freeCashFlow").value).toBe(70);
  });

  it("reads a zero gross profit against real revenue as 'not presented'", () => {
    // Banks file no gross profit line, and one provider returns 0 for it.
    const matrix = buildFundamentalMatrix({ revenue: 1_000, grossProfit: 0 });
    expect(find(matrix, "grossMargin").origin).toBe("unavailable");
  });

  it("refuses a growth rate measured from a non-positive base", () => {
    const matrix = buildFundamentalMatrix({ revenue: 500, previousRevenue: -100 });
    expect(find(matrix, "revenueGrowthYoY").value).toBeNull();
  });

  it("recovers shares outstanding from market cap and price", () => {
    const matrix = buildFundamentalMatrix({ marketCap: 1_000, price: 10 });
    const shares = find(matrix, "sharesOutstanding");
    expect(shares.value).toBe(100);
    expect(shares.origin).toBe("derived");
  });

  it("counts coverage across reported, derived, and unavailable", () => {
    const matrix = buildFundamentalMatrix({ revenue: 1_000, netIncome: 250, reported: { pe: 12 } });
    const { total, reported, derived, unavailable } = matrix.coverage;
    expect(reported + derived + unavailable).toBe(total);
    expect(reported).toBeGreaterThan(0);
    expect(derived).toBeGreaterThan(0);
  });
});
