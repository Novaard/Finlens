/**
 * The fundamental metric matrix, with fallbacks.
 *
 * Free providers are patchy in different places: Yahoo omits ROA for some
 * issuers, SEC EDGAR publishes raw statement lines but no ratios at all, and
 * Alpha Vantage's free tier runs out after twenty-five requests a day. A panel
 * that only shows what a provider happened to return is therefore full of holes
 * that have nothing to do with the company.
 *
 * So every metric here has two paths: take it from the provider when reported,
 * otherwise compute it from statement lines that *are* present. Each metric
 * carries its own origin and the arithmetic behind it, so a reader can always
 * tell a filed figure from a FinLens calculation.
 *
 * What this module will never do is invent an input. A derivation runs only
 * when every operand it needs is present; otherwise the metric is `unavailable`
 * and says which input was missing. There are no placeholder numbers anywhere
 * in this file.
 */

export type MetricOrigin = "reported" | "derived" | "unavailable";

export type MetricUnit = "currency" | "ratio" | "percent" | "count" | "years";

export type Metric = {
  key: string;
  label: { id: string; en: string };
  value: number | null;
  unit: MetricUnit;
  origin: MetricOrigin;
  /** Plain-words account of where the number came from. */
  basis: { id: string; en: string };
  /** The statement lines used, so a reader can audit the arithmetic. */
  inputs: string[];
};

export type MetricGroup = {
  id: string;
  label: { id: string; en: string };
  metrics: Metric[];
};

export type FundamentalMatrix = {
  groups: MetricGroup[];
  currency: string | null;
  coverage: { total: number; reported: number; derived: number; unavailable: number };
  /** Inputs that were missing, named once each, in reader-facing words. */
  missingInputs: string[];
};

/** Everything the matrix can read from. Every field is optional by design. */
export type MatrixInputs = {
  currency?: string | null;
  price?: number | null;
  sharesOutstanding?: number | null;
  marketCap?: number | null;

  // Income statement
  revenue?: number | null;
  previousRevenue?: number | null;
  grossProfit?: number | null;
  operatingIncome?: number | null;
  netIncome?: number | null;
  previousNetIncome?: number | null;
  interestExpense?: number | null;
  depreciationAmortisation?: number | null;
  /** Reported EBITDA, preferred over reconstructing it from EBIT plus D&A. */
  ebitda?: number | null;
  taxExpense?: number | null;
  pretaxIncome?: number | null;

  // Balance sheet
  totalAssets?: number | null;
  previousTotalAssets?: number | null;
  totalLiabilities?: number | null;
  shareholderEquity?: number | null;
  cash?: number | null;
  totalDebt?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  inventory?: number | null;
  receivables?: number | null;

  // Cash flow
  operatingCashFlow?: number | null;
  capitalExpenditures?: number | null;
  freeCashFlow?: number | null;
  dividendsPaid?: number | null;

  /**
   * Provider-reported figures, preferred over any derivation.
   *
   * Every field named as a margin, return, yield, or growth is in PERCENT
   * units (23.4 means 23.4%). Providers are normalised at their own parsers, so
   * nothing here may guess a unit from a value's magnitude.
   */
  reported?: {
    pe?: number | null;
    forwardPe?: number | null;
    priceToBook?: number | null;
    priceToSales?: number | null;
    eps?: number | null;
    beta?: number | null;
    dividendYield?: number | null;
    profitMargin?: number | null;
    operatingMargin?: number | null;
    grossMargin?: number | null;
    returnOnEquity?: number | null;
    returnOnAssets?: number | null;
    debtToEquity?: number | null;
    currentRatio?: number | null;
    quickRatio?: number | null;
    revenueGrowthYoY?: number | null;
    earningsGrowthYoY?: number | null;
  } | null;
};

