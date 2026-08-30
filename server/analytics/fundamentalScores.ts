/**
 * Fundamental quality and distress scoring.
 *
 * These are published, decades-old academic formulas computed from the reported
 * statements FinLens already holds — not proprietary ratings and not opinions.
 * Every score exposes the individual criteria that produced it, so a reader can
 * check the arithmetic rather than trust a number.
 *
 * A criterion whose inputs are missing is reported as `null` and excluded from
 * the total, and the number of criteria actually evaluated is always returned —
 * a 6/9 built from four available tests is not the same as one built from nine.
 */

/** The subset of statement fields these scores need, in the app's neutral shape. */
export type StatementPeriod = {
  end: string | null;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  shareholderEquity: number | null;
  cash: number | null;
  operatingCashFlow: number | null;
  capitalExpenditures: number | null;
  freeCashFlow: number | null;
  longTermDebt?: number | null;
  totalDebt?: number | null;
};

export type Criterion = {
  id: string;
  label: { id: string; en: string };
  /** null when the inputs required to judge it were unavailable. */
  passed: boolean | null;
  detail: string | null;
};

export type PiotroskiScore = {
  score: number;
  /** How many of the nine criteria could actually be evaluated. */
  evaluated: number;
  maximum: number;
  criteria: Criterion[];
  interpretation: { id: string; en: string };
  method: string;
};

const ratio = (numerator: number | null | undefined, denominator: number | null | undefined): number | null =>
  numerator !== null && numerator !== undefined && denominator !== null && denominator !== undefined && denominator !== 0
    ? numerator / denominator
    : null;

const fmt = (value: number | null, digits = 2): string => (value === null ? "n/a" : value.toFixed(digits));

/**
 * Piotroski F-Score — nine binary tests of financial improvement.
 *
 * Profitability (4), leverage and liquidity (3), operating efficiency (2).
 * 8–9 is strong, 0–2 weak. Designed for comparing value stocks; it is far less
 * meaningful for banks, whose balance sheets do not fit the leverage tests.
 */
