import { InfoTip } from "@/components/InfoTip";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatRelative, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CircleDotDashed, Wifi, WifiOff } from "lucide-react";

/**
 * The provenance pill shown on every data panel.
 *
 * The data-integrity policy requires each number to carry a visible as-of time,
 * so this is not decoration — a panel without one is incomplete.
 */
export function RefreshStatus({
  updatedAt,
  loading = false,
  error = false,
  compact = false,
  className,
}: {
  updatedAt?: string | null;
  loading?: boolean;
  error?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { locale, isIndonesian } = useLanguage();

  const label = error
    ? isIndonesian ? "Sumber data tidak tersedia" : "Data source unavailable"
    : loading
      ? isIndonesian ? "Memperbarui…" : "Refreshing…"
      : updatedAt
        ? `${isIndonesian ? "Diperbarui" : "Updated"} ${formatRelative(updatedAt, locale)}`
        : isIndonesian ? "Menunggu pembaruan" : "Awaiting refresh";

  const Icon = error ? WifiOff : loading ? CircleDotDashed : Wifi;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        error
          ? "border-destructive/30 bg-bear-muted text-bear"
          : // Green is reserved for "we know when this data is from". With no
            // timestamp the pill stays neutral rather than signalling health it
            // cannot vouch for.
            updatedAt || loading
            ? "border-primary/25 bg-bull-muted text-bull"
            : "border-border bg-muted text-muted-foreground",
        className,
      )}
      // Refresh chatter should not interrupt a screen reader mid-sentence.
      aria-live="polite"
      aria-atomic="true"
    >
      <Icon className={cn("size-3 shrink-0", loading && "animate-spin")} aria-hidden="true" />
      {!compact && (
        <>
          <span title={updatedAt ? formatTime(updatedAt, locale) : undefined}>{label}</span>
          <InfoTip term="asOf" className="text-current opacity-70 hover:opacity-100" />
        </>
      )}
    </div>
  );
}
