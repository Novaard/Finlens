import { InfoTip, PlainNote } from "@/components/InfoTip";
import { CandlestickChart } from "@/components/MarketCharts";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatDateTime, formatNumber } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowRightLeft, BarChart3, Grid2X2, Sigma } from "lucide-react";
import { useMemo, useState } from "react";

const CURRENCIES = ["USD", "EUR", "JPY", "GBP", "CHF", "AUD", "CAD", "SGD", "IDR"];

/**
 * Correlation cell shading.
 *
 * The numeric value is always printed inside the cell, so colour is a scanning
 * aid rather than the carrier of meaning.
 */
/** `null` means the pair had too little overlapping history to correlate. */
function correlationClass(value: number | null): string {
  if (value === null) return "bg-muted/40 text-muted-foreground";
  if (value > 0.65) return "bg-bull/30 text-foreground";
  if (value > 0.25) return "bg-bull/15 text-foreground";
  if (value < -0.65) return "bg-bear/30 text-foreground";
  if (value < -0.25) return "bg-bear/15 text-foreground";
  return "bg-muted text-muted-foreground";
}

export default function FxLab() {
  const { locale, isIndonesian } = useLanguage();
  const [base, setBase] = useState("USD");
  const [quote, setQuote] = useState("IDR");
  const [amount, setAmount] = useState("1000");

  const fx = trpc.fx.rates.useQuery({ base }, { refetchInterval: 60 * 60_000 });
  const history = trpc.fx.history.useQuery({ base, quote }, { refetchInterval: 15 * 60_000, retry: false });
  const correlation = trpc.fx.correlation.useQuery(undefined, { refetchInterval: 15 * 60_000, retry: false });

  const rate = fx.data?.rates[quote];
  const converted = rate ? (Number(amount) || 0) * rate : null;

  const matrix = useMemo(() => {
    const rates = fx.data?.rates;
    if (!rates) return [];
    const codes = CURRENCIES.filter(code => typeof rates[code] === "number");
    // Every cell is derived from the shared base, so row/column order is consistent.
    return codes.map(row => ({
      row,
      cells: codes.map(column => ({
        column,
        value: row === column ? 1 : (rates[column] ?? 0) / (rates[row] ?? 1),
      })),
    }));
  }, [fx.data]);

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Monitor mata uang global" : "Global currency monitor"}
        title={isIndonesian ? "Lab FX" : "FX Lab"}
        description={
          isIndonesian
            ? "Kurs referensi, matriks lintas-kurs, candle historis, dan korelasi yang dihitung dari seri imbal hasil harian."
            : "Reference rates, a cross-rate matrix, historical candles, and correlation computed from daily return series."
        }
        updatedAt={fx.data?.updatedAt}
        loading={fx.isFetching}
        error={fx.isError}
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Kurs di sini adalah kurs referensi, bukan kurs yang kamu dapat di bank atau money changer — mereka menambahkan selisih jual-beli sendiri."
          : "These are reference rates, not the rate a bank or exchange will give you — they add their own buy/sell spread."}
      </PlainNote>

      <section className="grid min-w-0 gap-3 xl:grid-cols-12">
        {/* ------------------------------------------------------- converter */}
        <Panel className="min-w-0 xl:col-span-4">
          <PanelHeader
            eyebrow={isIndonesian ? "Konverter pasangan" : "Pair converter"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <ArrowRightLeft className="size-4 text-primary" aria-hidden="true" />
                {isIndonesian ? "Konversi referensi" : "Reference conversion"}
              </span>
            }
          />
          <div className="space-y-3 p-3">
            <div className="space-y-1.5">
              <Label htmlFor="fx-base" className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                {isIndonesian ? "Mata uang dasar" : "Base currency"}
                <InfoTip term="baseCurrency" />
              </Label>
              <Select
                value={base}
                onValueChange={next => {
                  setBase(next);
                  if (next === quote) setQuote(next === "USD" ? "IDR" : "USD");
                }}
              >
                <SelectTrigger id="fx-base" className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map(code => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fx-amount" className="text-[11px] text-muted-foreground">
                {isIndonesian ? "Nominal" : "Amount"}
              </Label>
              <Input
                id="fx-amount"
                value={amount}
                onChange={event => setAmount(event.target.value)}
                inputMode="decimal"
                className="h-9 font-mono text-sm tabular"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fx-quote" className="text-[11px] text-muted-foreground">
                {isIndonesian ? "Mata uang tujuan" : "Quote currency"}
              </Label>
              <Select value={quote} onValueChange={setQuote}>
                <SelectTrigger id="fx-quote" className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.filter(code => code !== base).map(code => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-lg border border-primary/20 bg-primary/[0.06] p-3">
              <p className="eyebrow text-primary">{isIndonesian ? "Nilai konversi" : "Converted value"}</p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular">
                {converted === null ? EMPTY : `${formatNumber(converted, locale)} ${quote}`}
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                1 {base} = {rate ? `${formatNumber(rate, locale)} ${quote}` : EMPTY}
              </p>
            </div>

            {fx.data?.source && (
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                {isIndonesian ? "Sumber" : "Source"}: {fx.data.source}
                {fx.data.nextUpdateAt
                  ? ` · ${isIndonesian ? "pembaruan berikutnya" : "next update"} ${formatDateTime(fx.data.nextUpdateAt, locale)}`
                  : ""}
              </p>
            )}
          </div>
        </Panel>

        {/* ------------------------------------------------ cross-rate matrix */}
        <Panel className="min-w-0 xl:col-span-8">
          <PanelHeader
            eyebrow={isIndonesian ? "Matriks lintas-kurs" : "Cross-rate matrix"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Grid2X2 className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Diturunkan dari kurs dasar saat ini" : "Derived from the current base rates"}
                <InfoTip term="crossRate" />
              </span>
            }
          />
          {fx.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Kurs tidak tersedia" : "Rates unavailable"}
              description={
                isIndonesian
                  ? "Semua penyedia kurs gagal merespons pada pembaruan ini."
                  : "Every rate provider failed to respond on this refresh."
              }
            />
          ) : !matrix.length ? (
            <div className="p-3">
              <div className="h-56 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : (
            <div className="overflow-x-auto p-3">
              <table className="w-full min-w-[640px] border-separate border-spacing-1 text-right text-[11px]">
                <caption className="sr-only">
                  {isIndonesian
                    ? "Matriks kurs silang: baris adalah mata uang dasar, kolom adalah mata uang tujuan."
                    : "Cross-rate matrix: rows are the base currency, columns the quote currency."}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="p-1.5 text-left font-mono text-[10px] text-muted-foreground">
                      {isIndonesian ? "DASAR / TUJUAN" : "BASE / QUOTE"}
                    </th>
                    {matrix[0]?.cells.map(cell => (
                      <th key={cell.column} scope="col" className="p-1.5 font-mono text-[10px] text-muted-foreground">
                        {cell.column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.map(({ row, cells }) => (
                    <tr key={row}>
                      <th scope="row" className="rounded bg-muted p-1.5 text-left font-mono text-xs font-semibold">
                        {row}
                      </th>
                      {cells.map(cell => (
                        <td
                          key={cell.column}
                          className={cn(
                            "rounded p-1.5 font-mono tabular",
                            row === cell.column ? "bg-primary/10 text-primary" : "bg-surface-sunken text-muted-foreground",
                          )}
                        >
                          {formatNumber(cell.value, locale)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </section>

      <section className="grid min-w-0 gap-3 lg:grid-cols-12">
        {/* ------------------------------------------------------ FX history */}
        <Panel className="min-w-0 lg:col-span-7">
          <PanelHeader
            eyebrow={isIndonesian ? "Riwayat FX" : "FX history"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <BarChart3 className="size-4 text-primary" aria-hidden="true" />
                {base}/{quote} · {isIndonesian ? "candle harian 6 bulan" : "6-month daily candles"}
              </span>
            }
          />
          <div className="p-3">
            {history.isError ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Riwayat tidak tersedia" : "History unavailable"}
                description={
                  isIndonesian
                    ? `Penyedia tidak menyediakan seri candle untuk ${base}/${quote}.`
                    : `The provider has no candle series for ${base}/${quote}.`
                }
              />
            ) : history.isLoading ? (
              <div className="h-64 animate-pulse rounded-lg bg-muted" />
            ) : (
              <CandlestickChart candles={history.data ?? []} currency={quote} />
            )}
          </div>
        </Panel>

        {/* --------------------------------------------------- correlation */}
        <Panel className="min-w-0 lg:col-span-5">
          <PanelHeader
            eyebrow={isIndonesian ? "Heatmap korelasi" : "Correlation heatmap"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Sigma className="size-4 text-chart-4" aria-hidden="true" />
                {isIndonesian ? "Keterkaitan imbal hasil" : "Return linkage"}
                <InfoTip term="correlation" />
              </span>
            }
          />
          <div className="p-3">
            {correlation.isError ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Korelasi belum tersedia" : "Correlation unavailable"}
                description={
                  isIndonesian
                    ? "Menunggu pengambilan candle pertama dari sumber publik."
                    : "Awaiting the first candle retrieval from the public source."
                }
              />
            ) : !correlation.data ? (
              <div className="h-56 animate-pulse rounded-lg bg-muted" />
            ) : (
              <>
                <p className="mb-2 text-[11px] text-muted-foreground">
                  {correlation.data.window} · {formatDateTime(correlation.data.updatedAt, locale)}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[340px] border-separate border-spacing-0.5 text-center text-[10px]">
                    <thead>
                      <tr>
                        <th className="p-1" />
                        {correlation.data.labels.map(label => (
                          <th key={label} scope="col" className="p-1 font-mono text-muted-foreground">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {correlation.data.labels.map((row, rowIndex) => (
                        <tr key={row}>
                          <th scope="row" className="p-1 text-right font-mono text-muted-foreground">
                            {row}
                          </th>
                          {correlation.data!.matrix[rowIndex].map((value, columnIndex) => (
                            <td
                              key={columnIndex}
                              className={cn("h-7 rounded font-mono tabular", correlationClass(value))}
                              title={
                                value === null
                                  ? isIndonesian
                                    ? `${row} / ${correlation.data!.labels[columnIndex]}: riwayat tumpang tindih tidak cukup`
                                    : `${row} / ${correlation.data!.labels[columnIndex]}: not enough overlapping history`
                                  : `${row} / ${correlation.data!.labels[columnIndex]}: ${value}`
                              }
                            >
                              {value === null ? EMPTY : value.toFixed(2)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </Panel>
      </section>
    </div>
  );
}
