import { Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMoney } from "@/hooks/useMoney";
import { EMPTY, formatNumber } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { CalendarClock, Scissors } from "lucide-react";

/**
 * Dividends and splits an issuer has already announced.
 *
 * The free provider publishes announced history only — there is no forward
 * calendar here, so this panel says what has happened rather than what is
 * scheduled. Speculating on an unannounced corporate action from this data
 * would be reading something the data does not contain.
 */
export function CorporateActions({ symbol }: { symbol: string }) {
  const { isIndonesian, locale } = useLanguage();
  const { money } = useMoney();

  const actions = trpc.analysis.corporateActions.useQuery({ symbol }, { retry: false, refetchInterval: 12 * 60 * 60_000 });

  return (
    <Panel className="min-w-0">
      <PanelHeader
        eyebrow={isIndonesian ? "Riwayat yang sudah diumumkan" : "Announced history"}
        title={
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="size-4 text-info" aria-hidden="true" />
            {isIndonesian ? "Aksi korporasi" : "Corporate actions"}
          </span>
        }
      />
      {actions.isError ? (
        <StateBlock
          variant="empty"
          title={isIndonesian ? "Aksi korporasi tidak tersedia" : "No corporate actions available"}
          description={
            isIndonesian
              ? "Penyedia tidak mengembalikan riwayat dividen atau stock split untuk simbol ini."
              : "The provider returned no dividend or split history for this symbol."
          }
        />
      ) : actions.isLoading ? (
        <div className="p-3">
          <div className="h-32 animate-pulse rounded-lg bg-muted" />
        </div>
      ) : !actions.data?.actions.length ? (
        <StateBlock
          variant="empty"
          title={isIndonesian ? "Belum ada aksi korporasi tercatat" : "No corporate actions on record"}
          description={
            isIndonesian
              ? "Instrumen ini belum pernah membagikan dividen atau melakukan stock split dalam lima tahun terakhir."
              : "This instrument has paid no dividend and made no split in the last five years."
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
            <Stat label={isIndonesian ? "Dividen" : "Dividends"} value={actions.data.dividendCount} />
            <Stat label={isIndonesian ? "Stock split" : "Splits"} value={actions.data.splitCount} />
            <Stat
              label={isIndonesian ? "Dividen 12 bulan" : "Dividend, 12m"}
              value={money(actions.data.trailingTwelveMonthDividend, actions.data.currency)}
            />
            <Stat
              label={isIndonesian ? "Yield trailing" : "Trailing yield"}
              value={
                actions.data.trailingYieldPercent === null
                  ? EMPTY
                  : `${formatNumber(actions.data.trailingYieldPercent, locale, { maximumFractionDigits: 2 })}%`
              }
            />
          </div>
          <ul className="max-h-64 divide-y divide-border overflow-y-auto px-3">
            {actions.data.actions.slice(0, 20).map(action => (
              <li key={`${action.type}-${action.date}`} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="font-mono text-muted-foreground">
                  {new Date(action.date).toLocaleDateString(locale)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  {action.type === "split" && <Scissors className="size-3 text-warn" aria-hidden="true" />}
                  {action.type === "dividend"
                    ? isIndonesian ? "Dividen" : "Dividend"
                    : isIndonesian ? "Stock split" : "Split"}
                </span>
                <span className="font-mono tabular">
                  {action.type === "dividend"
                    ? money(action.amount, actions.data!.currency)
                    : (action.ratio ?? EMPTY)}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
            {actions.data.note}{" "}
            {isIndonesian
              ? "Yield trailing dihitung dari dividen dua belas bulan terakhir dibagi harga saat ini, jadi ia berubah setiap kali harga bergerak dan bukan janji pembayaran ke depan."
              : "The trailing yield is the last twelve months of dividends over the current price, so it moves whenever the price does and is not a promise of future payments."}
          </p>
        </>
      )}
    </Panel>
  );
}
