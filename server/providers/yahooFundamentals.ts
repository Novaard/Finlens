/**
 * Global company fundamentals from Yahoo Finance's `quoteSummary` endpoint.
 *
 * This is the only free source FinLens has that covers fundamentals for **every
 * market Yahoo lists** — Indonesia, Japan, Europe, India, and the rest — rather
 * than US registrants only. SEC EDGAR is more authoritative for US issuers
 * (it is the filing itself), so this sits behind SEC and ahead of Alpha Vantage.
 *
 * `quoteSummary` rejects anonymous requests with `401 Invalid Crumb`. Access
 * needs a two-step handshake: collect a session cookie, exchange it for a
 * crumb, then send both. The session is cached and rebuilt automatically when
 * Yahoo expires it.
 */

import { BROWSER_USER_AGENT } from "./http";
import { fetchYahooTimeseries, type TimeseriesPeriod } from "./yahooTimeseries";

const MODULES = [
  "assetProfile",
  "summaryDetail",
  "financialData",
  "defaultKeyStatistics",
  "incomeStatementHistory",
  "balanceSheetHistory",
  "cashflowStatementHistory",
  "earningsTrend",
  // `price` is the only module carrying the display name; assetProfile has none.
  "price",
].join(",");

type Session = { cookie: string; crumb: string; createdAt: number };

/** Yahoo sessions last well beyond an hour; refresh hourly to stay ahead of it. */
const SESSION_TTL_MS = 60 * 60_000;

let sessionPromise: Promise<Session> | null = null;

async function createSession(): Promise<Session> {
  // `fc.yahoo.com` answers with a Set-Cookie even on a 404, which is the
  // cheapest way to obtain a session without loading a full page.
  const seed = await fetch("https://fc.yahoo.com", {
    headers: { "User-Agent": BROWSER_USER_AGENT },
    redirect: "manual",
  });
  const cookie = (seed.headers.getSetCookie?.() ?? []).map(entry => entry.split(";")[0]).join("; ");
  if (!cookie) throw new Error("Yahoo did not issue a session cookie");

  const response = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
    headers: { "User-Agent": BROWSER_USER_AGENT, Accept: "*/*", Cookie: cookie },
  });
  const crumb = (await response.text()).trim();
  // A valid crumb is a short opaque token; an HTML error page is not.
  if (!response.ok || !crumb || crumb.length > 40 || crumb.includes("<")) {
    throw new Error(`Yahoo did not issue a crumb (${response.status})`);
  }

  return { cookie, crumb, createdAt: Date.now() };
}

async function getSession(forceRefresh = false): Promise<Session> {
  if (forceRefresh) sessionPromise = null;
  if (sessionPromise) {
    const session = await sessionPromise.catch(() => null);
    if (session && Date.now() - session.createdAt < SESSION_TTL_MS) return session;
    sessionPromise = null;
  }
  sessionPromise = createSession().catch(error => {
    sessionPromise = null;
    throw error;
  });
  return sessionPromise;
}

/** Yahoo wraps most numbers as `{ raw, fmt }`; only `raw` is trustworthy. */
type YahooNumber = { raw?: number; fmt?: string } | number | null | undefined;

const num = (value: YahooNumber): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = value?.raw;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
};

const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/** Fraction to percentage, preserving null. */
const toPercent = (value: number | null): number | null => (value === null ? null : value * 100);

export type YahooStatementPeriod = {
  end: string | null;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  shareholderEquity: number | null;
  cash: number | null;
  totalDebt: number | null;
  operatingCashFlow: number | null;
  capitalExpenditures: number | null;
  freeCashFlow: number | null;
  // The lines below exist so ratios can be derived when a provider does not
  // publish them: interest coverage, quick ratio, ROIC, payout, and the rest.
  currentAssets: number | null;
  currentLiabilities: number | null;
  inventory: number | null;
  receivables: number | null;
  interestExpense: number | null;
  depreciationAmortisation: number | null;
  ebitda: number | null;
  pretaxIncome: number | null;
  taxExpense: number | null;
  dividendsPaid: number | null;
};

