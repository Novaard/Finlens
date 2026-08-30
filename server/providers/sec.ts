/**
 * US company fundamentals from SEC EDGAR.
 *
 * This is official filing data — the numbers companies actually reported in
 * their 10-K and 10-Q — served keyless with a generous rate limit. It replaces
 * Alpha Vantage as the primary fundamentals source for US-listed issuers, whose
 * free tier allows only 25 requests per day.
 *
 * SEC requires a descriptive `User-Agent` carrying a contact address and asks
 * for no more than 10 requests per second.
 * See https://www.sec.gov/os/webmaster-faq#developers
 */

import { fetchJson, SEC_USER_AGENT } from "./http";

const secHeaders = { "User-Agent": SEC_USER_AGENT };

export type FinancialPeriod = {
  /** Fiscal year the filing assigns to the period. */
  fiscalYear: number;
  /** Period end date, ISO `YYYY-MM-DD`. */
  end: string;
  form: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  eps: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  shareholderEquity: number | null;
  cash: number | null;
  operatingCashFlow: number | null;
  capitalExpenditures: number | null;
  /** Operating cash flow minus capital expenditure. */
  freeCashFlow: number | null;
  longTermDebt: number | null;
};

export type SecFundamentals = {
  symbol: string;
  cik: string;
  name: string;
  currency: string;
  annual: FinancialPeriod[];
  quarterly: FinancialPeriod[];
  /** Latest filing date seen across the extracted facts. */
  sourceAsOf: string | null;
  source: string;
};

type Fact = {
  fy?: number;
  fp?: string;
  form?: string;
  end?: string;
  val?: number;
  filed?: string;
  frame?: string;
};

type CompanyFacts = {
  cik?: number;
  entityName?: string;
  facts?: Record<string, Record<string, { units?: Record<string, Fact[]> }>>;
};

/**
 * Concept aliases.
 *
 * Filers pick different XBRL tags for the same line item — a retailer reports
 * `Revenues` where a software company reports
 * `RevenueFromContractWithCustomerExcludingAssessedTax`. The first tag present
 * on a company wins.
 */
const CONCEPTS = {
  revenue: [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "SalesRevenueGoodsNet",
  ],
  grossProfit: ["GrossProfit"],
  operatingIncome: ["OperatingIncomeLoss"],
  netIncome: ["NetIncomeLoss", "ProfitLoss"],
  eps: ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "EarningsPerShareBasic"],
  totalAssets: ["Assets"],
  totalLiabilities: ["Liabilities"],
  shareholderEquity: [
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
  ],
  cash: [
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
  ],
  operatingCashFlow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
  ],
  capitalExpenditures: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
  ],
  longTermDebt: ["LongTermDebtNoncurrent", "LongTermDebt"],
} as const;

type ConceptName = keyof typeof CONCEPTS;

// ---------------------------------------------------------------------------
// Ticker → CIK
// ---------------------------------------------------------------------------

type TickerMap = Map<string, { cik: string; title: string }>;
let tickerMapPromise: Promise<TickerMap> | null = null;

/**
 * Loads SEC's ticker directory (~800 KB, ~10k companies).
 *
 * Held in memory for the process lifetime because it changes at most daily and
 * every fundamentals lookup needs it.
 */
function loadTickerMap(): Promise<TickerMap> {
  if (tickerMapPromise) return tickerMapPromise;
  tickerMapPromise = (async () => {
    const payload = await fetchJson<Record<string, { cik_str?: number; ticker?: string; title?: string }>>(
      "https://www.sec.gov/files/company_tickers.json",
      { headers: secHeaders, timeoutMs: 30_000 },
    );
    const map: TickerMap = new Map();
    for (const entry of Object.values(payload)) {
      if (!entry?.ticker || entry.cik_str === undefined) continue;
      // CIK is zero-padded to ten digits in the data.sec.gov path.
      map.set(entry.ticker.toUpperCase(), {
        cik: String(entry.cik_str).padStart(10, "0"),
        title: entry.title ?? entry.ticker,
      });
    }
    return map;
  })().catch(error => {
    // Do not cache a failure: the next caller should get a fresh attempt.
    tickerMapPromise = null;
    throw error;
  });
  return tickerMapPromise;
}

