/**
 * Yahoo's fundamentals-timeseries endpoint.
 *
 * The `quoteSummary` statement modules are half dead: `incomeStatementHistory`
 * still answers, but `balanceSheetHistory` and `cashflowStatementHistory` now
 * return empty arrays for every symbol tested — which is why a company like
 * BBCA.JK showed a market cap and a P/E but no assets, no cash flow, and
 * therefore no leverage, liquidity, or cash-conversion metrics at all.
 *
 * This endpoint is the current one. It needs no key and no crumb, covers every
 * market Yahoo lists, and returns each line item as its own series, so a line a
 * particular issuer does not report simply comes back empty rather than
 * breaking the request.
 *
 * A genuinely empty series is meaningful, not a failure: a bank has no
 * inventory and files no classified balance sheet, so `annualCurrentAssets` is
 * absent for BBCA.JK because the concept does not apply, not because Yahoo is
 * withholding it.
 */

import { fetchJson } from "./http";

export type TimeseriesPeriod = {
  /** Period end date, ISO `YYYY-MM-DD`. */
  end: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  eps: number | null;
  ebitda: number | null;
  pretaxIncome: number | null;
  taxExpense: number | null;
  interestExpense: number | null;
  depreciationAmortisation: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  shareholderEquity: number | null;
  cash: number | null;
  totalDebt: number | null;
  currentAssets: number | null;
  currentLiabilities: number | null;
  inventory: number | null;
  receivables: number | null;
  operatingCashFlow: number | null;
  capitalExpenditures: number | null;
  freeCashFlow: number | null;
  dividendsPaid: number | null;
  sharesOutstanding: number | null;
};

/** FinLens field to Yahoo series name, without the `annual`/`quarterly` prefix. */
const FIELDS: Record<keyof Omit<TimeseriesPeriod, "end">, string> = {
  revenue: "TotalRevenue",
  grossProfit: "GrossProfit",
  operatingIncome: "OperatingIncome",
  netIncome: "NetIncome",
  eps: "BasicEPS",
  ebitda: "EBITDA",
  pretaxIncome: "PretaxIncome",
  taxExpense: "TaxProvision",
  interestExpense: "InterestExpense",
  depreciationAmortisation: "ReconciledDepreciation",
  totalAssets: "TotalAssets",
  totalLiabilities: "TotalLiabilitiesNetMinorityInterest",
  shareholderEquity: "StockholdersEquity",
  cash: "CashAndCashEquivalents",
  totalDebt: "TotalDebt",
  currentAssets: "CurrentAssets",
  currentLiabilities: "CurrentLiabilities",
  inventory: "Inventory",
  receivables: "AccountsReceivable",
  operatingCashFlow: "OperatingCashFlow",
  capitalExpenditures: "CapitalExpenditure",
  freeCashFlow: "FreeCashFlow",
  dividendsPaid: "CashDividendsPaid",
  sharesOutstanding: "OrdinarySharesNumber",
};

type SeriesEntry = { asOfDate?: string; reportedValue?: { raw?: number } };
type SeriesRow = { meta?: { type?: string[] } } & Record<string, unknown>;
type TimeseriesPayload = { timeseries?: { result?: SeriesRow[] } };

const asNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * Reads annual or quarterly statement history for one symbol.
 *
 * Returns newest period first, and only periods that carry at least one value,
 * so an empty array means Yahoo published nothing rather than that every line
 * happened to be zero.
 */
export async function fetchYahooTimeseries(
  symbol: string,
  period: "annual" | "quarterly" = "annual",
): Promise<TimeseriesPeriod[]> {
  const types = Object.values(FIELDS)
    .map(name => `${period}${name}`)
    .join(",");

  // Yahoo requires a period window. 1985 is early enough to be "everything"
  // for any listed company and avoids a hard-coded recent date going stale.
  const from = 473385600;
  const to = Math.floor(Date.now() / 1000);
  const url =
    `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}` +
    `?symbol=${encodeURIComponent(symbol)}&type=${types}&merge=false&period1=${from}&period2=${to}`;

  const payload = await fetchJson<TimeseriesPayload>(url);
  const rows = payload.timeseries?.result ?? [];

  // Collect every value by period end, so lines that report on different dates
  // still land in the right period.
  const byDate = new Map<string, Partial<TimeseriesPeriod>>();
  for (const row of rows) {
    const seriesName = row.meta?.type?.[0];
    if (!seriesName) continue;
    const field = (Object.keys(FIELDS) as Array<keyof typeof FIELDS>).find(
      key => `${period}${FIELDS[key]}` === seriesName,
    );
    if (!field) continue;

    const entries = row[seriesName];
    if (!Array.isArray(entries)) continue;
    for (const entry of entries as SeriesEntry[]) {
      const end = entry?.asOfDate;
      const value = asNumber(entry?.reportedValue?.raw);
      if (!end || value === null) continue;
      const period = byDate.get(end) ?? {};
      period[field] = value;
      byDate.set(end, period);
    }
  }

  return Array.from(byDate.entries())
    .map(([end, values]) => ({
      end,
      revenue: values.revenue ?? null,
      grossProfit: values.grossProfit ?? null,
      operatingIncome: values.operatingIncome ?? null,
      netIncome: values.netIncome ?? null,
      eps: values.eps ?? null,
      ebitda: values.ebitda ?? null,
      pretaxIncome: values.pretaxIncome ?? null,
      taxExpense: values.taxExpense ?? null,
      interestExpense: values.interestExpense ?? null,
      depreciationAmortisation: values.depreciationAmortisation ?? null,
      totalAssets: values.totalAssets ?? null,
      totalLiabilities: values.totalLiabilities ?? null,
      shareholderEquity: values.shareholderEquity ?? null,
      cash: values.cash ?? null,
      totalDebt: values.totalDebt ?? null,
      currentAssets: values.currentAssets ?? null,
      currentLiabilities: values.currentLiabilities ?? null,
      inventory: values.inventory ?? null,
      receivables: values.receivables ?? null,
      operatingCashFlow: values.operatingCashFlow ?? null,
      capitalExpenditures: values.capitalExpenditures ?? null,
      freeCashFlow: values.freeCashFlow ?? null,
      dividendsPaid: values.dividendsPaid ?? null,
      sharesOutstanding: values.sharesOutstanding ?? null,
    }))
    .sort((left, right) => right.end.localeCompare(left.end));
}