export type YahooFundamentals = {
  symbol: string;
  name: string | null;
  currency: string | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  employees: number | null;
  summary: string | null;
  website: string | null;
  marketCap: number | null;
  /**
   * Percentages, in percent units (23.4 means 23.4%), normalised from Yahoo's
   * fractions at parse time: profitMargin, operatingMargin, returnOnEquity,
   * returnOnAssets, revenueGrowth, earningsGrowth, dividendYield.
   */
  /** Needed for every per-share derivation; recoverable from market cap / price. */
  sharesOutstanding: number | null;
  /** Last traded price as the fundamentals endpoint saw it. */
  price: number | null;
  priceToSales: number | null;
  quickRatio: number | null;
  trailingPe: number | null;
  forwardPe: number | null;
  priceToBook: number | null;
  eps: number | null;
  beta: number | null;
  dividendYield: number | null;
  profitMargin: number | null;
  operatingMargin: number | null;
  returnOnEquity: number | null;
  returnOnAssets: number | null;
  revenueGrowth: number | null;
  earningsGrowth: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  totalRevenue: number | null;
  totalCash: number | null;
  totalDebt: number | null;
  freeCashFlow: number | null;
  targetMeanPrice: number | null;
  recommendationKey: string | null;
  numberOfAnalystOpinions: number | null;
  annual: YahooStatementPeriod[];
  sourceAsOf: string;
  source: string;
};

type SummaryResult = Record<string, any>;

/** Aligns the three statement histories by period end date. */
function buildStatements(result: SummaryResult): YahooStatementPeriod[] {
  const income: any[] = result.incomeStatementHistory?.incomeStatementHistory ?? [];
  const balance: any[] = result.balanceSheetHistory?.balanceSheetStatements ?? [];
  const cash: any[] = result.cashflowStatementHistory?.cashflowStatements ?? [];

  const dateOf = (row: any): string | null => {
    const raw = row?.endDate?.raw;
    return typeof raw === "number" ? new Date(raw * 1000).toISOString().slice(0, 10) : null;
  };

  const byDate = <T,>(rows: T[]) => new Map(rows.map(row => [dateOf(row), row]));
  const balanceByDate = byDate(balance);
  const cashByDate = byDate(cash);

  return income.map(incomeRow => {
    const end = dateOf(incomeRow);
    const balanceRow = end ? balanceByDate.get(end) : undefined;
    const cashRow = end ? cashByDate.get(end) : undefined;

    const operatingCashFlow = num(cashRow?.totalCashFromOperatingActivities);
    const capitalExpenditures = num(cashRow?.capitalExpenditures);

    // Total debt is short-term plus long-term where both are present. Using
    // long-term debt alone understates leverage for any issuer that funds
    // itself on the short end, which is most banks and most retailers.
    const shortTermDebt = num(balanceRow?.shortLongTermDebt);
    const longTermDebt = num(balanceRow?.longTermDebt);
    const totalDebt =
      shortTermDebt === null && longTermDebt === null ? null : (shortTermDebt ?? 0) + (longTermDebt ?? 0);

    return {
      end,
      revenue: num(incomeRow.totalRevenue),
      grossProfit: num(incomeRow.grossProfit),
      operatingIncome: num(incomeRow.operatingIncome),
      netIncome: num(incomeRow.netIncome),
      totalAssets: num(balanceRow?.totalAssets),
      totalLiabilities: num(balanceRow?.totalLiab),
      shareholderEquity: num(balanceRow?.totalStockholderEquity),
      cash: num(balanceRow?.cash),
      totalDebt,
      operatingCashFlow,
      capitalExpenditures,
      // Yahoo reports capex as a negative number, so it is added.
      freeCashFlow:
        operatingCashFlow !== null && capitalExpenditures !== null
          ? operatingCashFlow + capitalExpenditures
          : null,
      currentAssets: num(balanceRow?.totalCurrentAssets),
      currentLiabilities: num(balanceRow?.totalCurrentLiabilities),
      inventory: num(balanceRow?.inventory),
      receivables: num(balanceRow?.netReceivables),
      interestExpense: num(incomeRow.interestExpense),
      depreciationAmortisation: num(cashRow?.depreciation),
      ebitda: null,
      pretaxIncome: num(incomeRow.incomeBeforeTax),
      taxExpense: num(incomeRow.incomeTaxExpense),
      dividendsPaid: num(cashRow?.dividendsPaid),
    };
  });
}