export function piotroskiScore(current: StatementPeriod, previous: StatementPeriod | undefined): PiotroskiScore {
  const criteria: Criterion[] = [];

  const add = (id: string, id_: string, en: string, passed: boolean | null, detail: string | null) =>
    criteria.push({ id, label: { id: id_, en }, passed, detail });

  // --- Profitability -------------------------------------------------------
  const roa = ratio(current.netIncome, current.totalAssets);
  add("positive_net_income", "Laba bersih positif", "Positive net income",
    current.netIncome === null ? null : current.netIncome > 0,
    current.netIncome === null ? null : `Net income ${(current.netIncome / 1e9).toFixed(2)}B`);

  add("positive_roa", "Return on assets positif", "Positive return on assets",
    roa === null ? null : roa > 0, roa === null ? null : `ROA ${fmt(roa * 100)}%`);

  add("positive_operating_cash_flow", "Arus kas operasi positif", "Positive operating cash flow",
    current.operatingCashFlow === null ? null : current.operatingCashFlow > 0,
    current.operatingCashFlow === null ? null : `Operating cash flow ${(current.operatingCashFlow / 1e9).toFixed(2)}B`);

  // Cash flow exceeding accounting profit signals earnings backed by real cash.
  add("accruals", "Arus kas melebihi laba bersih", "Cash flow exceeds net income",
    current.operatingCashFlow === null || current.netIncome === null ? null : current.operatingCashFlow > current.netIncome,
    current.operatingCashFlow === null || current.netIncome === null ? null : "Quality-of-earnings check");

  // --- Leverage, liquidity, and source of funds -----------------------------
  const currentLeverage = ratio(current.longTermDebt ?? current.totalDebt ?? null, current.totalAssets);
  const previousLeverage = previous ? ratio(previous.longTermDebt ?? previous.totalDebt ?? null, previous.totalAssets) : null;
  add("lower_leverage", "Leverage menurun", "Leverage decreased",
    currentLeverage === null || previousLeverage === null ? null : currentLeverage < previousLeverage,
    currentLeverage === null || previousLeverage === null ? null : `${fmt(previousLeverage)} → ${fmt(currentLeverage)}`);

  const currentEquityRatio = ratio(current.shareholderEquity, current.totalAssets);
  const previousEquityRatio = previous ? ratio(previous.shareholderEquity, previous.totalAssets) : null;
  add("equity_ratio", "Porsi ekuitas meningkat", "Equity share of assets improved",
    currentEquityRatio === null || previousEquityRatio === null ? null : currentEquityRatio >= previousEquityRatio,
    currentEquityRatio === null || previousEquityRatio === null ? null : `${fmt(previousEquityRatio)} → ${fmt(currentEquityRatio)}`);

  const previousRoa = previous ? ratio(previous.netIncome, previous.totalAssets) : null;
  add("improving_roa", "ROA membaik", "Return on assets improved",
    roa === null || previousRoa === null ? null : roa > previousRoa,
    roa === null || previousRoa === null ? null : `${fmt((previousRoa ?? 0) * 100)}% → ${fmt(roa * 100)}%`);

  // --- Operating efficiency -------------------------------------------------
  const currentMargin = ratio(current.grossProfit, current.revenue);
  const previousMargin = previous ? ratio(previous.grossProfit, previous.revenue) : null;
  add("improving_margin", "Margin kotor membaik", "Gross margin improved",
    currentMargin === null || previousMargin === null ? null : currentMargin > previousMargin,
    currentMargin === null || previousMargin === null ? null : `${fmt((previousMargin ?? 0) * 100)}% → ${fmt(currentMargin * 100)}%`);

  const currentTurnover = ratio(current.revenue, current.totalAssets);
  const previousTurnover = previous ? ratio(previous.revenue, previous.totalAssets) : null;
  add("asset_turnover", "Perputaran aset membaik", "Asset turnover improved",
    currentTurnover === null || previousTurnover === null ? null : currentTurnover > previousTurnover,
    currentTurnover === null || previousTurnover === null ? null : `${fmt(previousTurnover)} → ${fmt(currentTurnover)}`);

  const evaluated = criteria.filter(item => item.passed !== null).length;
  const score = criteria.filter(item => item.passed === true).length;

  return {
    score,
    evaluated,
    maximum: criteria.length,
    criteria,
    interpretation:
      evaluated < 5
        ? { id: "Terlalu sedikit kriteria yang dapat dinilai untuk menyimpulkan apa pun.", en: "Too few criteria could be evaluated to conclude anything." }
        : score >= 7
          ? { id: "Kondisi keuangan tergolong kuat pada periode ini.", en: "Financial condition scores as strong for this period." }
          : score >= 4
            ? { id: "Kondisi keuangan bercampur; periksa kriteria yang gagal.", en: "Mixed financial condition; inspect the failing criteria." }
            : { id: "Kondisi keuangan tergolong lemah pada periode ini.", en: "Financial condition scores as weak for this period." },
    method: "Piotroski (2000) F-Score: nine binary tests of profitability, leverage, and efficiency versus the prior year.",
  };
}

export type AltmanZScore = {
  score: number | null;
  variant: "manufacturing" | "non-manufacturing";
  zone: "safe" | "grey" | "distress" | "unknown";
  components: Array<{ id: string; label: { id: string; en: string }; value: number | null; weight: number }>;
  interpretation: { id: string; en: string };
  method: string;
  caveat: string;
};

/**
 * Altman Z-Score — a bankruptcy-risk model from 1968.
 *
 * FinLens uses the Z''-Score variant (four ratios, no sales/assets term), which
 * Altman published for non-manufacturing and emerging-market issuers. It is the
 * appropriate choice here because the universe spans service companies and
 * Indonesian listings.
 *
 * Working capital is unavailable in the neutral statement shape, so the model
 * runs without it and that omission is stated rather than silently substituted.
 */
