import { isMonetaryInstrument, useCurrency } from "@/contexts/CurrencyContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatCompact, formatCurrency, formatNumber } from "@/lib/format";
import { useCallback, useMemo } from "react";

/**
 * Formatting for monetary values, aware of the reader's display currency.
 *
 * Every money figure in the app should go through this rather than
 * `formatCurrency` directly, so a currency switch reaches all of it. Values
 * that are *not* money — ratios, percentages, share counts, index levels —
 * must keep using the plain formatters in `lib/format`.
 */
export function useMoney() {
  const { convert, resolveCurrency, isConverting, preference } = useCurrency();
  const { locale } = useLanguage();

  /** A full currency-formatted amount, e.g. "Rp 6.475" or "$319.70". */
  const money = useCallback(
    (value: number | null | undefined, fromCurrency: string | null | undefined) => {
      const result = convert(value, fromCurrency);
      return formatCurrency(result.value, result.currency, locale);
    },
    [convert, locale],
  );

  /** A compact amount for large figures, e.g. "795,62 T". */
  const compactMoney = useCallback(
    (value: number | null | undefined, fromCurrency: string | null | undefined) => {
      const result = convert(value, fromCurrency);
      if (result.value === null) return EMPTY;
      return `${formatCompact(result.value, locale)} ${result.currency}`;
    },
    [convert, locale],
  );

  /**
   * Formats an instrument's quoted value.
   *
   * Index levels and FX rates are quoted "in" a currency without being an
   * amount of it, so they are rendered as plain numbers and never converted.
   */
  const instrumentValue = useCallback(
    (
      value: number | null | undefined,
      fromCurrency: string | null | undefined,
      instrumentType: string | null | undefined,
      symbol?: string,
    ) => {
      if (!isMonetaryInstrument(instrumentType, symbol)) return formatNumber(value, locale);
      return money(value, fromCurrency);
    },
    [money, locale],
  );

  /** The currency code a value will actually be shown in. */
  const displayCurrency = useCallback(
    (fromCurrency: string | null | undefined) => resolveCurrency(fromCurrency),
    [resolveCurrency],
  );

  return useMemo(
    () => ({ money, compactMoney, instrumentValue, displayCurrency, isConverting, preference }),
    [money, compactMoney, instrumentValue, displayCurrency, isConverting, preference],
  );
}
