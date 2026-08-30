import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  directionOf,
  directionSymbol,
  directionTextClass,
  EMPTY,
  formatCurrency,
  formatPercent,
} from "@/lib/format";
import { MacroStructure } from "@/components/MacroStructure";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowUpRight, MapPinned, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { useLocation } from "wouter";

const REGION_LABEL: Record<string, { id: string; en: string }> = {
  americas: { id: "Amerika", en: "Americas" },
  europe: { id: "Eropa", en: "Europe" },
  asia: { id: "Asia-Pasifik", en: "Asia-Pacific" },
  "cross-asset": { id: "Referensi lintas-aset", en: "Cross-asset references" },
};

export default function GlobalMarkets() {
  const { locale, isIndonesian } = useLanguage();
  const { instrumentValue } = useMoney();
  const [, setLocation] = useLocation();
  const snapshot = trpc.market.global.useQuery(undefined, { refetchInterval: 3 * 60_000 });
  const language = isIndonesian ? "id" : "en";

  const risk = snapshot.data?.riskContext;
  // `globalAverage` is null when no region priced. Treating that as 0 would
  // paint an amber "defensive" banner over an outage.
  const riskMeasured = typeof risk?.globalAverage === "number";
  const riskPositive = riskMeasured && (risk!.globalAverage as number) > 0;

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Pantauan lintas-wilayah" : "Cross-regional monitoring"}
        title={isIndonesian ? "Pasar global" : "Global markets"}
        description={
          isIndonesian
            ? "Indeks, valas, dan aset referensi dari Amerika, Eropa, Asia-Pasifik, serta komoditas. Label sesi adalah konteks bursa, bukan status perdagangan real-time."
            : "Indices, FX, and reference assets across the Americas, Europe, Asia-Pacific, and commodities. Session labels are exchange context, not real-time trading status."
        }
        updatedAt={snapshot.data?.updatedAt}
        loading={snapshot.isFetching}
        error={snapshot.isError}
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Bandingkan pergerakan antar-wilayah dulu untuk melihat apakah suatu kenaikan atau penurunan bersifat global atau khas satu pasar saja."
          : "Compare regions first, to see whether a move is global or specific to one market."}
      </PlainNote>

      {risk && risk.label !== null && (
        <Panel className={cn("p-4", riskPositive ? "border-bull/25 bg-bull-muted" : "border-warn/25 bg-warn-muted")}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex gap-3">
              <span
                className={cn(
                  "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                  riskPositive ? "bg-bull/15 text-bull" : "bg-warn/15 text-warn",
                )}
              >
                {riskPositive ? (
                  <TrendingUp className="size-4" aria-hidden="true" />
                ) : (
                  <TrendingDown className="size-4" aria-hidden="true" />
                )}
              </span>
              <div>
                <p className="eyebrow inline-flex items-center gap-1">
                  {isIndonesian ? "Konteks risiko lintas-wilayah" : "Cross-regional risk context"}
                  <InfoTip term="riskRegime" />
                </p>
                <h2 className="mt-1 text-base font-semibold">{risk.label[language]}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isIndonesian
                    ? `${risk.positiveRegions} dari ${risk.totalRegions} wilayah mencatat rata-rata perubahan positif pada snapshot ini.`
                    : `${risk.positiveRegions} of ${risk.totalRegions} regions show a positive average change in this snapshot.`}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {risk.regionalMoves.map(region => {
                const measured = typeof region.averageChange === "number";
                return (
                  <Stat
                    key={region.label}
                    label={REGION_LABEL[region.label.toLowerCase()]?.[language] ?? region.label}
                    value={measured ? formatPercent(region.averageChange, locale) : EMPTY}
                    direction={measured ? directionOf(region.averageChange) : undefined}
                    sub={
                      region.pricedCount < region.instrumentCount
                        ? isIndonesian
                          ? `${region.pricedCount}/${region.instrumentCount} indeks terharga`
                          : `${region.pricedCount}/${region.instrumentCount} indices priced`
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldAlert className="size-3.5" aria-hidden="true" />
              {isIndonesian ? "Referensi lintas-aset:" : "Cross-asset references:"}
            </span>
            {risk.crossAsset.map(asset => {
              const direction = directionOf(asset.changePercent);
              return (
                <span
                  key={asset.symbol}
                  className={cn(
                    "rounded border border-border bg-surface px-2 py-1 font-mono text-[11px] tabular",
                    directionTextClass[direction],
                  )}
                >
                  {asset.symbol} {formatPercent(asset.changePercent, locale)}
                </span>
              );
            })}
          </div>
        </Panel>
      )}

      {snapshot.isError ? (
        <Panel>
          <StateBlock
            variant="error"
            title={isIndonesian ? "Watchboard global gagal dimuat" : "The global watchboard could not load"}
            description={
              isIndonesian
                ? "Penyedia harga tidak merespons pada pembaruan ini."
                : "The price provider did not respond on this refresh."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => snapshot.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        </Panel>
      ) : snapshot.isLoading ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-64 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {snapshot.data?.regions.map(region => (
            <Panel key={region.id} className="min-w-0">
              <PanelHeader
                eyebrow={REGION_LABEL[region.id]?.[language] ?? region.id}
                title={region.label}
                action={
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <MapPinned className="size-3.5" aria-hidden="true" />
                    {region.session}
                  </span>
                }
              />
              <ul className="divide-y divide-border px-3">
                {region.instruments.map(instrument => {
                  const change = instrument.quote?.changePercent ?? null;
                  const direction = directionOf(change);
                  return (
                    <li key={instrument.symbol} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold">{instrument.symbol}</p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{instrument.label}</p>
                      </div>
                      {instrument.quote ? (
                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            <p className="font-mono text-xs font-semibold tabular">
                              {instrumentValue(instrument.quote.price, instrument.quote.currency, instrument.quote.instrumentType, instrument.symbol)}
                            </p>
                            <p className={cn("mt-0.5 font-mono text-[11px] tabular", directionTextClass[direction])}>
                              <span aria-hidden="true">{directionSymbol[direction]} </span>
                              {change === null ? EMPTY : formatPercent(change, locale)}
                            </p>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setLocation(`/markets?symbol=${encodeURIComponent(instrument.symbol)}`)}
                            aria-label={
                              isIndonesian ? `Buka grafik ${instrument.symbol}` : `Open the ${instrument.symbol} chart`
                            }
                            className="size-8"
                          >
                            <ArrowUpRight className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      ) : (
                        <p className="shrink-0 text-[11px] text-muted-foreground">{instrument.unavailable}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </div>
      )}

      {/* Cross-asset correlation and sector rotation: the structural context
          behind the regional boards above. */}
      <MacroStructure />

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        {snapshot.data?.source ?? "Yahoo Finance global symbol coverage"} ·{" "}
        {isIndonesian
          ? "Konteks risiko merangkum perubahan pada snapshot ini; bukan sinyal trading maupun prediksi arah harga."
          : "The risk context summarises changes in this snapshot; it is not a trading signal or a price-direction forecast."}
      </p>
    </div>
  );
}