/** Returns the zero-padded CIK for a ticker, or null when SEC does not list it. */
export async function resolveCik(symbol: string): Promise<{ cik: string; title: string } | null> {
  // SEC covers US registrants only, so an exchange-suffixed symbol never matches.
  if (symbol.includes(".") || symbol.includes("=") || symbol.includes("^") || symbol.includes("-USD")) return null;
  const map = await loadTickerMap();
  return map.get(symbol.toUpperCase()) ?? null;
}

// ---------------------------------------------------------------------------
// Fact extraction
// ---------------------------------------------------------------------------

/**
 * Picks one value per period end, preferring the most recently filed.
 *
 * A single period appears several times across filings — an original 10-K and
 * later comparatives — and restatements mean the newest filing is the accurate
 * one.
 */
function selectFacts(facts: Fact[], forms: string[]): Map<string, Fact> {
  const byEnd = new Map<string, Fact>();
  for (const fact of facts) {
    if (!fact.end || fact.val === undefined || !fact.form) continue;
    if (!forms.includes(fact.form)) continue;
    const existing = byEnd.get(fact.end);
    if (!existing || (fact.filed ?? "") > (existing.filed ?? "")) byEnd.set(fact.end, fact);
  }
  return byEnd;
}

/**
 * Collects facts from **every** alias tag for a concept, not just the first
 * present.
 *
 * Filers migrate tags over time: NVIDIA reported revenue under
 * `RevenueFromContractWithCustomerExcludingAssessedTax` until FY2022 and under
 * `Revenues` since. Taking the first tag that happens to exist would have
 * pinned that company to 2022 figures and presented them as current. Merging
 * the aliases and letting `selectFacts` resolve each period by filing date
 * gives the newest reported value regardless of which tag carries it.
 */
function conceptFacts(payload: CompanyFacts, concept: ConceptName): { unit: string; facts: Fact[] } | null {
  const gaap = payload.facts?.["us-gaap"];
  if (!gaap) return null;

  const merged: Fact[] = [];
  let chosenUnit: string | null = null;

  for (const tag of CONCEPTS[concept] as readonly string[]) {
    const units: Record<string, Fact[]> | undefined = gaap[tag]?.units;
    if (!units) continue;
    // Monetary facts are in USD; per-share facts use "USD/shares".
    const unit = Object.keys(units).find(key => key === "USD" || key === "USD/shares") ?? Object.keys(units)[0];
    if (!unit || !units[unit]?.length) continue;
    // Only merge tags that share a unit, so a per-share figure can never be
    // mixed into a monetary series.
    if (chosenUnit === null) chosenUnit = unit;
    else if (chosenUnit !== unit) continue;
    merged.push(...units[unit]);
  }

  return chosenUnit && merged.length ? { unit: chosenUnit, facts: merged } : null;
}

function buildPeriods(payload: CompanyFacts, forms: string[], limit: number): FinancialPeriod[] {
  const perConcept = new Map<ConceptName, Map<string, Fact>>();
  for (const concept of Object.keys(CONCEPTS) as ConceptName[]) {
    const found = conceptFacts(payload, concept);
    perConcept.set(concept, found ? selectFacts(found.facts, forms) : new Map());
  }

  // Revenue is the spine: a period without it is not a usable statement.
  const spine = perConcept.get("revenue") ?? new Map();
  const ends = Array.from(spine.keys()).sort().slice(-limit).reverse();

  const value = (concept: ConceptName, end: string): number | null => {
    const fact = perConcept.get(concept)?.get(end);
    return typeof fact?.val === "number" && Number.isFinite(fact.val) ? fact.val : null;
  };

  return ends.map(end => {
    const anchor = spine.get(end)!;
    const operatingCashFlow = value("operatingCashFlow", end);
    const capitalExpenditures = value("capitalExpenditures", end);
    return {
      fiscalYear: anchor.fy ?? Number(end.slice(0, 4)),
      end,
      form: anchor.form ?? "",
      revenue: value("revenue", end),
      grossProfit: value("grossProfit", end),
      operatingIncome: value("operatingIncome", end),
      netIncome: value("netIncome", end),
      eps: value("eps", end),
      totalAssets: value("totalAssets", end),
      totalLiabilities: value("totalLiabilities", end),
      shareholderEquity: value("shareholderEquity", end),
      cash: value("cash", end),
      operatingCashFlow,
      capitalExpenditures,
      // Capex is reported as a positive outflow, so it is subtracted.
      freeCashFlow:
        operatingCashFlow !== null && capitalExpenditures !== null
          ? operatingCashFlow - Math.abs(capitalExpenditures)
          : null,
      longTermDebt: value("longTermDebt", end),
    };
  });
}