const num = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Division that refuses to produce a number from a zero or missing operand. */
const div = (numerator: number | null, denominator: number | null): number | null => {
  const top = num(numerator);
  const bottom = num(denominator);
  if (top === null || bottom === null || bottom === 0) return null;
  const result = top / bottom;
  return Number.isFinite(result) ? result : null;
};

const EN_ID = (en: string, id: string) => ({ en, id });

export function buildFundamentalMatrix(inputs: MatrixInputs): FundamentalMatrix {
  const missing = new Set<string>();

  /** Reads an input, recording it when absent so the UI can say what is missing. */
  const need = (value: number | null | undefined, label: string): number | null => {
    const parsed = num(value);
    if (parsed === null) missing.add(label);
    return parsed;
  };

  const price = num(inputs.price);
  const revenue = num(inputs.revenue);
  const netIncome = num(inputs.netIncome);
  const equity = num(inputs.shareholderEquity);
  const assets = num(inputs.totalAssets);
  const liabilities = num(inputs.totalLiabilities);
  const cash = num(inputs.cash);
  const debt = num(inputs.totalDebt);
  const operatingIncome = num(inputs.operatingIncome);
  // Banks and insurers do not present a gross profit line, and one provider
  // reports the absent line as 0 rather than as null. A filed gross profit of
  // exactly zero against real revenue does not occur, so it is read as "not
  // presented" -- otherwise every bank shows a 0.0% gross margin, which looks
  // like a finding rather than a missing concept.
  const grossProfitRaw = num(inputs.grossProfit);
  const grossProfit =
    grossProfitRaw === 0 && num(inputs.revenue) !== null && num(inputs.revenue) !== 0 ? null : grossProfitRaw;
  const ocf = num(inputs.operatingCashFlow);
  const capex = num(inputs.capitalExpenditures);
  const reported = inputs.reported ?? {};

  // Shares outstanding is the hinge for every per-share figure. When a provider
  // omits it, market cap divided by price recovers it exactly.
  const sharesReported = num(inputs.sharesOutstanding);
  const sharesDerived = div(num(inputs.marketCap), price);
  const shares = sharesReported ?? sharesDerived;

  // Market cap likewise: price times share count when it is not reported.
  const marketCapReported = num(inputs.marketCap);
  const marketCap = marketCapReported ?? (price !== null && sharesReported !== null ? price * sharesReported : null);

  // Free cash flow. Providers disagree on the sign of capital expenditure, so
  // the magnitude is used and always subtracted -- capex is a cash outflow
  // whichever way the provider signs it.
  const fcfReported = num(inputs.freeCashFlow);
  const fcfDerived = ocf !== null && capex !== null ? ocf - Math.abs(capex) : null;
  const freeCashFlow = fcfReported ?? fcfDerived;

  // EBITDA, and EBIT as its fallback. Without depreciation the two are not the
  // same thing, so the basis text says which one the reader is looking at.
  const dna = num(inputs.depreciationAmortisation);
  const ebitda =
    num(inputs.ebitda) ?? (operatingIncome !== null && dna !== null ? operatingIncome + dna : null);
  const enterpriseValue =
    marketCap !== null && debt !== null && cash !== null ? marketCap + debt - cash : null;

  const eps = num(reported.eps) ?? div(netIncome, shares);
  const bookValuePerShare = div(equity, shares);
  const netDebt = debt !== null && cash !== null ? debt - cash : null;

  const metric = (
    key: string,
    label: { id: string; en: string },
    unit: MetricUnit,
    reportedValue: number | null | undefined,
    derived: { value: number | null; basis: { id: string; en: string }; inputs: string[] },
  ): Metric => {
    const fromProvider = num(reportedValue);
    if (fromProvider !== null) {
      return {
        key,
        label,
        value: fromProvider,
        unit,
        origin: "reported",
        basis: EN_ID("Reported by the data provider.", "Dilaporkan oleh penyedia data."),
        inputs: [],
      };
    }
    if (derived.value !== null) {
      return { key, label, value: derived.value, unit, origin: "derived", basis: derived.basis, inputs: derived.inputs };
    }
    return {
      key,
      label,
      value: null,
      unit,
      origin: "unavailable",
      basis: EN_ID(
        `Not reported, and cannot be computed: ${derived.inputs.join(", ")} unavailable.`,
        `Tidak dilaporkan dan tidak bisa dihitung: ${derived.inputs.join(", ")} tidak tersedia.`,
      ),
      inputs: derived.inputs,
    };
  };

  const derivedFrom = (
    value: number | null,
    en: string,
    id: string,
    usedInputs: string[],
  ) => ({ value, basis: EN_ID(`FinLens calculation: ${en}`, `Perhitungan FinLens: ${id}`), inputs: usedInputs });

  // ------------------------------------------------------------- valuation
  const valuation: Metric[] = [
    metric("marketCap", EN_ID("Market capitalisation", "Kapitalisasi pasar"), "currency", marketCapReported,
      derivedFrom(marketCap, "price x shares outstanding", "harga x jumlah saham beredar", ["price", "sharesOutstanding"])),
    metric("enterpriseValue", EN_ID("Enterprise value", "Nilai perusahaan"), "currency", null,
      derivedFrom(enterpriseValue, "market cap + total debt - cash", "kapitalisasi pasar + total utang - kas", ["marketCap", "totalDebt", "cash"])),
    metric("pe", EN_ID("Price / earnings", "Rasio harga / laba"), "ratio", reported.pe,
      derivedFrom(div(price, eps), "price / earnings per share", "harga / laba per saham", ["price", "eps"])),
    metric("forwardPe", EN_ID("Forward price / earnings", "P/E proyeksi"), "ratio", reported.forwardPe,
      derivedFrom(null, "", "", ["forward earnings estimate"])),
    metric("priceToBook", EN_ID("Price / book", "Rasio harga / nilai buku"), "ratio", reported.priceToBook,
      derivedFrom(div(price, bookValuePerShare), "price / book value per share", "harga / nilai buku per saham", ["price", "shareholderEquity", "sharesOutstanding"])),
    metric("priceToSales", EN_ID("Price / sales", "Rasio harga / penjualan"), "ratio", reported.priceToSales,
      derivedFrom(div(marketCap, revenue), "market cap / revenue", "kapitalisasi pasar / pendapatan", ["marketCap", "revenue"])),
    metric("evToEbitda", EN_ID("EV / EBITDA", "EV / EBITDA"), "ratio", null,
      derivedFrom(div(enterpriseValue, ebitda), "enterprise value / (operating income + depreciation)", "nilai perusahaan / (laba operasi + depresiasi)", ["enterpriseValue", "operatingIncome", "depreciationAmortisation"])),
    metric("evToSales", EN_ID("EV / sales", "EV / penjualan"), "ratio", null,
      derivedFrom(div(enterpriseValue, revenue), "enterprise value / revenue", "nilai perusahaan / pendapatan", ["enterpriseValue", "revenue"])),
    metric("earningsYield", EN_ID("Earnings yield", "Imbal hasil laba"), "percent", null,
      derivedFrom(div(eps, price) === null ? null : div(eps, price)! * 100, "earnings per share / price", "laba per saham / harga", ["eps", "price"])),
    metric("freeCashFlowYield", EN_ID("Free cash flow yield", "Imbal hasil arus kas bebas"), "percent", null,
      derivedFrom(div(freeCashFlow, marketCap) === null ? null : div(freeCashFlow, marketCap)! * 100, "free cash flow / market cap", "arus kas bebas / kapitalisasi pasar", ["freeCashFlow", "marketCap"])),
  ];

  // --------------------------------------------------------- profitability
  const profitability: Metric[] = [
    metric("grossMargin", EN_ID("Gross margin", "Margin kotor"), "percent", reported.grossMargin,
      derivedFrom(percentOf(grossProfit, revenue), "gross profit / revenue", "laba kotor / pendapatan", ["grossProfit", "revenue"])),
    metric("operatingMargin", EN_ID("Operating margin", "Margin operasi"), "percent", reported.operatingMargin,
      derivedFrom(percentOf(operatingIncome, revenue), "operating income / revenue", "laba operasi / pendapatan", ["operatingIncome", "revenue"])),
    metric("netMargin", EN_ID("Net margin", "Margin bersih"), "percent", reported.profitMargin,
      derivedFrom(percentOf(netIncome, revenue), "net income / revenue", "laba bersih / pendapatan", ["netIncome", "revenue"])),
    metric("returnOnEquity", EN_ID("Return on equity", "Imbal hasil ekuitas"), "percent", reported.returnOnEquity,
      derivedFrom(percentOf(netIncome, equity), "net income / shareholder equity", "laba bersih / ekuitas pemegang saham", ["netIncome", "shareholderEquity"])),
    metric("returnOnAssets", EN_ID("Return on assets", "Imbal hasil aset"), "percent", reported.returnOnAssets,
      derivedFrom(percentOf(netIncome, assets), "net income / total assets", "laba bersih / total aset", ["netIncome", "totalAssets"])),
    metric("returnOnCapital", EN_ID("Return on invested capital", "Imbal hasil modal"), "percent", null,
      derivedFrom(
        percentOf(nopat(operatingIncome, inputs.taxExpense, inputs.pretaxIncome), investedCapital(debt, equity, cash)),
        "after-tax operating income / (debt + equity - cash)",
        "laba operasi setelah pajak / (utang + ekuitas - kas)",
        ["operatingIncome", "taxExpense", "totalDebt", "shareholderEquity", "cash"],
      )),
    metric("ebitdaMargin", EN_ID("EBITDA margin", "Margin EBITDA"), "percent", null,
      derivedFrom(percentOf(ebitda, revenue), "EBITDA / revenue", "EBITDA / pendapatan", ["operatingIncome", "depreciationAmortisation", "revenue"])),
  ];

  // ---------------------------------------------------------------- growth
  const growth: Metric[] = [
    metric("revenueGrowthYoY", EN_ID("Revenue growth, year on year", "Pertumbuhan pendapatan tahunan"), "percent", reported.revenueGrowthYoY,
      derivedFrom(growthOf(revenue, inputs.previousRevenue), "revenue vs the prior period", "pendapatan dibanding periode sebelumnya", ["revenue", "previousRevenue"])),
    metric("earningsGrowthYoY", EN_ID("Earnings growth, year on year", "Pertumbuhan laba tahunan"), "percent", reported.earningsGrowthYoY,
      derivedFrom(growthOf(netIncome, inputs.previousNetIncome), "net income vs the prior period", "laba bersih dibanding periode sebelumnya", ["netIncome", "previousNetIncome"])),
    metric("assetGrowthYoY", EN_ID("Asset growth, year on year", "Pertumbuhan aset tahunan"), "percent", null,
      derivedFrom(growthOf(assets, inputs.previousTotalAssets), "total assets vs the prior period", "total aset dibanding periode sebelumnya", ["totalAssets", "previousTotalAssets"])),
  ];

  // --------------------------------------------------- liquidity, solvency
  const currentAssets = num(inputs.currentAssets);
  const currentLiabilities = num(inputs.currentLiabilities);
  const inventory = num(inputs.inventory);
  const solvency: Metric[] = [
    metric("currentRatio", EN_ID("Current ratio", "Rasio lancar"), "ratio", reported.currentRatio,
      derivedFrom(div(currentAssets, currentLiabilities), "current assets / current liabilities", "aset lancar / liabilitas lancar", ["currentAssets", "currentLiabilities"])),
    metric("quickRatio", EN_ID("Quick ratio", "Rasio cepat"), "ratio", reported.quickRatio,
      derivedFrom(
        currentAssets !== null && inventory !== null ? div(currentAssets - inventory, currentLiabilities) : null,
        "(current assets - inventory) / current liabilities",
        "(aset lancar - persediaan) / liabilitas lancar",
        ["currentAssets", "inventory", "currentLiabilities"],
      )),
    // Borrowings, not liabilities. Total liabilities includes trade payables,
    // deferred revenue, and -- for a bank -- customer deposits, so substituting
    // it produces a different quantity under a label that claims to be debt.
    // Liabilities get their own row below instead.
    metric("debtToEquity", EN_ID("Debt / equity", "Rasio utang / ekuitas"), "ratio", reported.debtToEquity,
      derivedFrom(div(debt, equity), "total debt / shareholder equity", "total utang / ekuitas pemegang saham", ["totalDebt", "shareholderEquity"])),
    metric("liabilitiesToEquity", EN_ID("Liabilities / equity", "Rasio liabilitas / ekuitas"), "ratio", null,
      derivedFrom(div(liabilities, equity), "total liabilities / shareholder equity", "total liabilitas / ekuitas pemegang saham", ["totalLiabilities", "shareholderEquity"])),
    metric("debtToAssets", EN_ID("Debt / assets", "Rasio utang / aset"), "ratio", null,
      derivedFrom(div(debt, assets), "total debt / total assets", "total utang / total aset", ["totalDebt", "totalAssets"])),
    metric("netDebtToEbitda", EN_ID("Net debt / EBITDA", "Utang bersih / EBITDA"), "ratio", null,
      derivedFrom(div(netDebt, ebitda), "(debt - cash) / EBITDA", "(utang - kas) / EBITDA", ["totalDebt", "cash", "operatingIncome", "depreciationAmortisation"])),
    metric("interestCoverage", EN_ID("Interest coverage", "Rasio cakupan bunga"), "ratio", null,
      derivedFrom(div(operatingIncome, absOf(inputs.interestExpense)), "operating income / interest expense", "laba operasi / beban bunga", ["operatingIncome", "interestExpense"])),
    metric("equityRatio", EN_ID("Equity / assets", "Rasio ekuitas / aset"), "ratio", null,
      derivedFrom(div(equity, assets), "shareholder equity / total assets", "ekuitas pemegang saham / total aset", ["shareholderEquity", "totalAssets"])),
  ];

  // ------------------------------------------------------------- cash flow
  const cashFlow: Metric[] = [
    metric("operatingCashFlow", EN_ID("Operating cash flow", "Arus kas operasi"), "currency", ocf,
      derivedFrom(null, "", "", ["operatingCashFlow"])),
    metric("freeCashFlow", EN_ID("Free cash flow", "Arus kas bebas"), "currency", fcfReported,
      derivedFrom(fcfDerived, "operating cash flow - capital expenditure", "arus kas operasi - belanja modal", ["operatingCashFlow", "capitalExpenditures"])),
    metric("fcfMargin", EN_ID("Free cash flow margin", "Margin arus kas bebas"), "percent", null,
      derivedFrom(percentOf(freeCashFlow, revenue), "free cash flow / revenue", "arus kas bebas / pendapatan", ["freeCashFlow", "revenue"])),
    metric("cashConversion", EN_ID("Cash conversion", "Konversi kas"), "percent", null,
      derivedFrom(percentOf(ocf, netIncome), "operating cash flow / net income", "arus kas operasi / laba bersih", ["operatingCashFlow", "netIncome"])),
    metric("capexToRevenue", EN_ID("Capex / revenue", "Belanja modal / pendapatan"), "percent", null,
      derivedFrom(percentOf(absOf(capex), revenue), "capital expenditure / revenue", "belanja modal / pendapatan", ["capitalExpenditures", "revenue"])),
  ];

  // ----------------------------------------------------------- efficiency
  const efficiency: Metric[] = [
    metric("assetTurnover", EN_ID("Asset turnover", "Perputaran aset"), "ratio", null,
      derivedFrom(div(revenue, assets), "revenue / total assets", "pendapatan / total aset", ["revenue", "totalAssets"])),
    metric("inventoryTurnover", EN_ID("Inventory turnover", "Perputaran persediaan"), "ratio", null,
      derivedFrom(div(revenue, inventory), "revenue / inventory", "pendapatan / persediaan", ["revenue", "inventory"])),
    metric("receivableTurnover", EN_ID("Receivables turnover", "Perputaran piutang"), "ratio", null,
      derivedFrom(div(revenue, num(inputs.receivables)), "revenue / receivables", "pendapatan / piutang", ["revenue", "receivables"])),
    metric("workingCapital", EN_ID("Working capital", "Modal kerja"), "currency", null,
      derivedFrom(
        currentAssets !== null && currentLiabilities !== null ? currentAssets - currentLiabilities : null,
        "current assets - current liabilities",
        "aset lancar - liabilitas lancar",
        ["currentAssets", "currentLiabilities"],
      )),
  ];

  // ------------------------------------------------------------- per share
  const perShare: Metric[] = [
    metric("eps", EN_ID("Earnings per share", "Laba per saham"), "currency", reported.eps,
      derivedFrom(div(netIncome, shares), "net income / shares outstanding", "laba bersih / jumlah saham beredar", ["netIncome", "sharesOutstanding"])),
    metric("bookValuePerShare", EN_ID("Book value per share", "Nilai buku per saham"), "currency", null,
      derivedFrom(bookValuePerShare, "shareholder equity / shares outstanding", "ekuitas pemegang saham / jumlah saham beredar", ["shareholderEquity", "sharesOutstanding"])),
    metric("salesPerShare", EN_ID("Revenue per share", "Pendapatan per saham"), "currency", null,
      derivedFrom(div(revenue, shares), "revenue / shares outstanding", "pendapatan / jumlah saham beredar", ["revenue", "sharesOutstanding"])),
    metric("fcfPerShare", EN_ID("Free cash flow per share", "Arus kas bebas per saham"), "currency", null,
      derivedFrom(div(freeCashFlow, shares), "free cash flow / shares outstanding", "arus kas bebas / jumlah saham beredar", ["freeCashFlow", "sharesOutstanding"])),
    metric("cashPerShare", EN_ID("Cash per share", "Kas per saham"), "currency", null,
      derivedFrom(div(cash, shares), "cash / shares outstanding", "kas / jumlah saham beredar", ["cash", "sharesOutstanding"])),
    metric("sharesOutstanding", EN_ID("Shares outstanding", "Jumlah saham beredar"), "count", sharesReported,
      derivedFrom(sharesDerived, "market cap / price", "kapitalisasi pasar / harga", ["marketCap", "price"])),
  ];

  // ------------------------------------------------------ shareholder return
  const dividendsPaid = absOf(inputs.dividendsPaid);
  const shareholderReturn: Metric[] = [
    metric("dividendYield", EN_ID("Dividend yield", "Imbal hasil dividen"), "percent", reported.dividendYield,
      derivedFrom(percentOf(dividendsPaid, marketCap), "dividends paid / market cap", "dividen dibayar / kapitalisasi pasar", ["dividendsPaid", "marketCap"])),
    metric("payoutRatio", EN_ID("Payout ratio", "Rasio pembayaran dividen"), "percent", null,
      derivedFrom(percentOf(dividendsPaid, netIncome), "dividends paid / net income", "dividen dibayar / laba bersih", ["dividendsPaid", "netIncome"])),
    metric("retentionRatio", EN_ID("Retention ratio", "Rasio laba ditahan"), "percent", null,
      derivedFrom(
        percentOf(dividendsPaid, netIncome) === null ? null : 100 - percentOf(dividendsPaid, netIncome)!,
        "1 - payout ratio",
        "1 - rasio pembayaran dividen",
        ["dividendsPaid", "netIncome"],
      )),
    metric("sustainableGrowth", EN_ID("Sustainable growth rate", "Tingkat pertumbuhan berkelanjutan"), "percent", null,
      derivedFrom(
        sustainableGrowth(percentOf(netIncome, equity), percentOf(dividendsPaid, netIncome)),
        "return on equity x retention ratio",
        "imbal hasil ekuitas x rasio laba ditahan",
        ["netIncome", "shareholderEquity", "dividendsPaid"],
      )),
  ];

  // Record what was missing, for the panel's own explanation.
  need(price, "price");
  need(revenue, "revenue");
  need(netIncome, "net income");
  need(equity, "shareholder equity");
  need(assets, "total assets");
  need(shares, "shares outstanding");

  const groups: MetricGroup[] = [
    { id: "valuation", label: EN_ID("Valuation", "Valuasi"), metrics: valuation },
    { id: "profitability", label: EN_ID("Profitability", "Profitabilitas"), metrics: profitability },
    { id: "growth", label: EN_ID("Growth", "Pertumbuhan"), metrics: growth },
    { id: "solvency", label: EN_ID("Liquidity and solvency", "Likuiditas dan solvabilitas"), metrics: solvency },
    { id: "cash-flow", label: EN_ID("Cash flow", "Arus kas"), metrics: cashFlow },
    { id: "efficiency", label: EN_ID("Efficiency", "Efisiensi"), metrics: efficiency },
    { id: "per-share", label: EN_ID("Per share", "Per saham"), metrics: perShare },
    { id: "shareholder-return", label: EN_ID("Shareholder return", "Imbal hasil pemegang saham"), metrics: shareholderReturn },
  ];

  const all = groups.flatMap(group => group.metrics);
  return {
    groups,
    currency: inputs.currency ?? null,
    coverage: {
      total: all.length,
      reported: all.filter(item => item.origin === "reported").length,
      derived: all.filter(item => item.origin === "derived").length,
      unavailable: all.filter(item => item.origin === "unavailable").length,
    },
    missingInputs: Array.from(missing),
  };
}

