import { trpc } from "@/lib/trpc";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Display currency.
 *
 * Instruments are quoted in their home currency — BBCA.JK in IDR, Toyota in
 * JPY, ASML in EUR — which makes cross-market comparison hard. This lets the
 * reader pick one currency and see every monetary figure in it.
 *
 * ## What converts, and what must not
 *
 * Only **money** converts. Getting this wrong is the easy way to display
 * nonsense, so the rules are explicit:
 *
 *  - Convert: prices, market cap, revenue, earnings, cash, debt, EPS, dividends
 *  - Never convert: ratios (P/E, debt/equity), percentages, share counts and
 *    volume, and **index levels** — the S&P 500 at 7,711 is an index value, not
 *    7,711 US dollars, so restating it in rupiah would be meaningless.
 *
 * Conversion uses today's rate. For a live price that is correct; for a figure
 * from an old annual report it is an approximation, and the UI says so wherever
 * historical statements are shown.
 */

/**
 * Every currency a market in the FinLens catalogue trades in.
 *
 * The list is deliberately as wide as the market catalogue: a reader in Riyadh
 * or São Paulo should be able to read the whole app in their own money, not
 * only in the handful of reserve currencies. A currency the live FX table does
 * not cover is shown as unavailable in the picker rather than being offered and
 * then silently failing.
 */
export const DISPLAY_CURRENCIES = [
  { code: "IDR", label: { id: "Rupiah Indonesia", en: "Indonesian Rupiah" }, symbol: "Rp" },
  { code: "USD", label: { id: "Dolar AS", en: "US Dollar" }, symbol: "$" },
  { code: "EUR", label: { id: "Euro", en: "Euro" }, symbol: "€" },
  { code: "GBP", label: { id: "Pound Inggris", en: "British Pound" }, symbol: "£" },
  { code: "JPY", label: { id: "Yen Jepang", en: "Japanese Yen" }, symbol: "¥" },
  { code: "CNY", label: { id: "Yuan Tiongkok", en: "Chinese Yuan" }, symbol: "¥" },
  { code: "HKD", label: { id: "Dolar Hong Kong", en: "Hong Kong Dollar" }, symbol: "HK$" },
  { code: "SGD", label: { id: "Dolar Singapura", en: "Singapore Dollar" }, symbol: "S$" },
  { code: "MYR", label: { id: "Ringgit Malaysia", en: "Malaysian Ringgit" }, symbol: "RM" },
  { code: "THB", label: { id: "Baht Thailand", en: "Thai Baht" }, symbol: "฿" },
  { code: "PHP", label: { id: "Peso Filipina", en: "Philippine Peso" }, symbol: "₱" },
  { code: "VND", label: { id: "Dong Vietnam", en: "Vietnamese Dong" }, symbol: "₫" },
  { code: "KRW", label: { id: "Won Korea", en: "South Korean Won" }, symbol: "₩" },
  { code: "TWD", label: { id: "Dolar Taiwan", en: "Taiwan Dollar" }, symbol: "NT$" },
  { code: "INR", label: { id: "Rupee India", en: "Indian Rupee" }, symbol: "₹" },
  { code: "AUD", label: { id: "Dolar Australia", en: "Australian Dollar" }, symbol: "A$" },
  { code: "NZD", label: { id: "Dolar Selandia Baru", en: "New Zealand Dollar" }, symbol: "NZ$" },
  { code: "CHF", label: { id: "Franc Swiss", en: "Swiss Franc" }, symbol: "Fr" },
  { code: "SEK", label: { id: "Krona Swedia", en: "Swedish Krona" }, symbol: "kr" },
  { code: "NOK", label: { id: "Krone Norwegia", en: "Norwegian Krone" }, symbol: "kr" },
  { code: "PLN", label: { id: "Zloty Polandia", en: "Polish Zloty" }, symbol: "zł" },
  { code: "CAD", label: { id: "Dolar Kanada", en: "Canadian Dollar" }, symbol: "C$" },
  { code: "BRL", label: { id: "Real Brasil", en: "Brazilian Real" }, symbol: "R$" },
  { code: "MXN", label: { id: "Peso Meksiko", en: "Mexican Peso" }, symbol: "Mex$" },
  { code: "ARS", label: { id: "Peso Argentina", en: "Argentine Peso" }, symbol: "$" },
  { code: "CLP", label: { id: "Peso Chili", en: "Chilean Peso" }, symbol: "CLP$" },
  { code: "SAR", label: { id: "Riyal Saudi", en: "Saudi Riyal" }, symbol: "﷼" },
  { code: "AED", label: { id: "Dirham UEA", en: "UAE Dirham" }, symbol: "د.إ" },
  { code: "QAR", label: { id: "Riyal Qatar", en: "Qatari Riyal" }, symbol: "﷼" },
  { code: "TRY", label: { id: "Lira Turki", en: "Turkish Lira" }, symbol: "₺" },
  { code: "ZAR", label: { id: "Rand Afrika Selatan", en: "South African Rand" }, symbol: "R" },
  { code: "EGP", label: { id: "Pound Mesir", en: "Egyptian Pound" }, symbol: "E£" },
  { code: "ILS", label: { id: "Shekel Israel", en: "Israeli Shekel" }, symbol: "₪" },
] as const;

