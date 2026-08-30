/**
 * Locale-aware formatters for market data.
 *
 * All display numbers go through here so precision, currency handling, and
 * compact notation stay consistent, and so `null` renders as an explicit
 * em-dash rather than a misleading zero.
 */

export const EMPTY = "—";

/** Significant digits scale with magnitude: FX needs 4dp, an index needs 2. */
function fractionDigitsFor(value: number): number {
  const magnitude = Math.abs(value);
  if (magnitude === 0) return 2;
  if (magnitude < 1) return 6;
  if (magnitude < 10) return 4;
  if (magnitude < 1000) return 2;
  return 2;
}

export function formatNumber(value: number | null | undefined, locale: string, options?: Intl.NumberFormatOptions): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: options?.maximumFractionDigits ?? fractionDigitsFor(value),
    maximumFractionDigits: fractionDigitsFor(value),
    ...options,
  }).format(value);
}

export function formatCurrency(
  value: number | null | undefined,
  currency: string | null | undefined,
  locale: string,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  const digits = fractionDigitsFor(value);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency || "USD",
      // IDR conventionally shows no decimals; large values do not need them either.
      minimumFractionDigits: currency === "IDR" || Math.abs(value) >= 10_000 ? 0 : digits,
      maximumFractionDigits: currency === "IDR" || Math.abs(value) >= 10_000 ? 0 : digits,
    }).format(value);
  } catch {
    // Intl throws on codes it does not recognise (some crypto and index pseudo-currencies).
    return `${formatNumber(value, locale)} ${currency ?? ""}`.trim();
  }
}

/** Always signed, because a change of +0.4% and -0.4% must never look alike. */
export function formatPercent(value: number | null | undefined, locale: string, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: "exceptZero",
  }).format(value);
  return `${formatted}%`;
}

export function formatSigned(value: number | null | undefined, locale: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: fractionDigitsFor(value),
    signDisplay: "exceptZero",
  }).format(value);
}

/** 1.24B / 1.24M — for market cap and volume, which are unreadable in full. */
export function formatCompact(value: number | null | undefined, locale: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 }).format(value);
}

export function formatDate(value: string | number | Date | null | undefined, locale: string): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

export function formatTime(value: string | number | Date | null | undefined, locale: string): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(date);
}

export function formatDateTime(value: string | number | Date | null | undefined, locale: string): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** "3 minutes ago" — used next to every provider timestamp. */
export function formatRelative(value: string | number | Date | null | undefined, locale: string): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const divisions: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.34524, "week"],
    [12, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];
  let duration = seconds;
  for (const [amount, unit] of divisions) {
    if (Math.abs(duration) < amount) return formatter.format(Math.round(duration), unit);
    duration /= amount;
  }
  return formatter.format(Math.round(duration), "year");
}

export type Direction = "up" | "down" | "flat";

export function directionOf(value: number | null | undefined): Direction {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

/**
 * Colour classes for a market move.
 *
 * Colour alone must never carry the meaning — pair these with the arrow from
 * `directionSymbol` or an explicit sign.
 */
export const directionTextClass: Record<Direction, string> = {
  up: "text-bull",
  down: "text-bear",
  flat: "text-muted-foreground",
};

export const directionBadgeClass: Record<Direction, string> = {
  up: "bg-bull-muted text-bull",
  down: "bg-bear-muted text-bear",
  flat: "bg-muted text-muted-foreground",
};

export const directionSymbol: Record<Direction, string> = {
  up: "▲",
  down: "▼",
  flat: "•",
};