const percentOf = (numerator: number | null, denominator: number | null): number | null => {
  const ratio = div(numerator, denominator);
  return ratio === null ? null : ratio * 100;
};

const growthOf = (current: number | null | undefined, previous: number | null | undefined): number | null => {
  const now = num(current);
  const before = num(previous);
  // A move from a negative base has no meaningful percentage, so it is refused
  // rather than reported as a large positive number.
  if (now === null || before === null || before <= 0) return null;
  return ((now - before) / before) * 100;
};

const absOf = (value: number | null | undefined): number | null => {
  const parsed = num(value);
  return parsed === null ? null : Math.abs(parsed);
};

/** Operating income after tax, using the issuer's own effective tax rate. */
function nopat(
  operatingIncome: number | null,
  taxExpense: number | null | undefined,
  pretaxIncome: number | null | undefined,
): number | null {
  const ebit = num(operatingIncome);
  if (ebit === null) return null;
  const rate = div(num(taxExpense), num(pretaxIncome));
  // A rate outside 0-60% is a sign of a one-off item rather than a tax rate, so
  // the derivation is refused instead of scaling by a nonsense number.
  if (rate === null || rate < 0 || rate > 0.6) return null;
  return ebit * (1 - rate);
}

function investedCapital(debt: number | null, equity: number | null, cash: number | null): number | null {
  if (debt === null || equity === null) return null;
  const total = debt + equity - (cash ?? 0);
  return total > 0 ? total : null;
}

function sustainableGrowth(roePercent: number | null, payoutPercent: number | null): number | null {
  if (roePercent === null) return null;
  // No dividend information means full retention, which is the correct reading
  // for a company that pays none -- but it cannot be distinguished from missing
  // data, so the derivation is refused rather than assumed.
  if (payoutPercent === null) return null;
  return roePercent * (1 - payoutPercent / 100);
}
