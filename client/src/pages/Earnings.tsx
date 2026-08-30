import { PlainNote } from "@/components/InfoTip";
import { InstrumentSearch } from "@/components/InstrumentSearch";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { useLanguage } from "@/contexts/LanguageContext";
import { directionOf, directionTextClass, EMPTY, formatDate, formatNumber } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CalendarDays, TrendingUp } from "lucide-react";
import { useState } from "react";

const toNumber = (value: string | null): number | null => {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export default function Earnings() {
  const { locale, isIndonesian } = useLanguage();
  const [symbol, setSymbol] = useState("AAPL");
  const [search, setSearch] = useState("AAPL");

  const earnings = trpc.market.earnings.useQuery({ symbol }, { refetchInterval: 12 * 60 * 60_000, retry: false });

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Analisis peristiwa instrumen" : "Instrument event analysis"}
        title={isIndonesian ? "Pelacak earnings" : "Earnings tracker"}
        description={
          isIndonesian
            ? "Agenda earnings, EPS aktual, EPS estimasi, dan selisihnya untuk instrumen yang sedang dipantau."
            : "The earnings agenda, actual EPS, estimated EPS, and the gap between them for the instrument you are monitoring."
        }
        updatedAt={earnings.data?.updatedAt}
        loading={earnings.isFetching}
        error={earnings.isError}
      />

      <Panel className="p-3">
        <InstrumentSearch
          value={search}
          onChange={setSearch}
          onSelect={next => setSymbol(next.toUpperCase())}
          isIndonesian={isIndonesian}
        />
      </Panel>

      <PlainNote className="px-1">
        {isIndonesian
          ? "“Kejutan” (surprise) adalah selisih antara laba per saham yang benar-benar dilaporkan dan yang diperkirakan analis. Selisih besar sering memicu pergerakan harga tajam."
          : "“Surprise” is the gap between the earnings per share actually reported and what analysts expected. Large gaps often trigger sharp price moves."}
      </PlainNote>

      {earnings.isError ? (
        <Panel>
          <StateBlock
            variant="empty"
            title={isIndonesian ? "Data earnings belum tersedia" : "Earnings data unavailable"}
            description={
              isIndonesian
                ? `Riwayat dan jadwal earnings untuk ${symbol} memerlukan kunci Alpha Vantage.`
                : `Earnings history and schedule for ${symbol} need an Alpha Vantage key.`
            }
          />
        </Panel>
      ) : (
        <section className="grid gap-3 lg:grid-cols-12">
          <Panel className="min-w-0 border-primary/20 bg-primary/[0.05] p-4 lg:col-span-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-primary" aria-hidden="true" />
              <p className="eyebrow">{isIndonesian ? "Laporan terjadwal berikutnya" : "Next scheduled report"}</p>
            </div>
            {earnings.isLoading ? (
              <div className="mt-3 h-20 animate-pulse rounded-lg bg-muted" />
            ) : earnings.data?.upcoming ? (
              <>
                <h2 className="mt-3 font-mono text-xl font-bold">
                  {formatDate(earnings.data.upcoming.reportDate, locale)}
                </h2>
                <p className="mt-1.5 text-xs font-semibold">{earnings.data.upcoming.name}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isIndonesian ? "Estimasi EPS" : "Estimated EPS"} {earnings.data.upcoming.estimate ?? EMPTY}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {isIndonesian ? "Akhir periode fiskal" : "Fiscal period ending"}{" "}
                  {earnings.data.upcoming.fiscalDateEnding ?? EMPTY}
                </p>
              </>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {isIndonesian
                  ? "Tidak ada laporan terjadwal untuk simbol ini pada kalender penyedia saat ini."
                  : "No scheduled report for this symbol on the current provider calendar."}
              </p>
            )}
            {earnings.data?.source && (
              <p className="mt-3 border-t border-border pt-2.5 text-[10px] text-muted-foreground">
                {earnings.data.source}
              </p>
            )}
          </Panel>

          <Panel className="min-w-0 lg:col-span-8">
            <PanelHeader
              eyebrow={isIndonesian ? "Bukti kuartalan" : "Quarterly evidence"}
              title={
                <span className="inline-flex items-center gap-1.5">
                  <TrendingUp className="size-4 text-chart-4" aria-hidden="true" />
                  {isIndonesian ? "EPS aktual versus estimasi" : "Actual EPS versus estimate"}
                </span>
              }
            />
            <div className="p-3">
              {earnings.isLoading ? (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="h-24 animate-pulse rounded-lg bg-muted" />
                  ))}
                </div>
              ) : earnings.data?.recent.length ? (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {earnings.data.recent.map(item => {
                    const surprise = toNumber(item.surprisePercentage);
                    const direction = directionOf(surprise);
                    return (
                      <div key={`${item.fiscalDateEnding}-${item.reportedDate}`} className="panel-sunken p-2.5">
                        <p className="font-mono text-[10px] text-muted-foreground">{item.fiscalDateEnding ?? EMPTY}</p>
                        <p className="mt-1.5 font-mono text-sm font-semibold tabular">
                          {formatNumber(toNumber(item.reportedEPS), locale)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {isIndonesian ? "Estimasi" : "Estimate"} {formatNumber(toNumber(item.estimatedEPS), locale)}
                        </p>
                        <p className={cn("mt-1 font-mono text-[11px] font-semibold tabular", directionTextClass[direction])}>
                          {surprise === null
                            ? EMPTY
                            : `${surprise >= 0 ? "+" : ""}${formatNumber(surprise, locale)}%`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <StateBlock
                  variant="empty"
                  title={isIndonesian ? "Belum ada riwayat earnings" : "No earnings history"}
                  description={
                    isIndonesian
                      ? "Penyedia tidak mengembalikan riwayat kuartalan untuk simbol ini."
                      : "The provider returned no quarterly history for this symbol."
                  }
                />
              )}
            </div>
          </Panel>
        </section>
      )}
    </div>
  );
}