/**
 * Fetches and normalises a company's reported financials.
 *
 * Returns `null` for any symbol SEC does not cover, which is every non-US
 * listing — callers fall back to another provider.
 */
export async function fetchSecFundamentals(symbol: string): Promise<SecFundamentals | null> {
  const resolved = await resolveCik(symbol);
  if (!resolved) return null;

  const payload = await fetchJson<CompanyFacts>(
    `https://data.sec.gov/api/xbrl/companyfacts/CIK${resolved.cik}.json`,
    { headers: secHeaders, timeoutMs: 30_000 },
  );

  const annual = buildPeriods(payload, ["10-K"], 5);
  const quarterly = buildPeriods(payload, ["10-Q"], 8);
  if (!annual.length && !quarterly.length) return null;

  // The newest filing date across the extracted facts is the honest as-of.
  let sourceAsOf: string | null = null;
  for (const concept of Object.keys(CONCEPTS) as ConceptName[]) {
    const found = conceptFacts(payload, concept);
    for (const fact of found?.facts ?? []) {
      if (fact.filed && (!sourceAsOf || fact.filed > sourceAsOf)) sourceAsOf = fact.filed;
    }
  }

  return {
    symbol: symbol.toUpperCase(),
    cik: resolved.cik,
    name: payload.entityName ?? resolved.title,
    currency: "USD",
    annual,
    quarterly,
    sourceAsOf,
    source: "SEC EDGAR (XBRL company facts)",
  };
}

export type DerivedRatios = {
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  returnOnEquity: number | null;
  returnOnAssets: number | null;
  debtToEquity: number | null;
  freeCashFlowMargin: number | null;
};

const NO_RATIOS: DerivedRatios = {
  grossMargin: null,
  operatingMargin: null,
  netMargin: null,
  returnOnEquity: null,
  returnOnAssets: null,
  debtToEquity: null,
  freeCashFlowMargin: null,
};

/**
 * Derived ratios, computed only where every input is present.
 *
 * Accepts `undefined` because a company can legitimately have no annual period
 * yet — a recent listing, or a reorganisation that created a new SEC registrant
 * (ticker XOM now resolves to a holding company with only quarterly filings).
 * Such a company must render as "not available", never crash the page.
 */
export function deriveRatios(period: FinancialPeriod | undefined | null): DerivedRatios {
  if (!period) return NO_RATIOS;

  const ratio = (numerator: number | null, denominator: number | null) =>
    numerator !== null && denominator !== null && denominator !== 0 ? numerator / denominator : null;

  const debtToEquity = ratio(
    period.totalLiabilities,
    period.shareholderEquity !== null && period.shareholderEquity > 0 ? period.shareholderEquity : null,
  );

  // Margins and returns are returned as PERCENTAGES, not fractions, so that
  // every provider path agrees on the unit. Mixing the two under one field name
  // is what let a 165% return on equity render as "1.65%".
  const percent = (numerator: number | null, denominator: number | null) => {
    const value = ratio(numerator, denominator);
    return value === null ? null : value * 100;
  };

  return {
    grossMargin: percent(period.grossProfit, period.revenue),
    operatingMargin: percent(period.operatingIncome, period.revenue),
    netMargin: percent(period.netIncome, period.revenue),
    returnOnEquity: percent(period.netIncome, period.shareholderEquity),
    returnOnAssets: percent(period.netIncome, period.totalAssets),
    // A ratio, not a percentage -- 1.5x leverage, not 150%.
    debtToEquity,
    freeCashFlowMargin: percent(period.freeCashFlow, period.revenue),
  };
}

/** Year-over-year growth between the two most recent annual periods. */
export function annualGrowth(periods: FinancialPeriod[] | undefined) {
  if (!periods) return { revenue: null, netIncome: null, operatingIncome: null };
  const [latest, previous] = periods;
  const growth = (a: number | null, b: number | null) =>
    a !== null && b !== null && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null;
  if (!latest || !previous) return { revenue: null, netIncome: null, operatingIncome: null };
  return {
    revenue: growth(latest.revenue, previous.revenue),
    netIncome: growth(latest.netIncome, previous.netIncome),
    operatingIncome: growth(latest.operatingIncome, previous.operatingIncome),
  };
}
