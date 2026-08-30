import { SignInDialog } from "@/components/SignInDialog";
import { InfoTip, PlainNote } from "@/components/InfoTip";
import { InstrumentSearch } from "@/components/InstrumentSearch";
import { CandlestickChart } from "@/components/MarketCharts";
import { PageHeader, Panel, PanelHeader, RangeBar, StateBlock, Stat } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  directionOf,
  directionSymbol,
  directionTextClass,
  EMPTY,
  formatCompact,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRelative,
} from "@/lib/format";
import type { GlossaryKey } from "@/lib/glossary";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BarChart3, CirclePlus, Globe2, Newspaper, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { toast } from "sonner";

const PERIODS = [
  { label: "1D", range: "5d", interval: "5m" },
  { label: "1W", range: "1mo", interval: "30m" },
  { label: "1M", range: "1mo", interval: "1d" },
  { label: "3M", range: "3mo", interval: "1d" },
  { label: "6M", range: "6mo", interval: "1d" },
  { label: "1Y", range: "1y", interval: "1d" },
  { label: "5Y", range: "5y", interval: "1wk" },
] as const;

/** Each indicator maps to a glossary entry so every value is explainable in place. */
const INDICATORS: Array<{ key: string; label: string; term: GlossaryKey; digits?: number }> = [
  { key: "rsi", label: "RSI (14)", term: "rsi" },
  { key: "macd", label: "MACD", term: "macd", digits: 4 },
  { key: "macdSignal", label: "MACD signal", term: "macd", digits: 4 },
  { key: "sma20", label: "SMA (20)", term: "sma" },
  { key: "ema20", label: "EMA (20)", term: "ema" },
  { key: "bollingerUpper", label: "Bollinger upper", term: "bollinger" },
  { key: "bollingerLower", label: "Bollinger lower", term: "bollinger" },
  { key: "stochasticK", label: "Stochastic %K", term: "stochastic" },
  { key: "atr", label: "ATR (14)", term: "atr", digits: 4 },
  { key: "obv", label: "OBV", term: "obv", digits: 0 },
  { key: "ichimokuConversion", label: "Ichimoku conv.", term: "ichimoku" },
  { key: "ichimokuBase", label: "Ichimoku base", term: "ichimoku" },
];

const SIGNAL_CLASS: Record<string, string> = {
  Buy: "border-bull/30 bg-bull-muted text-bull",
  Sell: "border-bear/30 bg-bear-muted text-bear",
  Neutral: "border-border bg-muted text-muted-foreground",
};

const REGIME_CLASS: Record<string, string> = {
  calm: "border-bull/25 bg-bull-muted",
  watch: "border-warn/25 bg-warn-muted",
  stress: "border-bear/25 bg-bear-muted",
};

