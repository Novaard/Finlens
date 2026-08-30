import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  directionOf,
  directionSymbol,
  directionTextClass,
  EMPTY,
  formatCompact,
  formatDate,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import type { GlossaryKey } from "@/lib/glossary";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { AlertTriangle, BookOpenCheck, CalendarDays, ChevronRight, Globe2, Landmark, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "wouter";

const REGIME_CLASS: Record<string, string> = {
  calm: "border-bull/25 bg-bull-muted",
  watch: "border-warn/25 bg-warn-muted",
  stress: "border-bear/25 bg-bear-muted",
};

/** Maps FRED series ids onto glossary entries so each macro tile is explainable. */
const MACRO_TERM: Record<string, GlossaryKey> = {
  CPIAUCSL: "cpi",
  UNRATE: "unemployment",
  FEDFUNDS: "fedFunds",
  DGS10: "treasury10y",
  T10Y2Y: "yieldCurve",
};


/**
 * Cross-country macro from the World Bank.
 *
 * FRED covers the United States only, which left FinLens with no macro view of
 * Indonesia — its home market. These series are annual and lag by design, so
 * the panel labels the observation year on every value rather than implying
 * they are current readings.
 */
function GlobalMacroPanel() {
  const { locale, isIndonesian } = useLanguage();
  const { compactMoney } = useMoney();
  const language = isIndonesian ? "id" : "en";
  const query = trpc.intelligence.globalMacro.useQuery(undefined, {
    staleTime: 12 * 60 * 60_000,
    retry: false,
  });

  const data = query.data;

  const formatValue = (indicatorId: string, value: number) => {
    const indicator = data?.indicators.find(item => item.id === indicatorId);
    // World Bank figures marked `usd` are amounts of money -- GDP per capita and
    // the like -- so they follow the reader's display currency. Everything else
    // in this panel is a percentage and must not be converted.
    if (indicator?.unit === "usd") return compactMoney(value, "USD");
    return `${formatNumber(value, locale, { maximumFractionDigits: 1 })}%`;
  };

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        eyebrow={data?.source ?? "World Bank Open Data"}
        title={
          <span className="inline-flex items-center gap-1.5">
            <Globe2 className="size-4 text-info" aria-hidden="true" />
            {isIndonesian ? "Makro lintas negara" : "Cross-country macro"}
          </span>
        }
        action={
          <span className="text-[11px] text-muted-foreground">
            {isIndonesian ? "Data tahunan, publikasi tertunda" : "Annual series, published with a lag"}
          </span>
        }
      />
      {query.isError ? (
        <StateBlock
          variant="empty"
          title={isIndonesian ? "Data makro global tidak tersedia" : "Global macro unavailable"}
          description={
            isIndonesian
              ? "World Bank tidak merespons pada pembaruan ini."
              : "The World Bank API did not respond on this refresh."
          }
        />
      ) : query.isLoading ? (
        <div className="p-3">
          <div className="h-40 animate-pulse rounded-lg bg-muted" />
        </div>
      ) : !data?.countries.length ? (
        <StateBlock variant="empty" title={isIndonesian ? "Belum ada observasi" : "No observations"} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead className="border-b border-border bg-surface-sunken">
              <tr>
                <th scope="col" className="p-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {isIndonesian ? "Negara" : "Country"}
                </th>
                {data.indicators.map(indicator => (
                  <th
                    key={indicator.id}
                    scope="col"
                    className="p-2.5 text-right text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-1" title={indicator.description[language]}>
                      {indicator.label[language]}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.countries.map(country => (
                <tr key={country.code} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="p-2.5 text-left text-xs font-semibold">
                    {country.name}
                  </th>
                  {data.indicators.map(indicator => {
                    const observation = country.observations.find(item => item.indicatorId === indicator.id);
                    return (
                      <td key={indicator.id} className="p-2.5 text-right font-mono tabular">
                        {observation ? (
                          <>
                            <span>{formatValue(indicator.id, observation.value)}</span>
                            <span className="ml-1 text-[9px] text-muted-foreground">{observation.year}</span>
                          </>
                        ) : (
                          EMPTY
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {data.unavailable.length > 0 && (
            <p className="border-t border-border px-3 py-2 text-[10px] text-muted-foreground">
              {isIndonesian ? "Tidak tersedia pada pembaruan ini" : "Unavailable on this refresh"}:{" "}
              {data.unavailable.join(", ")}
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

export default function Report() {
  const report = trpc.reports.summary.useQuery(undefined, { refetchInterval: 5 * 60_000, retry: false });
  const { locale, isIndonesian } = useLanguage();
  const language = isIndonesian ? "id" : "en";
  const data = report.data;

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Brief harian siap baca" : "Decision-ready daily brief"}
        title={isIndonesian ? "Laporan harian" : "Daily brief"}
        description={
          isIndonesian
            ? "Ikhtisar terhubung tentang keluasan pasar, kondisi makro, earnings mendatang, dan asal setiap angka."
            : "A connected overview of market breadth, macro conditions, upcoming earnings, and where every number came from."
        }
        updatedAt={data?.generatedAt}
        loading={report.isFetching}
        error={report.isError}
      />

      {report.isError && (
        <Panel>
          <StateBlock
            variant="error"
            title={isIndonesian ? "Laporan gagal disusun" : "The brief could not be assembled"}
            description={
              isIndonesian
                ? "Beberapa sumber hulu tidak merespons. Laporan menggabungkan harga, makro, dan kalender, sehingga membutuhkan lebih dari satu penyedia."
                : "Several upstream sources did not respond. The brief combines prices, macro, and calendars, so it needs more than one provider."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => report.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        </Panel>
      )}

      <section className="grid gap-3 xl:grid-cols-12">
        {/* ------------------------------------------------- executive read */}
        <Panel className="min-w-0 xl:col-span-8">
          <PanelHeader
            eyebrow={isIndonesian ? "Pembacaan eksekutif" : "Executive read"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-4 text-warn" aria-hidden="true" />
                {data?.marketTone[language] ?? (isIndonesian ? "Menyusun konteks pasar…" : "Building market context…")}
              </span>
            }
          />
          <div className="space-y-2 p-3">
            {data?.highlights.length
              ? data.highlights.map((highlight, index) => (
                  <div key={highlight.en} className="panel-sunken flex gap-2.5 p-3">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded bg-primary/12 font-mono text-[10px] font-semibold text-primary">
                      {index + 1}
                    </span>
                    <p className="text-xs leading-relaxed">{highlight[language]}</p>
                  </div>
                ))
              : Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="h-14 animate-pulse rounded-lg bg-muted" />
                ))}
          </div>
        </Panel>

        {/* ---------------------------------------------------- macro regime */}
        <Panel
          className={cn("min-w-0 p-4 xl:col-span-4", data ? REGIME_CLASS[data.macro.regime.tone] : undefined)}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <p className="eyebrow inline-flex items-center gap-1">
              {isIndonesian ? "Rezim makro" : "Macro regime"}
              <InfoTip term="riskRegime" />
            </p>
          </div>
          <h2 className="mt-2 text-lg font-bold">
            {data?.macro.regime.label[isIndonesian ? "id" : "en"] ??
              (report.isError
                ? isIndonesian ? "Rezim makro tidak tersedia" : "Macro regime unavailable"
                : isIndonesian ? "Memuat…" : "Loading…")}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {data?.macro.regime.explanation[isIndonesian ? "id" : "en"] ??
              (isIndonesian
                ? "Laporan akan menjelaskan aturan klasifikasi sensitivitas makro saat data tersedia."
                : "The brief will state the rule used to classify macro sensitivity once data is available.")}
          </p>
          <p className="mt-3 border-t border-border pt-2.5 text-[11px] leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "Logika ambang: stress bila CPI YoY ≥ 3% bersama suku bunga kebijakan ≥ 4%, atau pengangguran ≥ 5%; watch bila salah satu ambang pemantauan tercapai."
              : "Threshold logic: stress if CPI YoY ≥ 3% alongside a policy rate ≥ 4%, or unemployment ≥ 5%; watch if any single monitoring threshold is reached."}
          </p>
        </Panel>
      </section>

      <section className="grid gap-3 lg:grid-cols-12">
        {/* --------------------------------------------------- macro metrics */}
        <Panel className="min-w-0 lg:col-span-7">
          <PanelHeader
            eyebrow={isIndonesian ? "Dashboard makro" : "Macro dashboard"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Landmark className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Apa yang disampaikan data makro" : "What the macro data is saying"}
              </span>
            }
          />
          <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {data?.macro.metrics.length ? (
              data.macro.metrics.map(metric => {
                const term = MACRO_TERM[metric.id];
                return (
                  <div key={metric.id} className="panel-sunken p-2.5">
                    <p className="eyebrow flex items-center gap-1">
                      {metric.label}
                      {term && <InfoTip term={term} />}
                    </p>
                    <p className="mt-1.5 font-mono text-base font-semibold tabular">
                      {formatNumber(metric.current, locale)}
                      <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                        {metric.unit === "% pts" ? "pp" : metric.unit === "index" ? "" : metric.unit}
                      </span>
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-[11px] tabular",
                        metric.change1y === null
                          ? "text-muted-foreground"
                          : metric.change1y > 0
                            ? "text-warn"
                            : "text-bull",
                      )}
                    >
                      {metric.change1y === null
                        ? isIndonesian ? "Perbandingan tahunan belum ada" : "Annual comparison pending"
                        : metric.id === "CPIAUCSL"
                          ? `${metric.change1y.toFixed(2)}% YoY`
                          : `${metric.change1y >= 0 ? "+" : ""}${metric.change1y.toFixed(2)} ${isIndonesian ? "vs 1 thn" : "vs 1Y"}`}
                    </p>
                    <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">{metric.description}</p>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground/80">
                      FRED {metric.id} · {formatDate(metric.date, locale)}
                    </p>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full">
                <StateBlock
                  variant="empty"
                  title={isIndonesian ? "Indikator makro belum tersedia" : "Macro indicators unavailable"}
                  description={
                    isIndonesian
                      ? "Snapshot makro memerlukan kunci FRED."
                      : "The macro snapshot needs a FRED key."
                  }
                />
              </div>
            )}
          </div>
        </Panel>

        {/* ------------------------------------------------- cross-asset pulse */}
        <Panel className="min-w-0 lg:col-span-5">
          <PanelHeader
            eyebrow={isIndonesian ? "Denyut lintas-aset" : "Cross-asset pulse"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="size-4 text-warn" aria-hidden="true" />
                {isIndonesian ? "Perubahan pasar dalam konteks" : "Market changes in context"}
              </span>
            }
          />
          <div className="p-2">
            {data?.assetMoves.map(asset => {
              const direction = directionOf(asset.change);
              return (
                <Link
                  key={asset.symbol}
                  href={`/markets?symbol=${encodeURIComponent(asset.symbol)}`}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-accent"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{asset.label}</p>
                    <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                      {asset.explanation[language]}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground/70">{asset.symbol}</p>
                  </div>
                  <span
                    className={cn("shrink-0 font-mono text-xs font-semibold tabular", directionTextClass[direction])}
                  >
                    <span aria-hidden="true">{directionSymbol[direction]} </span>
                    {asset.change === null ? EMPTY : formatPercent(asset.change, locale)}
                    <ChevronRight className="ml-0.5 inline size-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </Panel>
      </section>

      <section className="grid gap-3 lg:grid-cols-12">
        {/* ------------------------------------------------------ event watch */}
        <Panel className="min-w-0 lg:col-span-7">
          <PanelHeader
            eyebrow={isIndonesian ? "Pantauan peristiwa" : "Event watch"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-chart-4" aria-hidden="true" />
                {isIndonesian ? "Kalender earnings mendatang" : "Upcoming earnings calendar"}
              </span>
            }
            action={
              <Link href="/calendar" className="text-xs font-semibold text-primary hover:underline">
                {isIndonesian ? "Kalender penuh" : "Full calendar"}
              </Link>
            }
          />
          <div className="p-3">
            {data?.calendar.events.length ? (
              <ul className="divide-y divide-border">
                {data.calendar.events.slice(0, 7).map(event => (
                  <li key={`${event.symbol}-${event.reportDate}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold">{event.symbol}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{event.name}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[11px] font-semibold text-primary">
                        {formatDate(event.reportDate, locale)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {isIndonesian ? "Est." : "Est."} {event.estimate ?? EMPTY}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Kalender earnings belum tersedia" : "Earnings calendar unavailable"}
                description={
                  isIndonesian
                    ? "Bagian laporan lainnya tetap bersumber dan dapat digunakan."
                    : "The rest of the brief remains sourced and usable."
                }
              />
            )}
          </div>
        </Panel>

        {/* ------------------------------------------------------ methodology */}
        <Panel className="min-w-0 lg:col-span-5">
          <PanelHeader
            eyebrow={isIndonesian ? "Metodologi & sumber" : "Methodology & sources"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <BookOpenCheck className="size-4 text-primary" aria-hidden="true" />
                {isIndonesian ? "Cara membaca brief ini" : "How to use this brief"}
              </span>
            }
          />
          <div className="p-3">
            <ol className="space-y-2">
              {data?.methodology.map((item, index) => (
                <li key={item.en} className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-mono text-primary">{String(index + 1).padStart(2, "0")}</span>
                  {item[language]}
                </li>
              ))}
            </ol>
            {data?.disclaimer && (
              <p className="mt-3 rounded-lg border border-warn/20 bg-warn-muted p-2.5 text-[11px] leading-relaxed">
                {data.disclaimer[language]}
              </p>
            )}
            <Button asChild variant="outline" size="sm" className="mt-3 w-full">
              <Link href="/intelligence">
                {isIndonesian ? "Periksa berita yang terhubung sumber" : "Inspect source-linked news"}
                <ChevronRight className="ml-1 size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </Panel>
      </section>

      <GlobalMacroPanel />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Brief ini tidak memberi tahu apa yang harus dibeli. Tugasnya menjelaskan kondisi pasar hari ini dan dari mana setiap angka berasal."
          : "This brief does not tell you what to buy. Its job is to explain today's market conditions and where each number came from."}
      </PlainNote>
    </div>
  );
}
