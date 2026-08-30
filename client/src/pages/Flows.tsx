import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock, Stat } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMoney } from "@/hooks/useMoney";
import { directionOf, directionTextClass, EMPTY, formatCompact, formatNumber } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowLeftRight, Blocks, Flame, Gauge, LineChart, Waves } from "lucide-react";
import { useState } from "react";

const nf = (value: number | null | undefined, locale: string, digits = 2) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? EMPTY
    : formatNumber(value, locale, { maximumFractionDigits: digits });

/** Panel-level as-of line: every figure on this page has to carry one. */
const asOf = (value: string | null | undefined, locale: string, isIndonesian: boolean) =>
  value
    ? `${isIndonesian ? "Data per" : "As of"} ${new Date(value).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`
    : isIndonesian
      ? "Waktu data tidak tersedia"
      : "Capture time unavailable";

/** Reader-facing names for the sentiment bands the server returns as enums. */
const CLASSIFICATION: Record<string, { id: string; en: string }> = {
  "extreme-fear": { id: "Sangat takut", en: "Extreme fear" },
  fear: { id: "Takut", en: "Fear" },
  neutral: { id: "Netral", en: "Neutral" },
  greed: { id: "Serakah", en: "Greed" },
  "extreme-greed": { id: "Sangat serakah", en: "Extreme greed" },
  unknown: { id: "Tidak diketahui", en: "Unknown" },
};

const GAUGE_TONE = (score: number | null | undefined) =>
  score === null || score === undefined
    ? "text-muted-foreground"
    : score >= 75
      ? "text-bull"
      : score >= 55
        ? "text-bull/80"
        : score >= 45
          ? "text-warn"
          : score >= 25
            ? "text-bear/80"
            : "text-bear";

/**
 * Market mood, resting liquidity, cross-venue pricing, and narrative rotation.
 *
 * These are the panels where the honest boundary matters most. A depth ladder
 * exists only for crypto, because no free provider publishes an equity order
 * book; a price gap between venues is not a tradeable arbitrage once fees,
 * withdrawal limits, and transfer time are counted; and on-chain transfers are
 * never attributed to a named owner.
 */