export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number]["code"];

/** True when `code` is one the picker can offer at all. */
export const isDisplayCurrency = (code: string | null | undefined): code is DisplayCurrency =>
  !!code && DISPLAY_CURRENCIES.some(entry => entry.code === code);

/** `null` means "leave every instrument in its own currency". */
export type CurrencyPreference = DisplayCurrency | null;

const STORAGE_KEY = "finlens-display-currency";

/**
 * Currencies quoted in minor units by the price provider.
 *
 * London listings report pence, not pounds, so a raw value must be divided by
 * 100 before it can be treated as GBP.
 */
const MINOR_UNIT_CURRENCIES: Record<string, { major: string; divisor: number }> = {
  GBp: { major: "GBP", divisor: 100 },
  ZAc: { major: "ZAR", divisor: 100 },
  ILA: { major: "ILS", divisor: 100 },
};

type ConversionResult = {
  /** The converted amount, or null when no rate could be found. */
  value: number | null;
  /** The currency the value is now expressed in. */
  currency: string;
  /** True when the amount was actually converted rather than passed through. */
  converted: boolean;
};

type CurrencyContextValue = {
  preference: CurrencyPreference;
  setPreference: (preference: CurrencyPreference) => void;
  /** True when a display currency is active. */
  isConverting: boolean;
  /** USD-based rate table; `rates[X]` is how many X one USD buys. */
  rates: Record<string, number> | null;
  ratesUpdatedAt: string | null;
  ratesSource: string | null;
  loading: boolean;
  /** Converts a monetary amount from one currency into the display currency. */
  convert: (value: number | null | undefined, fromCurrency: string | null | undefined) => ConversionResult;
  /** The currency a monetary value will be displayed in, given its source currency. */
  resolveCurrency: (fromCurrency: string | null | undefined) => string;
  currencies: typeof DISPLAY_CURRENCIES;
};

const CurrencyContext = createContext<CurrencyContextValue | undefined>(undefined);

/**
 * Reads the stored choice.
 *
 * `undefined` means the reader has never chosen — which is different from
 * having chosen "native", and is what lets the home market seed the default
 * without ever overriding a deliberate choice.
 */
function readStoredPreference(): CurrencyPreference | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === null) return undefined;
    if (stored === "native") return null;
    if (isDisplayCurrency(stored)) return stored;
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return undefined;
}