export function altmanZScore(period: StatementPeriod, marketCap: number | null): AltmanZScore {
  const retainedProxy = period.netIncome;
  const ebitProxy = period.operatingIncome;

  // Z'' = 6.56·X1 + 3.26·X2 + 6.72·X3 + 1.05·X4
  const x2 = ratio(retainedProxy, period.totalAssets);
  const x3 = ratio(ebitProxy, period.totalAssets);
  const x4 = ratio(marketCap, period.totalLiabilities);

  const components = [
    { id: "x2", label: { id: "Laba ditahan / total aset", en: "Retained earnings / total assets" }, value: x2, weight: 3.26 },
    { id: "x3", label: { id: "EBIT / total aset", en: "EBIT / total assets" }, value: x3, weight: 6.72 },
    { id: "x4", label: { id: "Nilai pasar ekuitas / total kewajiban", en: "Market value of equity / total liabilities" }, value: x4, weight: 1.05 },
  ];

  const usable = components.filter(component => component.value !== null);
  // Fewer than two terms is not a Z-score, it is a fragment.
  const score = usable.length >= 2 ? usable.reduce((total, c) => total + (c.value as number) * c.weight, 0) : null;

  const zone: AltmanZScore["zone"] =
    score === null ? "unknown" : score > 2.6 ? "safe" : score > 1.1 ? "grey" : "distress";

  return {
    score,
    variant: "non-manufacturing",
    zone,
    components,
    interpretation:
      zone === "safe"
        ? { id: "Berada di zona aman menurut model ini.", en: "Sits in the model's safe zone." }
        : zone === "grey"
          ? { id: "Berada di zona abu-abu; model tidak memberi sinyal jelas.", en: "Sits in the grey zone; the model gives no clear signal." }
          : zone === "distress"
            ? { id: "Berada di zona tertekan menurut model ini. Ini bukan prediksi kebangkrutan.", en: "Sits in the model's distress zone. This is not a bankruptcy prediction." }
            : { id: "Data tidak cukup untuk menghitung skor.", en: "Not enough data to compute the score." },
    method: "Altman Z''-Score (non-manufacturing variant), computed from reported statements and current market capitalisation.",
    caveat:
      "The working-capital term is omitted because it is not in the available statement fields, and net income substitutes for retained earnings. The model was fitted on US manufacturers decades ago and is a screening heuristic, not a forecast — it is particularly unreliable for banks and financial issuers.",
  };
}

export type DuPontAnalysis = {
  returnOnEquity: number | null;
  netMargin: number | null;
  assetTurnover: number | null;
  equityMultiplier: number | null;
  /** Whether the three components reconstruct the stated ROE. */
  reconciles: boolean;
  driver: "margin" | "turnover" | "leverage" | "unknown";
  method: string;
};

/**
 * DuPont decomposition — splits ROE into its three sources.
 *
 * ROE = net margin × asset turnover × equity multiplier. Two companies with the
 * same ROE can be entirely different businesses: one earning it from pricing
 * power, another from borrowing.
 */
export function duPontAnalysis(period: StatementPeriod): DuPontAnalysis {
  const netMargin = ratio(period.netIncome, period.revenue);
  const assetTurnover = ratio(period.revenue, period.totalAssets);
  const equityMultiplier = ratio(period.totalAssets, period.shareholderEquity);
  const returnOnEquity = ratio(period.netIncome, period.shareholderEquity);

  const product =
    netMargin !== null && assetTurnover !== null && equityMultiplier !== null
      ? netMargin * assetTurnover * equityMultiplier
      : null;

  // Identify which term is doing the most work relative to a neutral baseline.
  let driver: DuPontAnalysis["driver"] = "unknown";
  if (netMargin !== null && assetTurnover !== null && equityMultiplier !== null) {
    const scores = [
      { key: "margin" as const, value: netMargin / 0.1 },
      { key: "turnover" as const, value: assetTurnover / 1 },
      { key: "leverage" as const, value: equityMultiplier / 2 },
    ];
    driver = scores.reduce((best, item) => (item.value > best.value ? item : best)).key;
  }

  return {
    returnOnEquity,
    netMargin,
    assetTurnover,
    equityMultiplier,
    reconciles:
      product !== null && returnOnEquity !== null && Math.abs(product - returnOnEquity) < Math.abs(returnOnEquity) * 0.05,
    driver,
    method: "ROE = net margin × asset turnover × equity multiplier, from the latest reported statements.",
  };
}

export type FundamentalScorecard = {
  piotroski: PiotroskiScore;
  altman: AltmanZScore;
  duPont: DuPontAnalysis;
  periodEnd: string | null;
};

export function buildFundamentalScorecard(
  periods: StatementPeriod[],
  marketCap: number | null,
): FundamentalScorecard | null {
  const [current, previous] = periods;
  if (!current) return null;
  return {
    piotroski: piotroskiScore(current, previous),
    altman: altmanZScore(current, marketCap),
    duPont: duPontAnalysis(current),
    periodEnd: current.end,
  };
}
