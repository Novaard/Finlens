import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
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
import { YourMarketsPanel } from "@/components/YourMarketsPanel";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ChevronRight, ExternalLink, FileText, Globe2, Newspaper, ShieldCheck } from "lucide-react";
import { Link } from "wouter";

const SENTIMENT_CLASS: Record<string, string> = {
  positive: "text-bull",
  negative: "text-bear",
  neutral: "text-warn",
};

/** Ordered so the most-used pairs for an Indonesian reader come first. */
const FX_HIGHLIGHT = ["IDR", "EUR", "JPY", "SGD", "GBP"];

export default function Home() {
  const { locale, isIndonesian } = useLanguage();
  const { instrumentValue } = useMoney();
  const dashboard = trpc.market.dashboard.useQuery(undefined, { refetchInterval: 60_000 });
  const data = dashboard.data;

  const fxRates = data?.fx?.rates;
  const fxSample = fxRates
    ? FX_HIGHLIGHT.flatMap(code => (typeof fxRates[code] === "number" ? [[code, fxRates[code]] as const] : []))
    : [];

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Intelijen pasar global" : "Global market intelligence"}
        title={isIndonesian ? "Denyut pasar, terhubung." : "Market pulse, connected."}
        description={
          isIndonesian
            ? "Mulai dari brief untuk konteks, lanjut ke instrumen untuk detail, lalu verifikasi lewat sumber berita dan metrik."
            : "Start with the brief for context, move to an instrument for detail, then verify against sources and metrics."
        }
        updatedAt={data?.refreshedAt}
        loading={dashboard.isFetching}
        error={dashboard.isError}
        action={
          <Button asChild size="sm">
            <Link href="/report">
              <FileText className="mr-1.5 size-3.5" aria-hidden="true" />
              {isIndonesian ? "Brief harian" : "Daily brief"}
            </Link>
          </Button>
        }
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Baru di sini? Angka berwarna hijau berarti naik dibanding penutupan kemarin, merah berarti turun. Ikon tanda tanya di samping istilah menjelaskan artinya."
          : "New here? Green means up versus yesterday's close, red means down. The question-mark icon beside a term explains what it means."}
      </PlainNote>

      <YourMarketsPanel />

      <section className="grid gap-3 xl:grid-cols-12">
        {/* ------------------------------------------------ cross-asset board */}
        <Panel className="min-w-0 xl:col-span-8">
          <PanelHeader
            eyebrow={isIndonesian ? "Papan lintas-aset" : "Cross-asset board"}
            title={isIndonesian ? "Ringkasan pasar" : "Market summary"}
            action={
              <Link
                href="/markets"
                className="group inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                {isIndonesian ? "Buka instrumen" : "Open instruments"}
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            }
          />

          {dashboard.isLoading ? (
            <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="h-24 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : dashboard.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Papan pasar gagal dimuat" : "The market board could not load"}
              description={
                isIndonesian
                  ? "Penyedia harga tidak merespons pada pembaruan ini."
                  : "The price provider did not respond on this refresh."
              }
              action={
                <Button size="sm" variant="outline" onClick={() => dashboard.refetch()}>
                  {isIndonesian ? "Coba lagi" : "Retry"}
                </Button>
              }
            />
          ) : !data?.quotes.length ? (
            <StateBlock
              variant="empty"
              title={isIndonesian ? "Belum ada harga" : "No prices yet"}
              description={
                isIndonesian ? "Menunggu pembaruan pertama dari provider." : "Awaiting the first provider refresh."
              }
            />
          ) : (
            <div className="finlens-stagger grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.quotes.map(quote => {
                const direction = directionOf(quote.changePercent);
                return (
                  <Link
                    key={quote.symbol}
                    href={`/markets?symbol=${encodeURIComponent(quote.symbol)}`}
                    className="panel-sunken group block p-3 transition-colors hover:border-primary/30 hover:bg-accent"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold">{quote.symbol}</p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{quote.name}</p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase",
                          quote.marketState === "REGULAR" ? "bg-bull-muted text-bull" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {quote.marketState === "UNKNOWN" ? (isIndonesian ? "Tunda" : "Delayed") : quote.marketState}
                      </span>
                    </div>
                    <p className="mt-3 font-mono text-base font-semibold tracking-tight tabular">
                      {instrumentValue(quote.price, quote.currency, quote.instrumentType, quote.symbol)}
                    </p>
                    <div className={cn("mt-0.5 flex items-center gap-1.5 text-xs font-medium", directionTextClass[direction])}>
                      <span aria-hidden="true">{directionSymbol[direction]}</span>
                      <span className="tabular">{formatPercent(quote.changePercent, locale)}</span>
                      {quote.rangePercentile !== null && (
                        <span className="ml-auto text-[10px] text-muted-foreground">
                          {isIndonesian ? "52m" : "52w"} {quote.rangePercentile.toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Panel>

        {/* ---------------------------------------------------- FX reference */}
        <Panel className="min-w-0 xl:col-span-4">
          <PanelHeader
            eyebrow={isIndonesian ? "Cuplikan valas" : "FX snapshot"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Globe2 className="size-4 text-primary" aria-hidden="true" />
                {isIndonesian ? "Kurs referensi USD" : "USD reference rates"}
                <InfoTip term="baseCurrency" />
              </span>
            }
          />
          {data?.unavailable?.fx ? (
            <StateBlock
              variant="empty"
              title={isIndonesian ? "Kurs belum tersedia" : "Rates unavailable"}
              description={
                isIndonesian
                  ? "Penyedia kurs tidak merespons pada pembaruan ini."
                  : "The rate provider did not respond on this refresh."
              }
            />
          ) : (
            <div className="p-2">
              <ul className="divide-y divide-border">
                {fxSample.map(([code, rate]) => (
                  <li key={code}>
                    <Link
                      href="/fx"
                      className="flex items-center justify-between rounded-lg px-2 py-2.5 transition-colors hover:bg-accent"
                    >
                      <span className="font-mono text-xs font-semibold">USD / {code}</span>
                      <span className="font-mono text-sm tabular">{formatNumber(rate, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {data?.fx?.source && (
                <p className="px-2 pt-2 text-[10px] text-muted-foreground">
                  {isIndonesian ? "Sumber" : "Source"}: {data.fx.source}
                  {data.fx.updatedAt ? ` · ${formatRelative(data.fx.updatedAt, locale)}` : ""}
                </p>
              )}
              <Button asChild variant="outline" size="sm" className="mt-2 w-full">
                <Link href="/fx">
                  {isIndonesian ? "Buka Lab FX" : "Open FX Lab"}
                  <ChevronRight className="ml-1 size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}
        </Panel>
      </section>

      <section className="grid gap-3 lg:grid-cols-12">
        {/* ----------------------------------------------------------- news */}
        <Panel className="min-w-0 lg:col-span-8">
          <PanelHeader
            eyebrow={isIndonesian ? "Mesin konteks" : "Context engine"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Newspaper className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Berita dengan kaitan pasar" : "News with market linkage"}
              </span>
            }
            action={
              <Link href="/intelligence" className="text-xs font-semibold text-primary hover:underline">
                {isIndonesian ? "Lihat semua" : "View all"}
              </Link>
            }
          />
          {!data?.news.length ? (
            <StateBlock
              variant={dashboard.isLoading ? "loading" : "empty"}
              title={
                dashboard.isLoading
                  ? isIndonesian ? "Memuat berita…" : "Loading news…"
                  : isIndonesian ? "Belum ada berita" : "No news yet"
              }
              description={
                dashboard.isLoading
                  ? undefined
                  : isIndonesian
                    ? "Semua penyedia berita sedang tidak merespons."
                    : "Every news provider is currently unresponsive."
              }
            />
          ) : (
            <ul className="divide-y divide-border px-3">
              {data.news.map(article => (
                <li key={article.url}>
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="group block py-2.5 transition-colors hover:bg-accent/50"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {article.category}
                      </span>
                      <span className={cn("text-[10px] font-semibold", SENTIMENT_CLASS[article.sentiment])}>
                        {article.sentiment}
                      </span>
                      <span className="text-[10px] text-muted-foreground">{article.source}</span>
                      <span className="text-[10px] text-muted-foreground">
                        · {formatRelative(article.publishedAt, locale)}
                      </span>
                      <ExternalLink
                        className="ml-auto size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-1 text-sm font-medium leading-snug">{article.title}</p>
                    {article.linkedSymbols.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {article.linkedSymbols.map(symbol => (
                          <span
                            key={symbol}
                            className="rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                          >
                            {symbol}
                          </span>
                        ))}
                      </div>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* ---------------------------------------------------- how to read */}
        <Panel className="min-w-0 bg-gradient-to-b from-primary/8 to-transparent p-4 lg:col-span-4">
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          <p className="eyebrow mt-3 text-primary">{isIndonesian ? "Cara membaca FinLens" : "How to read FinLens"}</p>
          <h2 className="mt-1.5 text-lg font-bold leading-tight tracking-tight">
            {isIndonesian ? (
              <>
                Bukti dulu.
                <br />
                Sinyal kemudian.
              </>
            ) : (
              <>
                Evidence first.
                <br />
                Signals second.
              </>
            )}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "Setiap label teknikal dihitung dari candle OHLCV yang benar-benar dikembalikan provider. Setiap kartu berita menampilkan penerbit, kategori, instrumen terkait, dan waktu pembaruannya."
              : "Every technical label is computed from OHLCV candles the provider actually returned. Every news card shows its publisher, category, linked instruments, and refresh time."}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "FinLens tidak memberikan rekomendasi investasi personal. Label seperti rezim risiko adalah heuristik transparan dari indikator yang terlihat."
              : "FinLens gives no personalised investment advice. Labels such as risk regime are transparent heuristics over the indicators on screen."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/markets">{isIndonesian ? "Analisis instrumen" : "Analyse an instrument"}</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/screener">{isIndonesian ? "Buka screener" : "Open screener"}</Link>
            </Button>
          </div>
        </Panel>
      </section>

      {/* Coverage note keeps the provider surface visible rather than implied. */}
      {data && (
        <p className="px-1 text-[10px] leading-relaxed text-muted-foreground">
          {isIndonesian ? "Cakupan pembaruan ini" : "Coverage on this refresh"}:{" "}
          {formatCompact(data.quotes.length, locale)} {isIndonesian ? "instrumen" : "instruments"} ·{" "}
          {fxSample.length ? `${Object.keys(fxRates ?? {}).length} ${isIndonesian ? "mata uang" : "currencies"}` : EMPTY} ·{" "}
          {data.news.length} {isIndonesian ? "artikel" : "articles"}
          {data.unavailable?.quotes ? ` · ${data.unavailable.quotes}` : ""}
        </p>
      )}
    </div>
  );
}