export default function Flows() {
  const { isIndonesian, locale } = useLanguage();
  const { money, compactMoney } = useMoney();
  const [pair, setPair] = useState("btcidr");
  const language = isIndonesian ? "id" : "en";

  const cryptoMood = trpc.sentiment.crypto.useQuery(undefined, { retry: false, refetchInterval: 30 * 60_000 });
  const equityMood = trpc.sentiment.equity.useQuery(undefined, { retry: false, refetchInterval: 15 * 60_000 });
  const pairs = trpc.flow.pairs.useQuery(undefined, { staleTime: Infinity });
  const book = trpc.flow.orderBook.useQuery({ pair }, { retry: false, refetchInterval: 60_000 });
  const arbitrage = trpc.flow.arbitrage.useQuery(undefined, { retry: false, refetchInterval: 60_000 });
  const onchain = trpc.onchain.overview.useQuery(undefined, { retry: false, refetchInterval: 5 * 60_000 });
  const rotation = trpc.narrative.rotation.useQuery(undefined, { retry: false, refetchInterval: 30 * 60_000 });

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Sentimen, likuiditas, dan narasi" : "Sentiment, liquidity, and narrative"}
        title={isIndonesian ? "Aliran dana" : "Capital flows"}
        description={
          isIndonesian
            ? "Suasana pasar, kedalaman order book, selisih harga antar-bursa, aktivitas on-chain, dan rotasi narasi. Setiap panel menyebutkan sumbernya dan apa yang tidak bisa dibuktikannya."
            : "Market mood, order-book depth, cross-venue price gaps, on-chain activity, and narrative rotation. Each panel names its source and what it cannot prove."
        }
        // The newest capture across the panels, so the pill describes data the
        // reader can actually see rather than the moment the page mounted.
        updatedAt={
          [
            book.data?.capturedAt,
            arbitrage.data?.capturedAt,
            rotation.data?.capturedAt,
            onchain.data?.stats?.capturedAt,
            equityMood.data?.computedAt,
          ]
            .filter((value): value is string => typeof value === "string")
            .sort()
            .at(-1)
        }
        loading={cryptoMood.isFetching || equityMood.isFetching}
        error={cryptoMood.isError && equityMood.isError && book.isError && arbitrage.isError}
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Sentimen bukan ramalan. Ia menggambarkan suasana pasar saat ini; sebagian pelaku pasar justru memakainya secara kontrarian, yaitu bertindak berlawanan ketika suasana terlalu ekstrem."
          : "Sentiment is not a forecast. It describes the current mood; some participants use it contrarily, acting against the crowd when the mood reaches an extreme."}
      </PlainNote>

      {/* ------------------------------------------------------------ mood */}
      <section className="grid gap-3 lg:grid-cols-2">
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={isIndonesian ? "Indeks pihak ketiga" : "Third-party index"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Flame className="size-4 text-warn" aria-hidden="true" />
                {isIndonesian ? "Fear & Greed kripto" : "Crypto Fear & Greed"}
                <InfoTip term="fearGreed" />
              </span>
            }
          />
          {cryptoMood.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Indeks tidak tersedia" : "Index unavailable"}
              description={isIndonesian ? "Alternative.me tidak merespons pada pembaruan ini." : "Alternative.me did not respond on this refresh."}
              action={
                <Button size="sm" variant="outline" onClick={() => cryptoMood.refetch()}>
                  {isIndonesian ? "Coba lagi" : "Retry"}
                </Button>
              }
            />
          ) : cryptoMood.isLoading ? (
            <div className="p-3">
              <div className="h-28 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : (
            <>
              <div className="flex items-baseline gap-3 p-3">
                <span className={cn("font-mono text-4xl font-semibold tabular", GAUGE_TONE(cryptoMood.data?.current.value))}>
                  {cryptoMood.data?.current.value ?? EMPTY}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold capitalize">{cryptoMood.data?.current.classification}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {cryptoMood.data?.current.recordedAt
                      ? new Date(cryptoMood.data.current.recordedAt).toLocaleDateString(locale)
                      : EMPTY}
                  </p>
                </div>
              </div>
              <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                {cryptoMood.data?.methodology[language]}
              </p>
            </>
          )}
        </Panel>

        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={isIndonesian ? "Dihitung FinLens sendiri" : "Computed by FinLens itself"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Gauge className="size-4 text-info" aria-hidden="true" />
                {isIndonesian ? "Sentimen saham" : "Equity sentiment"}
              </span>
            }
            action={
              equityMood.data ? (
                <span className="text-[11px] text-muted-foreground">
                  {equityMood.data.evaluated} {isIndonesian ? "komponen" : "components"}
                </span>
              ) : undefined
            }
          />
          {equityMood.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Sentimen tidak tersedia" : "Sentiment unavailable"}
              description={isIndonesian ? "Data harga untuk universe tidak lengkap pada pembaruan ini." : "Price data for the universe was incomplete on this refresh."}
            />
          ) : equityMood.isLoading ? (
            <div className="p-3">
              <div className="h-28 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : (
            <>
              <div className="flex items-baseline gap-3 p-3">
                <span className={cn("font-mono text-4xl font-semibold tabular", GAUGE_TONE(equityMood.data?.score))}>
                  {equityMood.data?.score === null || equityMood.data?.score === undefined
                    ? EMPTY
                    : Math.round(equityMood.data.score)}
                </span>
                <p className="text-sm font-semibold capitalize">
                  {CLASSIFICATION[equityMood.data?.classification ?? "unknown"]?.[language] ??
                    equityMood.data?.classification}
                </p>
              </div>
              <ul className="divide-y divide-border px-3">
                {equityMood.data?.components.map(component => (
                  <li key={component.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium">{component.label[language]}</p>
                      <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{component.detail[language]}</p>
                    </div>
                    <span className={cn("shrink-0 font-mono text-xs tabular", GAUGE_TONE(component.score))}>
                      {component.score === null ? EMPTY : Math.round(component.score)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                <span className="mr-1 font-mono">{asOf(equityMood.data?.computedAt, locale, isIndonesian)} ·</span>
                {equityMood.data?.caveat[language]}
              </p>
            </>
          )}
        </Panel>
      </section>

      {/* ------------------------------------------------------ order book */}
      <Panel className="min-w-0">
        <PanelHeader
          eyebrow={isIndonesian ? "Kedalaman pasar yang benar-benar ada" : "The depth that genuinely exists"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <LineChart className="size-4 text-primary" aria-hidden="true" />
              {isIndonesian ? "Order book" : "Order book"}
            </span>
          }
          action={
            <div className="flex flex-wrap gap-1">
              {pairs.data?.map(entry => (
                <button
                  key={entry.pair}
                  type="button"
                  onClick={() => setPair(entry.pair)}
                  aria-pressed={pair === entry.pair}
                  className={cn(
                    "inline-flex min-h-6 items-center rounded-md border border-border px-2 py-1 font-mono text-[10px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pair === entry.pair && "border-primary bg-primary/10 text-primary",
                  )}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          }
        />
        {book.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Order book tidak tersedia" : "Order book unavailable"}
            description={isIndonesian ? "Indodax tidak merespons pada pembaruan ini." : "Indodax did not respond on this refresh."}
          />
        ) : book.isLoading ? (
          <div className="p-3">
            <div className="h-40 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
              <Stat label={isIndonesian ? "Bid terbaik" : "Best bid"} value={money(book.data?.bestBid ?? null, book.data?.currency)} />
              <Stat label={isIndonesian ? "Ask terbaik" : "Best ask"} value={money(book.data?.bestAsk ?? null, book.data?.currency)} />
              <Stat
                label={isIndonesian ? "Spread" : "Spread"}
                value={book.data?.spreadPercent === null || book.data?.spreadPercent === undefined ? EMPTY : `${nf(book.data.spreadPercent, locale, 3)}%`}
              />
              <Stat
                label={isIndonesian ? "Imbalance bid" : "Bid imbalance"}
                value={book.data?.imbalancePercent === null || book.data?.imbalancePercent === undefined ? EMPTY : `${nf(book.data.imbalancePercent, locale, 1)}%`}
                direction={directionOf((book.data?.imbalancePercent ?? 50) - 50)}
              />
            </div>
            <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
              {(["bids", "asks"] as const).map(side => (
                <div key={side}>
                  <h3 className={cn("eyebrow mb-1.5", side === "bids" ? "text-bull" : "text-bear")}>
                    {side === "bids"
                      ? isIndonesian ? "Order beli terbesar" : "Largest resting bids"
                      : isIndonesian ? "Order jual terbesar" : "Largest resting asks"}
                  </h3>
                  <ul className="space-y-1">
                    {(side === "bids" ? book.data?.largestBids : book.data?.largestAsks)?.slice(0, 5).map((level, index) => (
                      <li key={index} className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular">
                        <span className={side === "bids" ? "text-bull" : "text-bear"}>
                          {money(level.price, book.data?.currency)}
                        </span>
                        <span className="text-muted-foreground">{nf(level.quantity, locale, 4)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
              <span className="mr-1 font-mono">{asOf(book.data?.capturedAt, locale, isIndonesian)} ·</span>
              {isIndonesian
                ? "Ini kedalaman nyata dari Indodax, bukan perkiraan. Tidak ada penyedia gratis yang mempublikasikan order book saham, jadi FinLens tidak menampilkan depth of market untuk saham sama sekali daripada memperkirakannya."
                : "This is genuine depth from Indodax, not an estimate. No free provider publishes an equity order book, so FinLens shows no depth of market for equities at all rather than approximating one."}
            </p>
          </>
        )}
      </Panel>

      {/* -------------------------------------------------------- arbitrage */}
      <Panel className="min-w-0">
        <PanelHeader
          eyebrow={isIndonesian ? "Selisih harga antar-bursa" : "Cross-venue price gaps"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeftRight className="size-4 text-info" aria-hidden="true" />
              {isIndonesian ? "Selisih lokal dan global" : "Local versus global pricing"}
            </span>
          }
        />
        {arbitrage.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Perbandingan tidak tersedia" : "Comparison unavailable"}
            description={isIndonesian ? "Perbandingan ini memerlukan kurs USD/IDR dan harga global yang keduanya tersedia." : "The comparison needs both a USD/IDR rate and a global price to be available."}
          />
        ) : arbitrage.isLoading ? (
          <div className="p-3">
            <div className="h-32 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="border-b border-border bg-surface-sunken text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="p-2.5">{isIndonesian ? "Pasangan" : "Pair"}</th>
                  <th scope="col" className="p-2.5 text-right">{isIndonesian ? "Harga lokal" : "Local price"}</th>
                  <th scope="col" className="p-2.5 text-right">{isIndonesian ? "Global (USD)" : "Global (USD)"}</th>
                  <th scope="col" className="p-2.5 text-right">{isIndonesian ? "Global (IDR)" : "Global (IDR)"}</th>
                  <th scope="col" className="p-2.5 text-right">{isIndonesian ? "Selisih" : "Gap"}</th>
                </tr>
              </thead>
              <tbody>
                {arbitrage.data?.rows?.map(row => (
                  <tr key={row.pair} className="border-b border-border/60 last:border-0">
                    <td className="p-2.5 font-mono">{row.label}</td>
                    <td className="p-2.5 text-right font-mono tabular">{money(row.localPrice, "IDR")}</td>
                    <td className="p-2.5 text-right font-mono tabular">{money(row.globalPriceUsd, "USD")}</td>
                    <td className="p-2.5 text-right font-mono tabular">{money(row.globalPriceIdr, "IDR")}</td>
                    <td className={cn("p-2.5 text-right font-mono tabular", directionTextClass[directionOf(row.premiumPercent ?? null)])}>
                      {row.premiumPercent === null ? EMPTY : `${nf(row.premiumPercent, locale)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2.5 border-t border-warn/20 bg-warn-muted px-3 py-2.5">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden="true" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <span className="mr-1 font-mono">{asOf(arbitrage.data?.capturedAt, locale, isIndonesian)} ·</span>
            {arbitrage.data?.caveat[language] ??
              (isIndonesian
                ? "Selisih ini bukan peluang arbitrase yang bisa langsung dieksekusi. Biaya perdagangan, spread, biaya penarikan, waktu transfer antar-bursa, dan batas penarikan harian semuanya memakan selisih tersebut, dan sebagian besar selisih kecil hilang seluruhnya setelah biaya."
                : "These gaps are not directly executable arbitrage. Trading fees, spread, withdrawal fees, transfer time between venues, and daily withdrawal limits all consume the gap, and most small gaps disappear entirely after costs.")}
          </p>
        </div>
      </Panel>

      {/* ---------------------------------------------------------- on-chain */}
      <section className="grid gap-3 lg:grid-cols-2">
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={isIndonesian ? "Aktivitas jaringan Bitcoin" : "Bitcoin network activity"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Blocks className="size-4 text-primary" aria-hidden="true" />
                {isIndonesian ? "On-chain" : "On-chain"}
              </span>
            }
          />
          {onchain.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Data on-chain tidak tersedia" : "On-chain data unavailable"}
              description={isIndonesian ? "Blockchain.com tidak merespons pada pembaruan ini." : "Blockchain.com did not respond on this refresh."}
            />
          ) : onchain.isLoading ? (
            <div className="p-3">
              <div className="h-32 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 p-3">
                <Stat
                  label={isIndonesian ? "Transaksi 24 jam" : "Transactions, 24h"}
                  value={onchain.data?.stats?.transactionsLast24h === null || onchain.data?.stats?.transactionsLast24h === undefined ? EMPTY : formatCompact(onchain.data.stats.transactionsLast24h, locale)}
                />
                <Stat
                  label={isIndonesian ? "Hash rate" : "Hash rate"}
                  value={onchain.data?.stats?.hashRate === null || onchain.data?.stats?.hashRate === undefined ? EMPTY : formatCompact(onchain.data.stats.hashRate, locale)}
                />
              </div>
              <ul className="divide-y divide-border px-3">
                {onchain.data?.whales?.transfers?.slice(0, 6).map(transfer => (
                  <li key={transfer.hash} className="flex items-center justify-between gap-2 py-2 text-[11px]">
                    <span className="font-mono text-muted-foreground">
                      {new Date(transfer.seenAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span className="font-mono tabular">{nf(transfer.valueBtc, locale, 2)} BTC</span>
                    <span className="font-mono tabular text-muted-foreground">
                      {transfer.valueUsd === null ? EMPTY : compactMoney(transfer.valueUsd, "USD")}
                    </span>
                    {transfer.looksLikeConsolidation && (
                      <span className="shrink-0 rounded bg-muted px-1 py-px text-[9px] uppercase text-muted-foreground">
                        {isIndonesian ? "konsolidasi" : "consolidation"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                {onchain.data?.whales?.caveat[language] ??
                  (isIndonesian
                    ? "Transfer besar tidak pernah dikaitkan dengan pemilik tertentu. Sebagian besar hanyalah perpindahan internal bursa, bukan pembelian atau penjualan."
                    : "Large transfers are never attributed to a named owner. Most are internal exchange movements rather than a purchase or a sale.")}
              </p>
            </>
          )}
        </Panel>

        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={isIndonesian ? "Ke mana perhatian bergerak" : "Where attention is moving"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <Waves className="size-4 text-warn" aria-hidden="true" />
                {isIndonesian ? "Rotasi narasi" : "Narrative rotation"}
              </span>
            }
          />
          {rotation.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Rotasi tidak tersedia" : "Rotation unavailable"}
              description={isIndonesian ? "CoinGecko tidak merespons pada pembaruan ini." : "CoinGecko did not respond on this refresh."}
            />
          ) : rotation.isLoading ? (
            <div className="p-3">
              <div className="h-32 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : (
            <>
              <div className="grid gap-3 p-3 sm:grid-cols-2">
                {([
                  ["gaining", isIndonesian ? "Menguat" : "Gaining", "text-bull"],
                  ["fading", isIndonesian ? "Melemah" : "Fading", "text-bear"],
                ] as const).map(([key, label, tone]) => (
                  <div key={key}>
                    <h3 className={cn("eyebrow mb-1.5", tone)}>{label}</h3>
                    <ul className="space-y-1">
                      {rotation.data?.[key]?.slice(0, 5).map(category => (
                        <li key={category.id} className="flex items-baseline justify-between gap-2 text-[11px]">
                          <span className="min-w-0 truncate">{category.name}</span>
                          <span className={cn("shrink-0 font-mono tabular", tone)}>
                            {category.marketCapChange24h === null ? EMPTY : `${nf(category.marketCapChange24h, locale, 1)}%`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                <span className="mr-1 font-mono">{asOf(rotation.data?.capturedAt, locale, isIndonesian)} ·</span>
                {rotation.data?.caveat[language]}
              </p>
            </>
          )}
        </Panel>
      </section>
    </div>
  );
}
