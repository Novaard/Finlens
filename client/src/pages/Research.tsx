import { InfoTip } from "@/components/InfoTip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { InstrumentSearch } from "@/components/InstrumentSearch";
import { PageHeader, Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatCompact, formatDate, formatNumber, formatPercent } from "@/lib/format";
import { CorporateActions } from "@/components/CorporateActions";
import { FundamentalMatrix } from "@/components/FundamentalMatrix";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { Building2, CalendarDays, Landmark, Scale, ShieldAlert, TrendingUp, WalletCards } from "lucide-react";
import { useState } from "react";

/** A label/value row used throughout the statement panels. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="font-mono text-xs font-semibold tabular">{value}</span>
    </div>
  );
}

export default function Research() {
  const { locale, isIndonesian } = useLanguage();
  const { compactMoney, money: formatMoney } = useMoney();
  const [symbol, setSymbol] = useState("AAPL");
  const [search, setSearch] = useState("AAPL");

  const detail = trpc.market.detail.useQuery(
    { symbol, range: "6mo", interval: "1d" },
    { refetchInterval: 12 * 60 * 60_000 },
  );
  const earnings = trpc.market.earnings.useQuery({ symbol }, { refetchInterval: 12 * 60 * 60_000, retry: false });

  const fundamentals = detail.data?.fundamentals as Record<string, any> | undefined;
  const available = fundamentals && !("unavailable" in fundamentals) ? fundamentals : null;
  const annual = available?.annual as Record<string, number | null> | undefined;
  const currency = detail.data?.quote.currency ?? "USD";

  // Statement figures are money in the issuer's reporting currency, so they
  // follow the reader's display-currency choice like every other amount.
  const money = (value: number | null | undefined) => compactMoney(value, currency);

  /**
   * Providers disagree on shape: SEC returns numbers, Alpha Vantage returns
   * strings of digits. Both are normalised here rather than at every call site.
   */
  const toNumber = (value: unknown): number | null => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  };

  /**
   * Per-share money: earnings per share, an analyst's target price.
   *
   * These were rendered through the ratio helper, so they appeared as bare
   * numbers in the issuer's own currency right beside converted figures -- an
   * EPS of "7,46" (USD) sat next to a market cap of "82.663,26 T IDR".
   */
  const perShareMoney = (value: unknown) => {
    const parsed = toNumber(value);
    return parsed === null ? EMPTY : formatMoney(parsed, currency);
  };

  /** Large magnitudes, shown compactly — market cap reads as "4,67 T". */
  const compactValue = (value: unknown) => {
    const parsed = toNumber(value);
    return parsed === null ? EMPTY : compactMoney(parsed, currency);
  };

  /** Ratios and per-share figures, capped at two decimals. */
  const ratioValue = (value: unknown) => {
    const parsed = toNumber(value);
    return parsed === null ? EMPTY : formatNumber(parsed, locale, { maximumFractionDigits: 2 });
  };

  const debtToEquity = annual?.debtToEquity ?? null;
  const leverageNote = !annual
    ? isIndonesian ? "Menunggu respons fundamental." : "Awaiting a fundamental response."
    : debtToEquity === null
      ? isIndonesian
        ? "Rasio utang terhadap ekuitas tidak tersedia pada laporan terakhir."
        : "Debt-to-equity is not supplied by the latest statements."
      : debtToEquity > 2
        ? isIndonesian
          ? "Rasio utang terhadap ekuitas tergolong tinggi pada neraca terakhir; periksa jatuh tempo, beban bunga, dan norma sektor."
          : "Debt-to-equity is elevated on the latest balance sheet; review maturities, interest expense, and sector norms."
        : debtToEquity > 1
          ? isIndonesian
            ? "Rasio utang terhadap ekuitas moderat; bandingkan dengan sektor, arus kas, dan jadwal refinancing."
            : "Debt-to-equity is moderate; compare it with the sector, cash generation, and refinancing schedule."
          : isIndonesian
            ? "Rasio utang terhadap ekuitas di bawah ambang pemantauan; tetap nilai stabilitas arus kas dan mata uang pelaporan."
            : "Debt-to-equity is below the monitoring threshold; still assess cash-flow stability and reporting currency.";

  const sourceTime = [available?.sourceAsOf, earnings.data?.updatedAt].filter(Boolean).sort().at(-1) as
    | string
    | undefined;

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Workspace riset fundamental" : "Fundamental research workspace"}
        title={isIndonesian ? "Riset emiten" : "Company research"}
        description={
          isIndonesian
            ? "Kualitas bisnis, laporan keuangan, dan agenda earnings pada satu simbol. Semua metrik dari sumber publik, bukan estimasi nilai wajar."
            : "Business quality, financial statements, and earnings events for one symbol. Every metric comes from public sources, not a fair-value estimate."
        }
        updatedAt={sourceTime}
        loading={detail.isFetching || earnings.isFetching}
        error={detail.isError}
      />

      <Panel className="p-3">
        <InstrumentSearch
          value={search}
          onChange={setSearch}
          onSelect={next => setSymbol(next.toUpperCase())}
          isIndonesian={isIndonesian}
        />
      </Panel>

      {detail.isError ? (
        <Panel>
          {/* A provider outage told an AAPL reader that AAPL "is not covered",
              which is both wrong and unactionable. The coverage explanation
              below is reserved for the genuine no-statements case. */}
          <StateBlock
            variant="error"
            title={isIndonesian ? "Data riset gagal dimuat" : "Research data could not load"}
            description={
              detail.error?.message ??
              (isIndonesian
                ? "Penyedia data tidak merespons pada pembaruan ini. Ini bukan berarti emiten tidak tercakup."
                : "The data provider did not respond on this refresh. This does not mean the issuer is uncovered.")
            }
            action={
              <Button size="sm" variant="outline" onClick={() => detail.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        </Panel>
      ) : !available ? (
        <Panel>
          <StateBlock
            variant={detail.isLoading ? "loading" : "empty"}
            title={
              detail.isLoading
                ? isIndonesian ? "Memuat data perusahaan…" : "Loading company data…"
                : isIndonesian ? "Fundamental belum tersedia" : "Fundamentals unavailable"
            }
            description={
              detail.isLoading
                ? undefined
                : isIndonesian
                  ? `Tidak ada laporan keuangan untuk ${symbol}. SEC EDGAR mencakup emiten yang terdaftar di Amerika Serikat; pasar lain memerlukan kunci Alpha Vantage. Harga, grafik, dan berita tetap tersedia di halaman Instrumen.`
                  : `No financial statements for ${symbol}. SEC EDGAR covers US-listed issuers; other markets need an Alpha Vantage key. Price, charts, and news remain available on the Instruments page.`
            }
          />
        </Panel>
      ) : (
        <>
          <section className="grid gap-3 xl:grid-cols-12">
            <Panel className="min-w-0 xl:col-span-8">
              <PanelHeader
                eyebrow={isIndonesian ? "Profil entitas" : "Entity profile"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="size-4 text-info" aria-hidden="true" />
                    {available.name ?? symbol}
                  </span>
                }
              />
              <div className="p-3">
                <p className="text-[11px] text-muted-foreground">
                  {available.sector ?? EMPTY} · {available.industry ?? EMPTY} ·{" "}
                  {isIndonesian ? "akhir tahun fiskal" : "fiscal year end"} {available.fiscalYearEnd ?? EMPTY}
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat
                    label={
                      <>
                        {isIndonesian ? "Kapitalisasi pasar" : "Market cap"}
                        <InfoTip term="marketCap" />
                      </>
                    }
                    // The provider returns market cap as a raw string of digits,
                    // which is unreadable at trillion scale.
                    value={compactValue(available.marketCap)}
                  />
                  <Stat
                    label={
                      <>
                        P/E
                        <InfoTip term="peRatio" />
                      </>
                    }
                    value={ratioValue(available.pe)}
                  />
                  <Stat
                    label={
                      <>
                        EPS
                        <InfoTip term="eps" />
                      </>
                    }
                    value={perShareMoney(available.eps)}
                  />
                  <Stat
                    label={isIndonesian ? "Target analis" : "Analyst target"}
                    value={perShareMoney(available.analystTargetPrice)}
                  />
                </div>
              </div>
            </Panel>

            {/* The tone follows the leverage reading. This panel used to be
                amber and alert-icon'd unconditionally, so a debt-free issuer got
                a warning frame around a sentence saying its leverage was below
                every monitoring threshold. */}
            <Panel
              className={cn(
                "min-w-0 p-4 xl:col-span-4",
                debtToEquity === null
                  ? ""
                  : debtToEquity > 2
                    ? "border-bear/25 bg-bear-muted"
                    : debtToEquity > 1
                      ? "border-warn/25 bg-warn-muted"
                      : "border-bull/25 bg-bull-muted",
              )}
            >
              <div className="flex items-center gap-2">
                {debtToEquity !== null && debtToEquity > 1 ? (
                  <ShieldAlert className={cn("size-4", debtToEquity > 2 ? "text-bear" : "text-warn")} aria-hidden="true" />
                ) : (
                  <Scale className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
                <p className="eyebrow">{isIndonesian ? "Lensa neraca" : "Balance sheet lens"}</p>
              </div>
              <h2 className="mt-2 text-base font-bold">{isIndonesian ? "Struktur permodalan" : "Capital structure"}</h2>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{leverageNote}</p>
              <p className="mt-3 rounded-lg border border-border bg-surface p-2.5 font-mono text-xs tabular">
                {isIndonesian ? "Utang / ekuitas" : "Debt / equity"}:{" "}
                {debtToEquity === null ? EMPTY : `${formatNumber(debtToEquity, locale)}x`}
              </p>
            </Panel>
          </section>

          <section className="grid gap-3 lg:grid-cols-3">
            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Pertumbuhan & laba" : "Growth & earnings"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <TrendingUp className="size-4 text-primary" aria-hidden="true" />
                    {isIndonesian ? "Laporan laba rugi" : "Income statement"}
                  </span>
                }
              />
              <div className="px-3 pb-2">
                <Row label={isIndonesian ? "Pendapatan" : "Revenue"} value={money(annual?.revenue)} />
                <Row
                  label={isIndonesian ? "Pertumbuhan pendapatan YoY" : "Revenue growth YoY"}
                  value={annual?.revenueGrowthYoY === null || annual?.revenueGrowthYoY === undefined ? EMPTY : formatPercent(annual.revenueGrowthYoY, locale)}
                />
                <Row label={isIndonesian ? "Laba kotor" : "Gross profit"} value={money(annual?.grossProfit)} />
                <Row label={isIndonesian ? "Laba operasi" : "Operating income"} value={money(annual?.operatingIncome)} />
                <Row label={isIndonesian ? "Laba bersih" : "Net income"} value={money(annual?.netIncome)} />
              </div>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Konversi kas" : "Cash conversion"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <WalletCards className="size-4 text-info" aria-hidden="true" />
                    {isIndonesian ? "Kualitas arus kas" : "Cash flow quality"}
                  </span>
                }
              />
              <div className="px-3 pb-2">
                <Row label={isIndonesian ? "Arus kas operasi" : "Operating cash flow"} value={money(annual?.operatingCashFlow)} />
                <Row label={isIndonesian ? "Belanja modal" : "Capital expenditures"} value={money(annual?.capitalExpenditures)} />
                <Row label={isIndonesian ? "Arus kas bebas" : "Free cash flow"} value={money(annual?.freeCashFlow)} />
                <Row label={isIndonesian ? "Kas & setara kas" : "Cash & equivalents"} value={money(annual?.cash)} />
              </div>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader
                eyebrow={isIndonesian ? "Neraca" : "Balance sheet"}
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Landmark className="size-4 text-chart-4" aria-hidden="true" />
                    {isIndonesian ? "Pendanaan & kewajiban" : "Funding & obligations"}
                  </span>
                }
              />
              <div className="px-3 pb-2">
                <Row label={isIndonesian ? "Total utang" : "Total debt"} value={money(annual?.totalDebt)} />
                <Row label={isIndonesian ? "Total aset" : "Total assets"} value={money(annual?.totalAssets)} />
                <Row label={isIndonesian ? "Total kewajiban" : "Total liabilities"} value={money(annual?.totalLiabilities)} />
                <Row label={isIndonesian ? "Ekuitas pemegang saham" : "Shareholder equity"} value={money(annual?.shareholderEquity)} />
              </div>
            </Panel>
          </section>

          <section className="grid gap-3 lg:grid-cols-12">
            <Panel className="min-w-0 border-primary/20 bg-primary/[0.05] p-4 lg:col-span-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                <p className="eyebrow">
                  {isIndonesian ? `Earnings ${symbol}` : `Earnings for ${symbol}`}
                </p>
              </div>
              {earnings.data?.upcoming ? (
                <>
                  <h2 className="mt-3 font-mono text-xl font-bold">
                    {formatDate(earnings.data.upcoming.reportDate, locale)}
                  </h2>
                  <p className="mt-1 text-xs font-semibold">{isIndonesian ? "Laporan mendatang" : "Upcoming report"}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {isIndonesian ? "Estimasi EPS" : "Estimated EPS"} {earnings.data.upcoming.estimate ?? EMPTY} ·{" "}
                    {isIndonesian ? "akhir fiskal" : "fiscal ending"} {earnings.data.upcoming.fiscalDateEnding ?? EMPTY}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {isIndonesian
                    ? "Tidak ada agenda earnings untuk simbol ini pada kalender penyedia saat ini."
                    : "No upcoming event is listed for this symbol on the current provider calendar."}
                </p>
              )}
              {earnings.data?.source && (
                <p className="mt-3 text-[10px] text-muted-foreground">{earnings.data.source}</p>
              )}
            </Panel>

            <Panel className="min-w-0 lg:col-span-8">
              <PanelHeader
                eyebrow={isIndonesian ? "Bukti kuartalan" : "Quarterly evidence"}
                title={isIndonesian ? "EPS aktual versus estimasi" : "Actual EPS versus estimate"}
              />
              <div className="p-3">
                {earnings.data?.recent.length ? (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {earnings.data.recent.map(item => (
                      <div key={`${item.fiscalDateEnding}-${item.reportedDate}`} className="panel-sunken p-2.5">
                        <p className="font-mono text-[10px] text-muted-foreground">{item.fiscalDateEnding ?? EMPTY}</p>
                        <p className="mt-1.5 text-xs font-semibold">
                          {isIndonesian ? "Aktual" : "Actual"} {item.reportedEPS ?? EMPTY}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {isIndonesian ? "Est." : "Est."} {item.estimatedEPS ?? EMPTY} ·{" "}
                          {isIndonesian ? "Kejutan" : "Surprise"}{" "}
                          {item.surprisePercentage === null ? EMPTY : `${item.surprisePercentage}%`}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <StateBlock
                    variant="empty"
                    title={isIndonesian ? "Riwayat earnings belum tersedia" : "No earnings history"}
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

          {/* Every ratio FinLens can state, with the origin of each. */}
          <FundamentalMatrix matrix={fundamentals?.matrix ?? null} />

          {/* Announced dividends and splits, which the statements do not carry. */}
          <CorporateActions symbol={symbol} />
        </>
      )}
    </div>
  );
}
