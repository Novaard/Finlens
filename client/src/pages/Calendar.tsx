import { PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Landmark, TrendingUp } from "lucide-react";

/**
 * Category tints, deliberately neutral.
 *
 * These previously reused the bull/bear scale, so an upcoming CPI release was
 * printed in red and an upcoming GDP release in green -- implying a direction
 * for a number nobody has seen yet, two lines above the note saying the
 * calendar predicts nothing. The label already carries the meaning in words.
 */
const CATEGORY_CLASS: Record<string, string> = {
  inflation: "bg-muted text-muted-foreground",
  labor: "bg-muted text-muted-foreground",
  growth: "bg-muted text-muted-foreground",
  rates: "bg-muted text-muted-foreground",
  macro: "bg-muted text-muted-foreground",
};

const CATEGORY_LABEL: Record<string, { id: string; en: string }> = {
  inflation: { id: "Inflasi", en: "Inflation" },
  labor: { id: "Tenaga kerja", en: "Labour" },
  growth: { id: "Pertumbuhan", en: "Growth" },
  rates: { id: "Suku bunga", en: "Rates" },
  macro: { id: "Makro", en: "Macro" },
};

export default function Calendar() {
  const { locale, isIndonesian } = useLanguage();
  const language = isIndonesian ? "id" : "en";

  const economic = trpc.intelligence.economicCalendar.useQuery(undefined, {
    refetchInterval: 6 * 60 * 60_000,
    retry: false,
  });
  const earnings = trpc.intelligence.earningsCalendar.useQuery(undefined, {
    refetchInterval: 12 * 60 * 60_000,
    retry: false,
  });

  const refreshedAt = [economic.data?.updatedAt, earnings.data?.updatedAt].filter(Boolean).sort().at(-1);

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Konteks ke depan, bukan prediksi" : "Forward-looking context, not a forecast"}
        title={isIndonesian ? "Kalender peristiwa" : "Event calendar"}
        description={
          isIndonesian
            ? "Rilis data ekonomi dan jadwal earnings yang akan datang, beserta jalur dampak yang mungkin relevan untuk saham, obligasi, valas, dan komoditas."
            : "Upcoming economic releases and earnings dates, with the transmission paths that may matter for equities, bonds, FX, and commodities."
        }
        updatedAt={refreshedAt}
        loading={economic.isFetching || earnings.isFetching}
        error={economic.isError && earnings.isError}
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Anggap kalender ini daftar pantauan. Dampak yang ditulis adalah mekanisme ekonomi yang mungkin relevan, bukan prediksi arah harga."
          : "Treat this as a watchlist. The stated impacts are economic mechanisms that may be relevant, not price-direction forecasts."}
      </PlainNote>

      <section className="grid gap-3 lg:grid-cols-2">
        {/* ------------------------------------------------ economic releases */}
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={economic.data?.source ?? "FRED release calendar"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Landmark className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Rilis ekonomi mendatang" : "Upcoming economic releases"}
              </span>
            }
          />
          <div className="space-y-2 p-3">
            {economic.isLoading ? (
              Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-lg bg-muted" />
              ))
            ) : economic.isError ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Kalender ekonomi belum tersedia" : "Economic calendar unavailable"}
                description={
                  isIndonesian
                    ? "Kalender rilis memerlukan kunci FRED. Bagian earnings di sebelah tidak terpengaruh."
                    : "The release calendar needs a FRED key. The earnings panel beside it is unaffected."
                }
              />
            ) : !economic.data?.events.length ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Tidak ada rilis terjadwal" : "No scheduled releases"}
                description={
                  isIndonesian
                    ? "Tidak ada rilis ekonomi dalam horizon yang disediakan penyedia pada pembaruan ini."
                    : "No economic release falls inside the provider's horizon on this refresh."
                }
              />
            ) : (
              economic.data.events.map(event => (
                <article key={`${event.id}-${event.date}`} className="panel-sunken p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                        CATEGORY_CLASS[event.category] ?? CATEGORY_CLASS.macro,
                      )}
                    >
                      {CATEGORY_LABEL[event.category]?.[language] ?? event.category}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      {formatDate(event.date, locale)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold leading-snug">{event.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{event.impact}</p>
                </article>
              ))
            )}
          </div>
        </Panel>

        {/* -------------------------------------------------------- earnings */}
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={earnings.data?.source ?? "Alpha Vantage earnings calendar"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <TrendingUp className="size-4 text-chart-4" aria-hidden="true" />
                {isIndonesian ? "Earnings mendatang" : "Upcoming earnings"}
              </span>
            }
          />
          <div className="p-3">
            {earnings.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 6 }, (_, index) => (
                  <div key={index} className="h-12 animate-pulse rounded-lg bg-muted" />
                ))}
              </div>
            ) : earnings.isError ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Kalender earnings belum tersedia" : "Earnings calendar unavailable"}
                description={
                  isIndonesian
                    ? "Jadwal earnings memerlukan kunci Alpha Vantage."
                    : "The earnings schedule needs an Alpha Vantage key."
                }
              />
            ) : !earnings.data?.events.length ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Tidak ada jadwal earnings" : "No scheduled earnings"}
              />
            ) : (
              <ul className="divide-y divide-border">
                {earnings.data.events.slice(0, 18).map(event => (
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
                        {isIndonesian ? "Estimasi" : "Estimate"} {event.estimate ?? EMPTY}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </section>

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        {isIndonesian
          ? "Tanggal berasal langsung dari kalender penyedia dan dapat berubah. FinLens tidak memperkirakan tanggal yang belum diumumkan."
          : "Dates come directly from the provider calendars and can change. FinLens does not estimate dates that have not been announced."}
      </p>
    </div>
  );
}