export default function Markets() {
  const { user } = useAuth();
  const { locale, isIndonesian } = useLanguage();
  const { instrumentValue, compactMoney, money } = useMoney();

  // The URL is the single source of truth for which instrument is shown.
  //
  // Previously `deepLinkedSymbol` was recomputed from `window.location.search`
  // on every render while an effect depending on `symbol` copied it back into
  // state. Selecting a different instrument therefore re-ran the effect with the
  // stale query parameter and immediately reverted the selection, pinning the
  // picker to whatever symbol the page was opened with.
  const [, setLocation] = useLocation();
  const searchParams = useSearch();
  const deepLinkedSymbol = new URLSearchParams(searchParams).get("symbol")?.toUpperCase();
  const symbol = deepLinkedSymbol || "BBCA.JK";
  const [search, setSearch] = useState(symbol);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(PERIODS[3]);
  const [signInOpen, setSignInOpen] = useState(false);

  const detail = trpc.market.detail.useQuery(
    { symbol, range: period.range, interval: period.interval },
    { refetchInterval: 60_000, placeholderData: previous => previous },
  );
  const macro = trpc.intelligence.macro.useQuery(undefined, { refetchInterval: 30 * 60_000, retry: false });
  const addWatchlist = trpc.watchlist.add.useMutation();

  // Keep the search box in step when the URL changes from elsewhere -- a link
  // on another page, or the browser's back button.
  useEffect(() => {
    setSearch(symbol);
  }, [symbol]);

  const quote = detail.data?.quote;
  const analysis = detail.data?.technical.analysis;
  const fundamentals = detail.data?.fundamentals as Record<string, unknown> | undefined;
  const fundamentalsUnavailable = fundamentals && "unavailable" in fundamentals ? String(fundamentals.unavailable) : null;
  const direction = directionOf(quote?.changePercent);

  const indicatorRows = useMemo(() => {
    if (!analysis) return [];
    const values = analysis.values as Record<string, number | null>;
    return INDICATORS.map(indicator => ({ ...indicator, value: values[indicator.key] ?? null }));
  }, [analysis]);

  const selectInstrument = (next: string) => {
    const normalized = next.trim().toUpperCase();
    if (!normalized) return;
    // Navigate rather than set state, so the address bar always matches what is
    // on screen and the selection survives a reload or a shared link.
    setSearch(normalized);
    setLocation(`/markets?symbol=${encodeURIComponent(normalized)}`);
  };

  const saveToWatchlist = () => {
    if (!user) {
      setSignInOpen(true);
      return;
    }
    addWatchlist.mutate(
      { symbol, assetClass: quote?.instrumentType?.toLowerCase() || "equity" },
      {
        onSuccess: () => toast.success(isIndonesian ? `${symbol} ditambahkan ke watchlist` : `${symbol} added to your watchlist`),
        onError: error => toast.error(error.message),
      },
    );
  };

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Analisis instrumen" : "Instrument analysis"}
        title={quote?.name || symbol}
        description={
          isIndonesian
            ? "Harga, indikator teknikal, fundamental, berita terkait, dan konteks makro untuk satu instrumen."
            : "Price, technical indicators, fundamentals, related news, and macro context for a single instrument."
        }
        updatedAt={quote?.updatedAt}
        loading={detail.isFetching}
        error={detail.isError}
        action={
          <Button size="sm" variant="outline" onClick={saveToWatchlist} disabled={addWatchlist.isPending}>
            <CirclePlus className="mr-1.5 size-3.5" aria-hidden="true" />
            {isIndonesian ? "Watchlist" : "Watchlist"}
          </Button>
        }
      />

      {/* -------------------------------------------------- quote + selector */}
      <Panel className="p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <InstrumentSearch value={search} onChange={setSearch} onSelect={selectInstrument} isIndonesian={isIndonesian} />
          </div>

          {detail.isError ? (
            <p className="text-xs text-destructive">
              {isIndonesian ? `Tidak ada data untuk ${symbol}.` : `No data available for ${symbol}.`}
            </p>
          ) : quote ? (
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <div>
                <p className="font-mono text-2xl font-bold tracking-tight tabular">
                  {instrumentValue(quote.price, quote.currency, quote.instrumentType, quote.symbol)}
                </p>
                <p className={cn("mt-0.5 flex items-center gap-1.5 text-sm font-semibold", directionTextClass[direction])}>
                  <span aria-hidden="true">{directionSymbol[direction]}</span>
                  <span className="tabular">{formatNumber(quote.change, locale)}</span>
                  <span className="tabular">({formatPercent(quote.changePercent, locale)})</span>
                </p>
              </div>
              <div className="text-[11px] text-muted-foreground">
                <p className="font-mono">{quote.symbol}</p>
                <p>{quote.exchange ?? EMPTY}</p>
                <p className="inline-flex items-center gap-1">
                  {quote.marketState === "UNKNOWN" ? (isIndonesian ? "Tertunda" : "Delayed") : quote.marketState}
                  <InfoTip term="marketState" />
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {quote && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Stat
              label={isIndonesian ? "Penutupan sebelumnya" : "Previous close"}
              value={formatNumber(quote.previousClose, locale)}
            />
            <Stat
              label={isIndonesian ? "Rentang hari ini" : "Day range"}
              value={
                quote.dayLow !== null && quote.dayHigh !== null
                  ? `${formatNumber(quote.dayLow, locale)} – ${formatNumber(quote.dayHigh, locale)}`
                  : EMPTY
              }
            />
            <Stat
              label={
                <>
                  {isIndonesian ? "Volume" : "Volume"}
                  <InfoTip term="volume" />
                </>
              }
              value={formatCompact(quote.volume, locale)}
            />
            <Stat
              label={
                <>
                  {isIndonesian ? "Rentang 52 minggu" : "52-week range"}
                  <InfoTip term="fiftyTwoWeekRange" />
                </>
              }
              value={
                <RangeBar
                  percentile={quote.rangePercentile}
                  low={quote.fiftyTwoWeekLow}
                  high={quote.fiftyTwoWeekHigh}
                  locale={locale}
                />
              }
            />
            <Stat
              label={isIndonesian ? "Mata uang" : "Currency"}
              value={quote.currency}
              sub={
                detail.data?.marketContext.usdReferenceRate
                  ? `1 USD = ${formatNumber(detail.data.marketContext.usdReferenceRate, locale)} ${quote.currency}`
                  : undefined
              }
            />
          </div>
        )}
      </Panel>

      {/* -------------------------------------------------------------- chart */}
      <Panel className="min-w-0">
        <PanelHeader
          eyebrow={isIndonesian ? "Harga" : "Price"}
          title={isIndonesian ? "Grafik candlestick" : "Candlestick chart"}
          action={
            <div className="flex flex-wrap gap-1" role="group" aria-label={isIndonesian ? "Rentang waktu" : "Time range"}>
              {PERIODS.map(item => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setPeriod(item)}
                  aria-pressed={period.label === item.label}
                  className={cn(
                    "rounded border px-2 py-1 text-[11px] font-medium transition-colors",
                    period.label === item.label
                      ? "border-primary/35 bg-primary/12 text-primary"
                      : "border-border text-muted-foreground hover:bg-accent",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          }
        />
        <div className="p-3">
          {detail.isLoading ? (
            <div className="h-72 animate-pulse rounded-lg bg-muted" />
          ) : detail.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Grafik gagal dimuat" : "The chart could not load"}
              description={
                isIndonesian
                  ? `Penyedia harga tidak mengembalikan data untuk ${symbol} pada interval ini.`
                  : `The price provider returned no data for ${symbol} at this interval.`
              }
              action={
                <Button size="sm" variant="outline" onClick={() => detail.refetch()}>
                  {isIndonesian ? "Coba lagi" : "Retry"}
                </Button>
              }
            />
          ) : (
            <CandlestickChart candles={detail.data?.technical.candles ?? []} currency={quote?.currency} />
          )}
        </div>
      </Panel>

      {/* ------------------------------------------------ technical + funds */}
      <section className="grid gap-3 xl:grid-cols-12">
        <Panel className="min-w-0 xl:col-span-7">
          <PanelHeader
            eyebrow={isIndonesian ? "Teknikal" : "Technical"}
            title={
              <span className="inline-flex items-center gap-1.5">
                {isIndonesian ? "Sinyal terkonsolidasi" : "Consolidated signal"}
                <InfoTip term="consolidatedSignal" />
              </span>
            }
          />
          <div className="space-y-3 p-3">
            {analysis ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-sm font-bold uppercase tracking-wide",
                      SIGNAL_CLASS[analysis.signal],
                    )}
                  >
                    {analysis.signal}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {isIndonesian ? "Skor" : "Score"} <span className="font-mono tabular">{analysis.score}</span> ·{" "}
                    {isIndonesian ? "Keyakinan" : "Confidence"} {analysis.confidence}
                  </span>
                </div>

                <PlainNote>
                  {isIndonesian
                    ? "Label ini merangkum beberapa indikator sekaligus untuk menggambarkan kondisi harga saat ini. Ini bukan rekomendasi membeli atau menjual."
                    : "This label summarises several indicators to describe current price conditions. It is not a recommendation to buy or sell."}
                </PlainNote>

                {analysis.reasons.length > 0 && (
                  <ul className="space-y-1">
                    {analysis.reasons.map(reason => (
                      <li key={reason} className="flex gap-2 text-[11px] leading-relaxed text-muted-foreground">
                        <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        {reason}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {indicatorRows.map(indicator => (
                    <Stat
                      key={indicator.key}
                      label={
                        <>
                          {indicator.label}
                          <InfoTip term={indicator.term} />
                        </>
                      }
                      value={
                        indicator.value === null
                          ? EMPTY
                          : formatNumber(indicator.value, locale, { maximumFractionDigits: indicator.digits ?? 2 })
                      }
                    />
                  ))}
                </div>
              </>
            ) : detail.isLoading ? (
              <div className="h-40 animate-pulse rounded-lg bg-muted" />
            ) : (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Belum ada sinyal" : "No signal yet"}
                description={
                  isIndonesian
                    ? "Data candle belum cukup untuk menghitung indikator pada interval ini."
                    : "There are not enough candles to compute indicators at this interval."
                }
              />
            )}
          </div>
        </Panel>

        <Panel className="min-w-0 xl:col-span-5">
          <PanelHeader
            eyebrow={isIndonesian ? "Fundamental" : "Fundamentals"}
            title={isIndonesian ? "Profil keuangan" : "Financial profile"}
          />
          <div className="p-3">
            {fundamentalsUnavailable ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Fundamental belum tersedia" : "Fundamentals unavailable"}
                description={
                  isIndonesian
                    ? "Data fundamental memerlukan kunci Alpha Vantage. Harga, teknikal, dan berita tetap tersedia tanpa kunci."
                    : "Fundamental data needs an Alpha Vantage key. Price, technicals, and news remain available without one."
                }
              />
            ) : fundamentals ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    // [data key on the server response, label, glossary key, unit]
                    // The data key is deliberately separate from the glossary key:
                    // the server returns `pe`, while the glossary entry is
                    // `peRatio`. Conflating them left this tile permanently blank.
                    ["marketCap", isIndonesian ? "Kapitalisasi pasar" : "Market cap", "marketCap" as GlossaryKey, "money-compact"],
                    ["pe", "P/E", "peRatio" as GlossaryKey, "ratio"],
                    ["eps", "EPS", "eps" as GlossaryKey, "money"],
                    ["profitMargin", isIndonesian ? "Margin laba" : "Profit margin", "profitMargin" as GlossaryKey, "percent"],
                    ["returnOnEquity", "ROE", "returnOnEquity" as GlossaryKey, "percent"],
                    ["beta", "Beta", "beta" as GlossaryKey, "ratio"],
                  ] as const
                ).map(([key, label, term, unit]) => {
                  const raw = fundamentals[key];
                  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : null;
                  const currency = (fundamentals.currency as string | null) ?? null;
                  const render = () => {
                    if (value === null || !Number.isFinite(value)) return EMPTY;
                    switch (unit) {
                      case "money-compact":
                        return compactMoney(value, currency);
                      case "money":
                        return money(value, currency);
                      case "percent":
                        // The server normalises every percentage at the provider
                        // boundary, so this is already in percent units.
                        return formatPercent(value, locale);
                      default:
                        return formatNumber(value, locale);
                    }
                  };
                  return (
                    <Stat
                      key={key}
                      label={
                        <>
                          {label}
                          <InfoTip term={term} />
                        </>
                      }
                      value={render()}
                    />
                  );
                })}
              </div>
            ) : detail.isError ? (
              <StateBlock
                variant="error"
                title={isIndonesian ? "Fundamental gagal dimuat" : "Fundamentals could not load"}
                description={
                  isIndonesian
                    ? "Penyedia data tidak merespons pada pembaruan ini."
                    : "The data provider did not respond on this refresh."
                }
                action={
                  <Button size="sm" variant="outline" onClick={() => detail.refetch()}>
                    {isIndonesian ? "Coba lagi" : "Retry"}
                  </Button>
                }
              />
            ) : (
              // Only a genuinely in-flight query gets a skeleton; a failed one
              // used to animate forever, reading as "still loading".
              <div className="h-32 animate-pulse rounded-lg bg-muted" />
            )}
          </div>
        </Panel>
      </section>

      {/* -------------------------------------------------- news + macro */}
      <section className="grid gap-3 xl:grid-cols-12">
        <Panel className="min-w-0 xl:col-span-7">
          <PanelHeader
            eyebrow={isIndonesian ? "Konteks" : "Context"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Newspaper className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Berita terkait instrumen" : "Instrument-linked news"}
              </span>
            }
          />
          {detail.data?.relatedNews.length ? (
            <ul className="divide-y divide-border px-3">
              {detail.data.relatedNews.map(article => (
                <li key={article.url}>
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="block py-2.5 transition-colors hover:bg-accent/50"
                  >
                    <p className="text-sm font-medium leading-snug">{article.title}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{article.whyItMatters}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {article.source} · {formatRelative(article.publishedAt, locale)}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <StateBlock
              variant="empty"
              title={isIndonesian ? "Belum ada berita terpetakan" : "No mapped news"}
              description={
                isIndonesian
                  ? `Tidak ada artikel yang terpetakan ke ${symbol} pada pembaruan ini. Buka Intelligence untuk berita pasar yang lebih luas.`
                  : `No article is mapped to ${symbol} on this refresh. Open Intelligence for broader market news.`
              }
              action={
                <Button asChild size="sm" variant="outline">
                  <Link href="/intelligence">{isIndonesian ? "Buka Intelligence" : "Open Intelligence"}</Link>
                </Button>
              }
            />
          )}
        </Panel>

        <Panel className="min-w-0 xl:col-span-5">
          <PanelHeader
            eyebrow={isIndonesian ? "Makro" : "Macro"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Globe2 className="size-4 text-warn" aria-hidden="true" />
                {isIndonesian ? "Rezim ekonomi" : "Economic regime"}
                <InfoTip term="riskRegime" />
              </span>
            }
          />
          <div className="space-y-3 p-3">
            {macro.isLoading ? (
              <div className="h-24 animate-pulse rounded-lg bg-muted" />
            ) : macro.isError || !macro.data ? (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Snapshot makro belum tersedia" : "Macro snapshot unavailable"}
                description={
                  isIndonesian
                    ? "Indikator makro memerlukan kunci FRED. Bagian lain halaman ini tidak terpengaruh."
                    : "Macro indicators need a FRED key. The rest of this page is unaffected."
                }
              />
            ) : (
              <>
                <div className={cn("rounded-lg border p-3", REGIME_CLASS[macro.data.regime.tone])}>
                  <p className="text-sm font-semibold">{macro.data.regime.label[isIndonesian ? "id" : "en"]}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{macro.data.regime.explanation[isIndonesian ? "id" : "en"]}</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {macro.data.metrics.slice(0, 4).map(metric => (
                    <Stat
                      key={metric.id}
                      label={metric.label}
                      value={`${formatNumber(metric.current, locale)} ${metric.unit}`}
                      sub={metric.date}
                    />
                  ))}
                </div>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link href="/report">
                    <BarChart3 className="mr-1.5 size-3.5" aria-hidden="true" />
                    {isIndonesian ? "Konteks penuh di Laporan Harian" : "Full context in the Daily Brief"}
                  </Link>
                </Button>
              </>
            )}
          </div>
        </Panel>
      </section>

      <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />

      <p className="flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {isIndonesian
          ? "Antarmuka riset saja. Sinyal teknikal adalah ringkasan berbasis aturan dari data historis yang tersedia, bukan rekomendasi investasi personal."
          : "Research interface only. Technical signals are rule-based summaries of the available historical data, not personalised investment advice."}
        <span className="ml-1">
          {isIndonesian
            ? "Metode agregasi dan bobot tiap indikator dijelaskan pada tooltip masing-masing."
            : "The aggregation method and each indicator's weight are described in its tooltip."}
        </span>
      </p>
    </div>
  );
}