export function CurrencyProvider({
  children,
  homeCurrency = null,
}: {
  children: React.ReactNode;
  /**
   * The currency of the reader's home market. Used only to seed the default
   * for a reader who has not chosen yet, so someone in Jakarta sees rupiah on
   * first run without being locked out of switching.
   */
  homeCurrency?: string | null;
}) {
  const [stored, setStored] = useState<CurrencyPreference | undefined>(readStoredPreference);

  const preference: CurrencyPreference =
    stored !== undefined ? stored : isDisplayCurrency(homeCurrency) ? homeCurrency : null;

  const setPreferenceState = useCallback((next: CurrencyPreference) => setStored(next), []);

  // One USD-based table serves every pair: converting A→B is A→USD→B, so a
  // currency switch is instant and needs no refetch.
  const ratesQuery = trpc.fx.rates.useQuery(
    { base: "USD" },
    { staleTime: 60 * 60_000, refetchOnWindowFocus: false, retry: 1 },
  );

  useEffect(() => {
    // Only a real choice is written back. Leaving the key absent until then is
    // what keeps a later home-market change able to move the default.
    if (stored === undefined) return;
    try {
      localStorage.setItem(STORAGE_KEY, stored ?? "native");
    } catch {
      // Persisting the preference is best-effort.
    }
  }, [stored]);

  const rates = ratesQuery.data?.rates ?? null;

  /** Resolves a provider currency code to its major unit and scaling factor. */
  const normalise = useCallback((code: string) => {
    const minor = MINOR_UNIT_CURRENCIES[code];
    return minor ? { currency: minor.major, divisor: minor.divisor } : { currency: code.toUpperCase(), divisor: 1 };
  }, []);

  const convert = useCallback<CurrencyContextValue["convert"]>(
    (value, fromCurrency) => {
      const target = preference;
      if (value === null || value === undefined || !Number.isFinite(value)) {
        return { value: null, currency: target ?? (fromCurrency ?? "USD"), converted: false };
      }
      if (!fromCurrency) return { value, currency: target ?? "USD", converted: false };

      const { currency: source, divisor } = normalise(fromCurrency);
      const majorValue = value / divisor;

      // No preference, or already in the target currency: nothing to do beyond
      // the minor-unit correction.
      if (!target || source === target) {
        return { value: majorValue, currency: source === target ? target : source, converted: divisor !== 1 };
      }
      if (!rates) return { value: majorValue, currency: source, converted: false };

      const sourceRate = source === "USD" ? 1 : rates[source];
      const targetRate = target === "USD" ? 1 : rates[target];
      // A currency the rate table does not cover stays in its own units rather
      // than being silently mis-stated.
      if (typeof sourceRate !== "number" || typeof targetRate !== "number" || sourceRate === 0) {
        return { value: majorValue, currency: source, converted: false };
      }

      return { value: (majorValue / sourceRate) * targetRate, currency: target, converted: true };
    },
    [preference, rates, normalise],
  );

  const resolveCurrency = useCallback<CurrencyContextValue["resolveCurrency"]>(
    fromCurrency => {
      if (!fromCurrency) return preference ?? "USD";
      const { currency: source } = normalise(fromCurrency);
      if (!preference || preference === source) return source;
      const sourceRate = source === "USD" ? 1 : rates?.[source];
      const targetRate = preference === "USD" ? 1 : rates?.[preference];
      return typeof sourceRate === "number" && typeof targetRate === "number" ? preference : source;
    },
    [preference, rates, normalise],
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      preference,
      setPreference: setPreferenceState,
      isConverting: preference !== null,
      rates,
      ratesUpdatedAt: ratesQuery.data?.updatedAt ?? null,
      ratesSource: ratesQuery.data?.source ?? null,
      loading: ratesQuery.isLoading,
      convert,
      resolveCurrency,
      currencies: DISPLAY_CURRENCIES,
    }),
    [preference, rates, ratesQuery.data, ratesQuery.isLoading, convert, resolveCurrency],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error("useCurrency must be used within CurrencyProvider");
  return context;
}

/**
 * Whether an instrument's quoted value is real money.
 *
 * An index level is quoted "in" a currency but is not an amount of it, so
 * converting it would produce a meaningless number. Same for FX pairs, whose
 * price is already a rate between two currencies.
 */
export function isMonetaryInstrument(instrumentType: string | null | undefined, symbol?: string): boolean {
  const type = (instrumentType ?? "").toUpperCase();
  if (type === "INDEX" || type === "CURRENCY") return false;
  if (symbol && (symbol.startsWith("^") || symbol.includes("=X"))) return false;
  return true;
}
