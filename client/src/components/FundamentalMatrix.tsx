import { Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMoney } from "@/hooks/useMoney";
import { EMPTY, formatCompact, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Calculator, FileCheck2, Grid3x3, Minus } from "lucide-react";
import { useState } from "react";

type Metric = {
  key: string;
  label: { id: string; en: string };
  value: number | null;
  unit: "currency" | "ratio" | "percent" | "count" | "years";
  origin: "reported" | "derived" | "unavailable";
  basis: { id: string; en: string };
  inputs: string[];
};

type MetricGroup = { id: string; label: { id: string; en: string }; metrics: Metric[] };

export type MatrixData = {
  groups: MetricGroup[];
  currency: string | null;
  coverage: { total: number; reported: number; derived: number; unavailable: number };
  missingInputs: string[];
};

/**
 * Provenance is carried by the `*` marker and the dimmed unavailable state, not
 * by colour.
 *
 * Colouring "reported" green collided with the bull/bear scale used everywhere
 * else in FinLens: a reported net loss of -4.2 B rendered in the same green as
 * a price that had gone up, on the same screen.
 */
const ORIGIN_STYLE: Record<Metric["origin"], string> = {
  reported: "text-foreground",
  derived: "text-foreground",
  unavailable: "text-muted-foreground",
};

/**
 * The full fundamental metric matrix.
 *
 * Every figure is marked with where it came from: filed by the issuer, computed
 * by FinLens from filed lines, or genuinely unavailable. That distinction is
 * the point of the panel — a reader comparing two companies needs to know when
 * a ratio is the provider's and when it is arithmetic over the statements.
 */
export function FundamentalMatrix({ matrix }: { matrix: MatrixData | null | undefined }) {
  const { isIndonesian, locale } = useLanguage();
  const { compactMoney, money } = useMoney();
  const [showGaps, setShowGaps] = useState(false);
  const language = isIndonesian ? "id" : "en";

  if (!matrix) {
    return (
      <Panel>
        <StateBlock
          variant="empty"
          title={isIndonesian ? "Matriks fundamental belum tersedia" : "No fundamental matrix yet"}
          description={
            isIndonesian
              ? "Instrumen ini tidak memiliki laporan keuangan — indeks, pasangan mata uang, dan futures memang tidak punya."
              : "This instrument has no financial statements — indices, currency pairs, and futures do not have any by nature."
          }
        />
      </Panel>
    );
  }

  const { coverage } = matrix;

  const render = (metric: Metric) => {
    if (metric.value === null) return EMPTY;
    switch (metric.unit) {
      case "currency":
        // Statement figures are large, so the compact form is the readable one.
        return Math.abs(metric.value) >= 10_000
          ? compactMoney(metric.value, matrix.currency)
          : money(metric.value, matrix.currency);
      case "percent":
        return `${formatNumber(metric.value, locale, { maximumFractionDigits: 2 })}%`;
      case "count":
        return formatCompact(metric.value, locale);
      case "years":
        return `${formatNumber(metric.value, locale, { maximumFractionDigits: 1 })}y`;
      default:
        return formatNumber(metric.value, locale, { maximumFractionDigits: 2 });
    }
  };

  return (
    <Panel className="min-w-0">
      <PanelHeader
        eyebrow={isIndonesian ? "Semua metrik yang bisa dinyatakan" : "Every metric FinLens can state"}
        title={
          <span className="inline-flex items-center gap-1.5">
            <Grid3x3 className="size-4 text-primary" aria-hidden="true" />
            {isIndonesian ? "Matriks fundamental" : "Fundamental matrix"}
          </span>
        }
        action={
          <button
            type="button"
            onClick={() => setShowGaps(value => !value)}
            aria-pressed={showGaps}
            className="rounded-md border border-border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-accent"
          >
            {showGaps
              ? isIndonesian ? "Sembunyikan yang kosong" : "Hide unavailable"
              : isIndonesian ? "Tampilkan yang kosong" : "Show unavailable"}
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-bull">
          <FileCheck2 className="size-3.5" aria-hidden="true" />
          {coverage.reported} {isIndonesian ? "dilaporkan" : "reported"}
        </span>
        <span className="inline-flex items-center gap-1.5 text-info">
          <Calculator className="size-3.5" aria-hidden="true" />
          {coverage.derived} {isIndonesian ? "dihitung FinLens" : "computed by FinLens"}
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <Minus className="size-3.5" aria-hidden="true" />
          {coverage.unavailable} {isIndonesian ? "tidak tersedia" : "unavailable"}
        </span>
        {matrix.currency && (
          <span className="ml-auto font-mono text-muted-foreground">
            {isIndonesian ? "Mata uang laporan" : "Reporting currency"}: {matrix.currency}
          </span>
        )}
      </div>

      <div className="divide-y divide-border">
        {matrix.groups.map(group => {
          const visible = group.metrics.filter(metric => showGaps || metric.value !== null);
          if (!visible.length) return null;
          return (
            <section key={group.id} className="p-3">
              <h3 className="eyebrow mb-2">{group.label[language]}</h3>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map(metric => (
                  <Tooltip key={metric.key}>
                    <TooltipTrigger asChild>
                      {/* A button, not a div: the formula and the inputs behind
                          every derived figure were reachable only with a mouse,
                          which put the whole provenance layer -- the point of
                          this panel -- out of reach of keyboard and screen
                          reader users. */}
                      <button
                        type="button"
                        aria-label={`${metric.label[language]}: ${metric.basis[language]}`}
                        className={cn(
                          "panel-sunken flex w-full items-baseline justify-between gap-2 px-2.5 py-2 text-left",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          metric.origin === "unavailable" && "opacity-60",
                        )}
                      >
                        <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                          {metric.label[language]}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 font-mono text-xs font-semibold tabular",
                            ORIGIN_STYLE[metric.origin],
                          )}
                        >
                          {render(metric)}
                          {metric.origin === "derived" && (
                            <span className="ml-0.5 text-info" aria-hidden="true">
                              *
                            </span>
                          )}
                        </span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-72">
                      <p className="text-[11px] leading-relaxed">{metric.basis[language]}</p>
                      {metric.origin === "derived" && metric.inputs.length > 0 && (
                        <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                          {metric.inputs.join(" · ")}
                        </p>
                      )}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
        {isIndonesian
          ? "Tanda * berarti FinLens menghitungnya sendiri dari baris laporan yang dilaporkan; arahkan kursor untuk melihat rumus dan inputnya. Metrik tanpa nilai berarti input yang diperlukan tidak dipublikasikan — bukan nol, dan tidak pernah diisi angka perkiraan."
          : "A * means FinLens computed the figure from reported statement lines; hover to see the formula and its inputs. A metric with no value means a required input is not published — not zero, and never filled in with an estimate."}
      </p>
    </Panel>
  );
}