/**
 * Combines the two Yahoo statement sources, period by period.
 *
 * `quoteSummary` wins where it has a value, because it is the same figure the
 * Yahoo website shows; the timeseries endpoint fills everything else, which in
 * practice is the entire balance sheet and cash flow statement. Periods present
 * in only one source are kept.
 */
function mergeStatements(fromSummary: YahooStatementPeriod[], fromTimeseries: TimeseriesPeriod[]): YahooStatementPeriod[] {
  const merged = new Map<string, YahooStatementPeriod>();

  for (const period of fromTimeseries) {
    const capex = period.capitalExpenditures;
    merged.set(period.end, {
      end: period.end,
      revenue: period.revenue,
      grossProfit: period.grossProfit,
      operatingIncome: period.operatingIncome,
      netIncome: period.netIncome,
      totalAssets: period.totalAssets,
      totalLiabilities: period.totalLiabilities,
      shareholderEquity: period.shareholderEquity,
      cash: period.cash,
      totalDebt: period.totalDebt,
      operatingCashFlow: period.operatingCashFlow,
      capitalExpenditures: capex,
      // Yahoo signs capital expenditure negative here too, so the magnitude is
      // subtracted rather than the raw value added.
      freeCashFlow:
        period.freeCashFlow ??
        (period.operatingCashFlow !== null && capex !== null ? period.operatingCashFlow - Math.abs(capex) : null),
      currentAssets: period.currentAssets,
      currentLiabilities: period.currentLiabilities,
      inventory: period.inventory,
      receivables: period.receivables,
      interestExpense: period.interestExpense,
      depreciationAmortisation: period.depreciationAmortisation,
      ebitda: period.ebitda,
      pretaxIncome: period.pretaxIncome,
      taxExpense: period.taxExpense,
      dividendsPaid: period.dividendsPaid,
    });
  }

  for (const period of fromSummary) {
    if (!period.end) continue;
    const existing = merged.get(period.end);
    if (!existing) {
      merged.set(period.end, period);
      continue;
    }
    // Field by field, so a value present in either source survives.
    const pick = <K extends keyof YahooStatementPeriod>(key: K) =>
      (period[key] ?? existing[key]) as YahooStatementPeriod[K];
    merged.set(period.end, {
      ...existing,
      revenue: pick("revenue"),
      grossProfit: pick("grossProfit"),
      operatingIncome: pick("operatingIncome"),
      netIncome: pick("netIncome"),
      totalAssets: pick("totalAssets"),
      totalLiabilities: pick("totalLiabilities"),
      shareholderEquity: pick("shareholderEquity"),
      cash: pick("cash"),
      totalDebt: pick("totalDebt"),
      operatingCashFlow: pick("operatingCashFlow"),
      capitalExpenditures: pick("capitalExpenditures"),
      freeCashFlow: pick("freeCashFlow"),
      currentAssets: pick("currentAssets"),
      currentLiabilities: pick("currentLiabilities"),
      inventory: pick("inventory"),
      receivables: pick("receivables"),
      interestExpense: pick("interestExpense"),
      depreciationAmortisation: pick("depreciationAmortisation"),
      ebitda: pick("ebitda"),
      pretaxIncome: pick("pretaxIncome"),
      taxExpense: pick("taxExpense"),
      dividendsPaid: pick("dividendsPaid"),
    });
  }

  return Array.from(merged.values()).sort((left, right) => (right.end ?? "").localeCompare(left.end ?? ""));
}

async function requestSummary(symbol: string, session: Session): Promise<Response> {
  const url =
    `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}` +
    `?modules=${MODULES}&crumb=${encodeURIComponent(session.crumb)}`;
  return fetch(url, {
    headers: { "User-Agent": BROWSER_USER_AGENT, Accept: "application/json", Cookie: session.cookie },
    signal: AbortSignal.timeout(15_000),
  });
}

/**
 * Fetches fundamentals for any symbol Yahoo lists.
 *
 * Returns `null` when Yahoo has no fundamental coverage — which is normal for
 * indices, FX pairs, futures, and many ETFs — so callers can fall through
 * without treating it as an error.
 */
