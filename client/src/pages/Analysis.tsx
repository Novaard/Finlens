import { InstrumentSearch } from "@/components/InstrumentSearch";
import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMoney } from "@/hooks/useMoney";
import { directionOf, EMPTY, formatCompact, formatNumber, formatPercent } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Activity, BarChart4, Gauge, Layers, Ruler, Sigma, Waves } from "lucide-react";
import { useState } from "react";

const nf = (value: number | null | undefined, locale: string, digits = 2) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? EMPTY
    : formatNumber(value, locale, { maximumFractionDigits: digits });

/**
 * Quantitative and structural analysis for one instrument.
 *
 * Everything here is computed by FinLens from the instrument's own daily
 * candles. None of it is a signal or a recommendation: a Hurst exponent above
 * 0.5 says the series has trended historically, not that it will continue.
 */
export default function Analysis() {
  const { isIndonesian, locale } = useLanguage();
  const { money } = useMoney();
  const [symbol, setSymbol] = useState("BBCA.JK");
  const [draft, setDraft] = useState("BBCA.JK");

  const analysis = trpc.analysis.instrument.useQuery({ symbol }, { retry: false, refetchInterval: 15 * 60_000 });
  const scores = trpc.analysis.fundamentalScores.useQuery({ symbol }, { retry: false });

  const quant = analysis.data?.quant;
  const indicators = analysis.data?.indicators;
  const advanced = analysis.data?.advanced;
  const profile = analysis.data?.volumeProfile;
  const liquidity = analysis.data?.liquidity;

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Analitik kuantitatif" : "Quantitative analytics"}
        title={isIndonesian ? "Analisis instrumen" : "Instrument analysis"}
        description={
          isIndonesian
            ? "Statistik risiko, indikator teknikal lengkap, profil volume, dan skor fundamental. Semuanya dihitung FinLens dari candle harian instrumen itu sendiri."
            : "Risk statistics, the full technical indicator set, volume profile, and fundamental scores. All of it computed by FinLens from the instrument's own daily candles."
        }
        updatedAt={analysis.data?.computedAt}
        loading={analysis.isFetching}
        error={analysis.isError}
      />

      <Panel className="p-3">
        <InstrumentSearch
          value={draft}
          onChange={setDraft}
          onSelect={next => {
            setSymbol(next);
            setDraft(next);
          }}
          isIndonesian={isIndonesian}
        />
        <p className="mt-2 text-[11px] text-muted-foreground">
          {isIndonesian
            ? `Menganalisis ${symbol}. Perlu minimal 30 bar harga; instrumen yang baru tercatat mungkin belum cukup.`
            : `Analysing ${symbol}. Needs at least 30 price bars; a recently listed instrument may not have enough yet.`}
        </p>
      </Panel>

      <PlainNote className="px-1">
        {isIndonesian
          ? "Angka di halaman ini menggambarkan perilaku harga di masa lalu. Tidak satu pun darinya adalah ramalan, dan tidak ada yang menjadi anjuran beli atau jual."
          : "The numbers here describe how the price has behaved in the past. None of them is a forecast, and none is advice to buy or sell."}
      </PlainNote>

      {analysis.isError ? (
        <Panel>
          <StateBlock
            variant="error"
            title={isIndonesian ? "Analisis gagal dimuat" : "The analysis could not load"}
            description={
              analysis.error?.message ??
              (isIndonesian ? "Penyedia harga tidak merespons." : "The price provider did not respond.")
            }
            action={
              <Button size="sm" variant="outline" onClick={() => analysis.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        </Panel>
      ) : analysis.isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-56 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : (
        <>
          {/* ------------------------------------------------- risk statistics */}
          <Panel className="min-w-0">
            <PanelHeader
              eyebrow={isIndonesian ? "Statistik risiko dan perilaku" : "Risk and behaviour statistics"}
              title={
                <span className="inline-flex items-center gap-1.5">
                  <Sigma className="size-4 text-primary" aria-hidden="true" />
                  {isIndonesian ? "Profil kuantitatif" : "Quantitative profile"}
                </span>
              }
              action={
                <span className="text-[11px] text-muted-foreground">
                  {analysis.data?.barCount} {isIndonesian ? "bar harian" : "daily bars"}
                </span>
              }
            />
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4">
              <Stat
                label={isIndonesian ? "Volatilitas tahunan" : "Annualised volatility"}
                value={quant?.realisedVolatility30d === null || quant?.realisedVolatility30d === undefined ? EMPTY : `${nf(quant.realisedVolatility30d, locale)}%`}
              />
              <Stat label="Sharpe" value={nf(quant?.sharpe, locale)} />
              <Stat label="Sortino" value={nf(quant?.sortino, locale)} />
              <Stat
                label={isIndonesian ? "Drawdown maksimum" : "Maximum drawdown"}
                value={quant?.maxDrawdownPercent === undefined || quant?.maxDrawdownPercent === null ? EMPTY : `${nf(quant.maxDrawdownPercent, locale)}%`}
                direction="down"
              />
              <Stat
                label={
                  <span className="inline-flex items-center gap-1">
                    {isIndonesian ? "Eksponen Hurst" : "Hurst exponent"}
                    <InfoTip term="hurst" />
                  </span>
                }
                value={nf(quant?.hurst, locale, 3)}
              />
              <Stat
                label={isIndonesian ? "Half-life mean reversion" : "Mean-reversion half-life"}
                value={quant?.halfLifeDays === null || quant?.halfLifeDays === undefined ? EMPTY : `${nf(quant.halfLifeDays, locale, 1)} ${isIndonesian ? "hari" : "days"}`}
              />
              <Stat
                label={<span className="inline-flex items-center gap-1">VaR 95%<InfoTip term="valueAtRisk" /></span>}
                value={quant?.var95 === null || quant?.var95 === undefined ? EMPTY : `${nf(quant.var95, locale)}%`}
              />
              <Stat
                label="CVaR 95%"
                value={quant?.cvar95 === null || quant?.cvar95 === undefined ? EMPTY : `${nf(quant.cvar95, locale)}%`}
              />
            </div>
            <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
              {isIndonesian
                ? "Hurst di atas 0,5 berarti seri ini secara historis cenderung melanjutkan arah; di bawah 0,5 cenderung berbalik. Itu deskripsi masa lalu, bukan prediksi. VaR 95% adalah kerugian harian yang terlampaui pada 5% hari terburuk dalam periode ini."
                : "A Hurst above 0.5 means the series has historically tended to continue in one direction; below 0.5, to revert. That describes the past, not the future. VaR 95% is the daily loss exceeded on the worst 5% of days in this period."}
            </p>
          </Panel>

          {/* ---------------------------------------------------- indicators */}
          <section className="grid gap-3 lg:grid-cols-2">
            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Momentum dan tren" : "Momentum and trend"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Gauge className="size-4 text-info" aria-hidden="true" />
                    {isIndonesian ? "Indikator inti" : "Core indicators"}
                  </span>
                }
              />
              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
                <Stat label="ADX" value={nf(indicators?.adx, locale)} />
                <Stat label="CCI" value={nf(indicators?.cci, locale)} />
                <Stat label="MFI" value={nf(indicators?.moneyFlowIndex, locale)} />
                <Stat label="Williams %R" value={nf(indicators?.williamsR, locale)} />
                <Stat label="Stoch RSI" value={nf(indicators?.stochasticRsi, locale)} />
                <Stat label="CMF" value={nf(indicators?.chaikinMoneyFlow, locale, 3)} />
                <Stat label="VWAP" value={money(indicators?.vwap ?? null, null)} />
                <Stat label="ROC" value={indicators?.rateOfChange === null || indicators?.rateOfChange === undefined ? EMPTY : `${nf(indicators.rateOfChange, locale)}%`} />
                <Stat label={isIndonesian ? "Volume relatif" : "Relative volume"} value={nf(indicators?.relativeVolume, locale)} />
              </div>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Sistem stop dan level" : "Stop systems and levels"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Ruler className="size-4 text-warn" aria-hidden="true" />
                    {isIndonesian ? "Indikator lanjutan" : "Advanced indicators"}
                  </span>
                }
              />
              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
                <Stat
                  label="Parabolic SAR"
                  value={advanced?.parabolicSar ? money(advanced.parabolicSar.value, null) : EMPTY}
                  direction={advanced?.parabolicSar?.trend === "rising" ? "up" : advanced?.parabolicSar ? "down" : undefined}
                />
                <Stat
                  label="Supertrend"
                  value={advanced?.supertrend ? money(advanced.supertrend.value, null) : EMPTY}
                  direction={advanced?.supertrend?.trend === "up" ? "up" : advanced?.supertrend ? "down" : undefined}
                />
                <Stat label="TRIX" value={nf(advanced?.trix, locale, 4)} />
                <Stat label={isIndonesian ? "Ultimate Osc." : "Ultimate Osc."} value={nf(advanced?.ultimateOscillator, locale)} />
                <Stat label={isIndonesian ? "Choppiness" : "Choppiness"} value={nf(advanced?.choppiness, locale)} />
                <Stat
                  label="Vortex"
                  value={advanced?.vortex ? `${nf(advanced.vortex.positive, locale)} / ${nf(advanced.vortex.negative, locale)}` : EMPTY}
                />
                <Stat label={isIndonesian ? "Volatilitas 21h" : "21d volatility"} value={advanced?.historicalVolatility21d === null || advanced?.historicalVolatility21d === undefined ? EMPTY : `${nf(advanced.historicalVolatility21d, locale)}%`} />
                <Stat label={isIndonesian ? "Volatilitas 63h" : "63d volatility"} value={advanced?.historicalVolatility63d === null || advanced?.historicalVolatility63d === undefined ? EMPTY : `${nf(advanced.historicalVolatility63d, locale)}%`} />
                <Stat
                  label="Elder Ray"
                  value={
                    advanced?.elderRay
                      ? isIndonesian
                        ? { bullish: "Bullish", bearish: "Bearish", mixed: "Campuran" }[advanced.elderRay.reading]
                        : { bullish: "Bullish", bearish: "Bearish", mixed: "Mixed" }[advanced.elderRay.reading]
                      : EMPTY
                  }
                />
              </div>
              {advanced?.unavailable?.length ? (
                <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                  {isIndonesian ? "Belum bisa dihitung karena riwayat harga terlalu pendek: " : "Not computable yet — the price history is too short: "}
                  {advanced.unavailable.join(", ")}
                </p>
              ) : null}
            </Panel>
          </section>

          {/* --------------------------------------------------- pivot levels */}
          {advanced?.pivots && (
            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Dari periode sebelumnya" : "From the previous period"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="size-4 text-primary" aria-hidden="true" />
                    {isIndonesian ? "Level pivot dan retracement" : "Pivot and retracement levels"}
                  </span>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="border-b border-border bg-surface-sunken text-[10px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th scope="col" className="p-2.5">{isIndonesian ? "Metode" : "Method"}</th>
                      <th scope="col" className="p-2.5 text-right">S3</th>
                      <th scope="col" className="p-2.5 text-right">S2</th>
                      <th scope="col" className="p-2.5 text-right">S1</th>
                      <th scope="col" className="p-2.5 text-right">{isIndonesian ? "Pivot" : "Pivot"}</th>
                      <th scope="col" className="p-2.5 text-right">R1</th>
                      <th scope="col" className="p-2.5 text-right">R2</th>
                      <th scope="col" className="p-2.5 text-right">R3</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[advanced.pivots, advanced.fibonacciPivots].filter(Boolean).map(levels => (
                      <tr key={levels!.method} className="border-b border-border/60 last:border-0">
                        <td className="p-2.5 capitalize">{levels!.method}</td>
                        {[...[...levels!.support].reverse(), levels!.pivot, ...levels!.resistance].map((value, index) => (
                          <td
                            key={index}
                            className={cn("p-2.5 text-right font-mono tabular", index === 3 && "font-semibold text-primary")}
                          >
                            {nf(value, locale)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {advanced.fibonacci && (
                <p className="border-t border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  {isIndonesian ? "Retracement Fibonacci " : "Fibonacci retracement "}
                  {advanced.fibonacci.direction === "retracement-from-high"
                    ? isIndonesian ? "dihitung turun dari puncak " : "measured down from the high at "
                    : isIndonesian ? "dihitung naik dari dasar " : "measured up from the low at "}
                  <span className="font-mono">
                    {nf(advanced.fibonacci.direction === "retracement-from-high" ? advanced.fibonacci.high : advanced.fibonacci.low, locale)}
                  </span>
                  {advanced.fibonacci.between && (
                    <>
                      {isIndonesian ? ". Harga terakhir berada antara level " : ". The last close sits between the "}
                      {(advanced.fibonacci.between.lower * 100).toFixed(1)}% {isIndonesian ? "dan" : "and"}{" "}
                      {(advanced.fibonacci.between.upper * 100).toFixed(1)}% {isIndonesian ? "." : "levels."}
                    </>
                  )}
                </p>
              )}
            </Panel>
          )}

          {/* -------------------------------------------------- volume profile */}
          <section className="grid gap-3 lg:grid-cols-2">
            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Di mana volume benar-benar terjadi" : "Where the volume actually traded"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <BarChart4 className="size-4 text-info" aria-hidden="true" />
                    {isIndonesian ? "Profil volume" : "Volume profile"}
                    <InfoTip term="volumeProfile" />
                  </span>
                }
              />
              {profile ? (
                <>
                  <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
                    <Stat label="POC" value={nf(profile.pointOfControl, locale)} />
                    <Stat label={isIndonesian ? "Batas atas VA" : "Value area high"} value={nf(profile.valueAreaHigh, locale)} />
                    <Stat label={isIndonesian ? "Batas bawah VA" : "Value area low"} value={nf(profile.valueAreaLow, locale)} />
                    <Stat
                      label={isIndonesian ? "Posisi harga" : "Price position"}
                      value={
                        profile.pricePosition
                          ? isIndonesian
                            ? { "above-value": "Di atas area nilai", "inside-value": "Di dalam area nilai", "below-value": "Di bawah area nilai" }[profile.pricePosition]
                            : { "above-value": "Above value area", "inside-value": "Inside value area", "below-value": "Below value area" }[profile.pricePosition]
                          : EMPTY
                      }
                    />
                  </div>
                  <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                    {isIndonesian
                      ? "Profil ini dibangun dari volume candle harian, bukan dari data tick. Ia menunjukkan rentang harga tempat volume terbanyak terjadi — bukan siapa yang membeli atau menjual."
                      : "The profile is built from daily candle volume, not tick data. It shows the price range where most volume traded — not who was buying or selling."}
                  </p>
                </>
              ) : (
                <StateBlock
                  variant="empty"
                  title={isIndonesian ? "Profil volume tidak tersedia" : "No volume profile"}
                  description={isIndonesian ? "Penyedia tidak mengembalikan volume untuk instrumen ini." : "The provider returned no volume for this instrument."}
                />
              )}
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Sapuan di luar rentang" : "Sweeps beyond the range"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Waves className="size-4 text-warn" aria-hidden="true" />
                    {isIndonesian ? "Deteksi liquidity sweep" : "Liquidity sweep detection"}
                  </span>
                }
              />
              {liquidity?.sweeps?.length ? (
                <ul className="divide-y divide-border px-3">
                  {liquidity.sweeps.slice(0, 6).map((sweep, index) => (
                    <li key={index} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <span className="text-muted-foreground">{new Date(sweep.date).toLocaleDateString(locale)}</span>
                      <span className={cn("font-medium", sweep.direction === "above-high" ? "text-bear" : "text-bull")}>
                        {sweep.direction === "above-high"
                          ? isIndonesian ? "Menembus puncak lalu ditutup kembali" : "Broke the high, closed back inside"
                          : isIndonesian ? "Menembus dasar lalu ditutup kembali" : "Broke the low, closed back inside"}
                      </span>
                      <span className="font-mono tabular">{nf(sweep.extreme, locale)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <StateBlock
                  variant="empty"
                  title={isIndonesian ? "Tidak ada sapuan terdeteksi" : "No sweeps detected"}
                  description={
                    isIndonesian
                      ? "Tidak ada candle yang menembus ekstrem 20 hari lalu ditutup kembali di dalam rentang."
                      : "No candle broke the 20-day extreme and then closed back inside the range."
                  }
                />
              )}
              <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                {isIndonesian
                  ? "Ini murni deskriptif: candle harian tidak bisa membuktikan bahwa stop-loss tersentuh atau bahwa ada pihak yang sengaja memburu likuiditas. Yang ditampilkan hanyalah pola harga yang terjadi."
                  : "This is descriptive only. A daily candle cannot prove that stops were triggered or that anyone deliberately hunted liquidity — it only shows the price pattern that occurred."}
              </p>
            </Panel>
          </section>

          {/* ------------------------------------------------ fundamental scores */}
          <Panel className="min-w-0">
            <PanelHeader
              eyebrow={isIndonesian ? "Skor dari laporan keuangan" : "Scores from the financial statements"}
              title={
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="size-4 text-bull" aria-hidden="true" />
                  {isIndonesian ? "Skor fundamental" : "Fundamental scores"}
                </span>
              }
              action={
                scores.data?.periodEnd ? (
                  <span className="text-[11px] text-muted-foreground">
                    {isIndonesian ? "Periode" : "Period"} {scores.data.periodEnd}
                  </span>
                ) : undefined
              }
            />
            {scores.isError ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Skor tidak tersedia" : "Scores unavailable"}
                description={
                  scores.error?.message ??
                  (isIndonesian
                    ? "Laporan keuangan tidak tersedia untuk instrumen ini."
                    : "No financial statements are available for this instrument.")
                }
              />
            ) : scores.isLoading ? (
              <div className="p-3">
                <div className="h-24 animate-pulse rounded-lg bg-muted" />
              </div>
            ) : (
              <>
                <div className="grid gap-2 p-3 sm:grid-cols-3">
                  <Stat
                    label={
                      <span className="inline-flex items-center gap-1">
                        Piotroski F-Score
                        <InfoTip term="piotroski" />
                      </span>
                    }
                    value={
                      scores.data?.piotroski
                        ? `${scores.data.piotroski.score} / ${scores.data.piotroski.evaluated}`
                        : EMPTY
                    }
                    sub={
                      scores.data?.piotroski
                        ? isIndonesian
                          ? `${scores.data.piotroski.evaluated} dari 9 kriteria bisa dinilai`
                          : `${scores.data.piotroski.evaluated} of 9 criteria could be evaluated`
                        : undefined
                    }
                  />
                  <Stat
                    label={
                      <span className="inline-flex items-center gap-1">
                        Altman Z&#39;&#39;
                        <InfoTip term="altmanZ" />
                      </span>
                    }
                    value={nf(scores.data?.altman?.score, locale)}
                    sub={scores.data?.altman?.interpretation?.[isIndonesian ? "id" : "en"]}
                  />
                  <Stat
                    label="ROE (DuPont)"
                    value={
                      scores.data?.duPont?.returnOnEquity === null ||
                      scores.data?.duPont?.returnOnEquity === undefined
                        ? EMPTY
                        : formatPercent(scores.data.duPont.returnOnEquity * 100, locale)
                    }
                    sub={
                      scores.data?.duPont
                        ? isIndonesian
                          ? "Margin x perputaran aset x leverage"
                          : "Margin x asset turnover x leverage"
                        : undefined
                    }
                  />
                </div>
                <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                  {isIndonesian
                    ? "Altman Z'' dikalibrasi pada perusahaan industri, sehingga pembacaannya tidak berlaku untuk bank dan asuransi yang struktur neracanya berbeda. Piotroski melewati kriteria yang datanya tidak dilaporkan, bukan menghitungnya sebagai gagal -- karena itu jumlah kriteria yang dinilai ikut ditampilkan."
                    : "Altman Z'' was calibrated on industrial companies, so the reading does not transfer to banks and insurers, whose balance sheets are structurally different. Piotroski skips criteria whose inputs are unreported rather than counting them as failures, which is why the number evaluated is shown alongside the score."}
                </p>
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
