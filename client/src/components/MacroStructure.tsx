import { Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { useLanguage } from "@/contexts/LanguageContext";
import { directionOf, directionTextClass, EMPTY, formatNumber } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Grid2x2, Shuffle } from "lucide-react";

const nf = (value: number | null | undefined, locale: string, digits = 2) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? EMPTY
    : formatNumber(value, locale, { maximumFractionDigits: digits });

/** Correlation runs -1 to +1, so the colour scale has to be symmetric. */
const correlationTone = (value: number | null) => {
  if (value === null) return "bg-muted text-muted-foreground";
  if (value >= 0.7) return "bg-bull/25 text-bull";
  if (value >= 0.3) return "bg-bull/12 text-bull/90";
  if (value <= -0.7) return "bg-bear/25 text-bear";
  if (value <= -0.3) return "bg-bear/12 text-bear/90";
  return "bg-muted text-muted-foreground";
};

/**
 * Cross-asset correlation and sector rotation.
 *
 * Correlation is computed on daily *returns*, not on price levels: two assets
 * that both drift upward have correlated prices without their moves being
 * related at all, which is the classic way to read a relationship that is not
 * there.
 */
export function MacroStructure() {
  const { isIndonesian, locale } = useLanguage();
  const language = isIndonesian ? "id" : "en";

  const correlation = trpc.analysis.correlation.useQuery({}, { retry: false, refetchInterval: 30 * 60_000 });
  const rotation = trpc.analysis.sectorRotation.useQuery(undefined, { retry: false, refetchInterval: 30 * 60_000 });

  return (
    <section className="grid gap-3 xl:grid-cols-2">
      <Panel className="min-w-0 overflow-hidden">
        <PanelHeader
          eyebrow={isIndonesian ? "Dihitung dari imbal hasil harian" : "Computed on daily returns"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <Grid2x2 className="size-4 text-primary" aria-hidden="true" />
              {isIndonesian ? "Korelasi lintas-aset" : "Cross-asset correlation"}
            </span>
          }
          action={
            correlation.data ? (
              <span className="text-[11px] text-muted-foreground">
                {correlation.data.observations} {isIndonesian ? "observasi" : "observations"}
              </span>
            ) : undefined
          }
        />
        {correlation.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Matriks korelasi tidak tersedia" : "Correlation matrix unavailable"}
            description={
              isIndonesian
                ? "Riwayat harga yang tumpang tindih tidak cukup untuk menghitung korelasi pada pembaruan ini."
                : "There was not enough overlapping price history to compute correlations on this refresh."
            }
          />
        ) : correlation.isLoading ? (
          <div className="p-3">
            <div className="h-56 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[10px]">
                <thead>
                  <tr>
                    <th scope="col" className="p-1.5" />
                    {correlation.data?.symbols.map(symbol => (
                      <th key={symbol} scope="col" className="p-1.5 text-center font-mono text-muted-foreground">
                        {symbol.replace(/[=^]/g, "").slice(0, 5)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {correlation.data?.matrix.map((row, rowIndex) => (
                    <tr key={correlation.data!.symbols[rowIndex]}>
                      <th scope="row" className="p-1.5 text-left font-mono font-normal text-muted-foreground">
                        {correlation.data!.symbols[rowIndex].replace(/[=^]/g, "").slice(0, 5)}
                      </th>
                      {row.map((value, columnIndex) => (
                        <td key={columnIndex} className="p-0.5">
                          <div
                            className={cn(
                              "rounded px-1 py-1 text-center font-mono tabular",
                              rowIndex === columnIndex ? "bg-primary/15 text-primary" : correlationTone(value),
                            )}
                            title={`${correlation.data!.labels[rowIndex]} vs ${correlation.data!.labels[columnIndex]}`}
                          >
                            {value === null ? EMPTY : value.toFixed(2)}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* `min-w-0` on each track: a grid column's default `min-width:auto`
                refuses to shrink below its content, so at 375px these pair rows
                overflowed the panel and the correlation value was clipped away
                by the panel's `overflow-hidden`. */}
            <div className="grid gap-2 border-t border-border p-3 sm:grid-cols-2">
              <div className="min-w-0">
                <h3 className="eyebrow mb-1 text-bull">{isIndonesian ? "Bergerak paling searah" : "Most aligned"}</h3>
                <ul className="space-y-0.5 text-[11px]">
                  {correlation.data?.strongestPositive.slice(0, 3).map(pair => (
                    <li key={`${pair.a}-${pair.b}`} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate font-mono">{pair.a} / {pair.b}</span>
                      <span className="shrink-0 font-mono tabular text-bull">{pair.value.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="min-w-0">
                <h3 className="eyebrow mb-1 text-bear">{isIndonesian ? "Paling berlawanan" : "Most opposed"}</h3>
                <ul className="space-y-0.5 text-[11px]">
                  {correlation.data?.strongestNegative.slice(0, 3).map(pair => (
                    <li key={`${pair.a}-${pair.b}`} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate font-mono">{pair.a} / {pair.b}</span>
                      <span className="shrink-0 font-mono tabular text-bear">{pair.value.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
              {correlation.data?.method[language]}{" "}
              {isIndonesian
                ? "Korelasi mengukur seberapa sering dua aset bergerak bersamaan, bukan bahwa yang satu menyebabkan yang lain. Hubungan ini juga berubah, dan sering berubah justru saat pasar tertekan."
                : "Correlation measures how often two assets move together, not that one causes the other. These relationships also change, and they often change exactly when markets are stressed."}
            </p>
          </>
        )}
      </Panel>

      <Panel className="min-w-0">
        <PanelHeader
          eyebrow={isIndonesian ? "Kekuatan relatif terhadap acuan" : "Relative strength against the benchmark"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <Shuffle className="size-4 text-info" aria-hidden="true" />
              {isIndonesian ? "Rotasi sektor" : "Sector rotation"}
            </span>
          }
          action={
            rotation.data ? (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                {rotation.data.tone.replace("-", " ")}
              </span>
            ) : undefined
          }
        />
        {rotation.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Rotasi sektor tidak tersedia" : "Sector rotation unavailable"}
            description={
              isIndonesian
                ? "Penyedia harga tidak mengembalikan cukup data sektor pada pembaruan ini."
                : "The price provider returned insufficient sector data on this refresh."
            }
          />
        ) : rotation.isLoading ? (
          <div className="p-3">
            <div className="h-56 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 p-3">
              <Stat
                label={isIndonesian ? "Acuan 1 bulan" : "Benchmark 1m"}
                value={rotation.data?.benchmark.momentum1m === null || rotation.data?.benchmark.momentum1m === undefined ? EMPTY : `${nf(rotation.data.benchmark.momentum1m, locale)}%`}
                direction={directionOf(rotation.data?.benchmark.momentum1m ?? null)}
                sub={rotation.data?.benchmark.name}
              />
              <Stat
                label={isIndonesian ? "Acuan 3 bulan" : "Benchmark 3m"}
                value={rotation.data?.benchmark.momentum3m === null || rotation.data?.benchmark.momentum3m === undefined ? EMPTY : `${nf(rotation.data.benchmark.momentum3m, locale)}%`}
                direction={directionOf(rotation.data?.benchmark.momentum3m ?? null)}
              />
            </div>
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="border-b border-border bg-surface-sunken text-[10px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="p-2.5">{isIndonesian ? "Sektor" : "Sector"}</th>
                    <th scope="col" className="p-2.5 text-right">1M</th>
                    <th scope="col" className="p-2.5 text-right">3M</th>
                    <th scope="col" className="p-2.5 text-right">{isIndonesian ? "vs acuan" : "vs benchmark"}</th>
                  </tr>
                </thead>
                <tbody>
                  {rotation.data?.sectors.map(sector => (
                    <tr key={sector.symbol} className="border-b border-border/60 last:border-0">
                      <td className="p-2.5">
                        <span className="block truncate">{sector.name}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">{sector.symbol}</span>
                      </td>
                      <td className={cn("p-2.5 text-right font-mono tabular", directionTextClass[directionOf(sector.momentum1m)])}>
                        {sector.momentum1m === null ? EMPTY : `${nf(sector.momentum1m, locale, 1)}%`}
                      </td>
                      <td className={cn("p-2.5 text-right font-mono tabular", directionTextClass[directionOf(sector.momentum3m)])}>
                        {sector.momentum3m === null ? EMPTY : `${nf(sector.momentum3m, locale, 1)}%`}
                      </td>
                      <td className={cn("p-2.5 text-right font-mono tabular", directionTextClass[directionOf(sector.relativeStrength1m)])}>
                        {sector.relativeStrength1m === null ? EMPTY : `${nf(sector.relativeStrength1m, locale, 1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
              {rotation.data?.caveat[language]}
            </p>
          </>
        )}
      </Panel>
    </section>
  );
}