export async function fetchYahooFundamentals(symbol: string): Promise<YahooFundamentals | null> {
  let session = await getSession();
  let response = await requestSummary(symbol, session);

  // A 401 means the crumb aged out rather than that the symbol is unknown, so
  // rebuild the session once before giving up.
  if (response.status === 401 || response.status === 403) {
    session = await getSession(true);
    response = await requestSummary(symbol, session);
  }

  if (!response.ok) {
    if (response.status === 404) return null;
    throw new Error(`Yahoo quoteSummary failed (${response.status}) for ${symbol}`);
  }

  const payload = (await response.json()) as { quoteSummary?: { result?: SummaryResult[] } };
  const result = payload.quoteSummary?.result?.[0];
  if (!result) return null;

  const profile = result.assetProfile ?? {};
  const detail = result.summaryDetail ?? {};
  const financial = result.financialData ?? {};
  const stats = result.defaultKeyStatistics ?? {};
  const price = result.price ?? {};

  // `quoteSummary` still answers for the income statement but returns empty
  // arrays for the balance sheet and cash flow, so the timeseries endpoint
  // supplies those. Without it a non-US issuer has no assets, no cash flow, and
  // therefore no leverage or liquidity metrics at all.
  const timeseries = await fetchYahooTimeseries(symbol, "annual").catch(() => [] as TimeseriesPeriod[]);
  const annual = mergeStatements(buildStatements(result), timeseries);
  // Without a sector, a statement, or a market cap there is nothing worth
  // showing — which is the normal case for indices, FX pairs, and futures.
  if (!str(profile.sector) && !annual.length && num(detail.marketCap) === null) return null;

  return {
    symbol: symbol.toUpperCase(),
    name: str(price.longName) ?? str(price.shortName),
    currency: str(financial.financialCurrency) ?? str(price.currency) ?? str(detail.currency),
    sector: str(profile.sector),
    industry: str(profile.industry),
    country: str(profile.country),
    employees: num(profile.fullTimeEmployees),
    summary: str(profile.longBusinessSummary),
    website: str(profile.website),
    marketCap: num(detail.marketCap),
    sharesOutstanding: num(stats.sharesOutstanding) ?? num(price.sharesOutstanding) ?? timeseries[0]?.sharesOutstanding ?? null,
    price: num(financial.currentPrice) ?? num(price.regularMarketPrice),
    priceToSales: num(detail.priceToSalesTrailing12Months),
    quickRatio: num(financial.quickRatio),
    trailingPe: num(detail.trailingPE),
    forwardPe: num(detail.forwardPE) ?? num(stats.forwardPE),
    priceToBook: num(stats.priceToBook),
    eps: num(stats.trailingEps),
    beta: num(stats.beta) ?? num(detail.beta),
    dividendYield: toPercent(num(detail.dividendYield)),
    // Yahoo reports these as fractions. They are converted here, at the
    // provider boundary, so every downstream consumer can rely on one unit.
    // Guessing the unit further downstream from the magnitude is what turned
    // Apple's 165% return on equity into "1.65%".
    profitMargin: toPercent(num(financial.profitMargins)),
    operatingMargin: toPercent(num(financial.operatingMargins)),
    returnOnEquity: toPercent(num(financial.returnOnEquity)),
    returnOnAssets: toPercent(num(financial.returnOnAssets)),
    revenueGrowth: toPercent(num(financial.revenueGrowth)),
    earningsGrowth: toPercent(num(financial.earningsGrowth)),
    debtToEquity: num(financial.debtToEquity),
    currentRatio: num(financial.currentRatio),
    totalRevenue: num(financial.totalRevenue),
    totalCash: num(financial.totalCash),
    totalDebt: num(financial.totalDebt),
    freeCashFlow: num(financial.freeCashflow),
    targetMeanPrice: num(financial.targetMeanPrice),
    recommendationKey: str(financial.recommendationKey),
    numberOfAnalystOpinions: num(financial.numberOfAnalystOpinions),
    annual,
    sourceAsOf: new Date().toISOString(),
    source: "Yahoo Finance (quoteSummary)",
  };
}
