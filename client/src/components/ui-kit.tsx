import { RefreshStatus } from "@/components/RefreshStatus";
import { useLanguage } from "@/contexts/LanguageContext";
import { directionTextClass, EMPTY, formatNumber, type Direction } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AlertTriangle, Inbox, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Shared presentation pieces used across every FinLens page.
 *
 * These exist so loading, error, and empty states look and behave the same
 * everywhere, which the data-integrity policy requires each panel to have.
 */

export function Panel({
  children,
  className,
  ...props
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <section className={cn("panel", className)} {...props}>
      {children}
    </section>
  );
}

export function PanelHeader({
  eyebrow,
  title,
  action,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-2 border-b border-border px-3 py-2.5", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="mt-0.5 text-sm font-semibold tracking-tight">{title}</h2>
      </div>
      {/* `shrink-0` keeps a short action on the title's line, but without a
          max-width a wide one (the six pair buttons on Capital Flows) could not
          shrink and pushed the whole page into horizontal scroll at 375px. The
          parent already wraps, so capping the width lets it drop to its own row
          and wrap internally instead. */}
      {action && <div className="min-w-0 max-w-full shrink-0">{action}</div>}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  updatedAt,
  loading,
  error,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  updatedAt?: string | null;
  loading?: boolean;
  error?: boolean;
  action?: ReactNode;
}) {
  return (
    <header className="panel flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <p className="eyebrow text-primary">{eyebrow}</p>
        <h1 className="mt-1 text-xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {action}
        {/* A page with no data to refresh -- the 404 route, for one -- has
            nothing to report, so the pill is omitted rather than shown in a
            permanent "awaiting refresh" state. */}
        {(updatedAt !== undefined || loading !== undefined || error !== undefined) && (
          <RefreshStatus updatedAt={updatedAt} loading={loading} error={error} />
        )}
      </div>
    </header>
  );
}

/**
 * The single loading / error / empty presentation.
 *
 * Every panel is required to render one of these rather than collapsing to
 * nothing, so a missing provider is always visible as a missing provider.
 */
export function StateBlock({
  variant,
  title,
  description,
  action,
  className,
}: {
  variant: "loading" | "error" | "empty";
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  const Icon = variant === "loading" ? Loader2 : variant === "error" ? AlertTriangle : Inbox;
  return (
    <div
      className={cn("flex flex-col items-center justify-center gap-2 px-4 py-10 text-center", className)}
      role={variant === "error" ? "alert" : undefined}
      aria-busy={variant === "loading" || undefined}
    >
      <Icon
        className={cn(
          "size-5",
          variant === "loading" && "animate-spin text-primary",
          variant === "error" && "text-destructive",
          variant === "empty" && "text-muted-foreground",
        )}
        aria-hidden="true"
      />
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-md text-xs leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/**
 * Where a price sits inside its 52-week range.
 *
 * The numeric bounds are shown alongside the bar so the position is readable
 * without relying on the visual alone.
 */
export function RangeBar({
  percentile,
  low,
  high,
  locale,
  className,
}: {
  percentile: number | null;
  low: number | null;
  high: number | null;
  locale: string;
  className?: string;
}) {
  const { isIndonesian } = useLanguage();
  if (percentile === null) {
    return <span className={cn("block text-right text-[11px] text-muted-foreground", className)}>{EMPTY}</span>;
  }
  return (
    <div
      className={cn("min-w-[104px] space-y-1", className)}
      role="img"
      aria-label={
        isIndonesian
          ? `Berada di ${percentile.toFixed(0)} persen rentang 52 minggu`
          : `At ${percentile.toFixed(0)} percent of the 52-week range`
      }
    >
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute top-0 h-full w-1 rounded-full bg-primary"
          style={{ left: `calc(${percentile}% - 2px)` }}
        />
      </div>
      <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>{formatNumber(low, locale)}</span>
        <span className="font-semibold text-foreground">{percentile.toFixed(0)}%</span>
        <span>{formatNumber(high, locale)}</span>
      </div>
    </div>
  );
}

/**
 * Compact trend line.
 *
 * Decorative by design — it carries no axis and no labels, so it is hidden from
 * assistive technology and the same information is available numerically in the
 * change column beside it.
 */
export function Sparkline({
  values,
  direction = "flat",
  width = 88,
  height = 24,
  className,
}: {
  values: number[];
  direction?: Direction;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (values.length < 2) {
    return <span className={cn("block text-[11px] text-muted-foreground", className)}>{EMPTY}</span>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.01 || 1;
  const step = width / (values.length - 1);
  const points = values.map((value, index) => {
    const x = index * step;
    const y = height - ((value - min) / span) * (height - 3) - 1.5;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn("overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(
          direction === "up" && "stroke-bull",
          direction === "down" && "stroke-bear",
          direction === "flat" && "stroke-muted-foreground",
        )}
      />
    </svg>
  );
}

/** A labelled number with optional delta, used across dashboard tiles. */
export function Stat({
  label,
  value,
  sub,
  direction,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  direction?: Direction;
  className?: string;
}) {
  return (
    <div className={cn("panel-sunken px-2.5 py-2", className)}>
      <div className="eyebrow flex items-center gap-1">{label}</div>
      {/* A div, not a p: callers pass rich values such as RangeBar, and a block
          element inside a paragraph is invalid HTML that React warns about. */}
      <div className={cn("mt-1 font-mono text-sm font-semibold tabular", direction && directionTextClass[direction])}>
        {value}
      </div>
      {sub && <p className="mt-0.5 text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
