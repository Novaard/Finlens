import { InfoTip } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatCompact, formatNumber } from "@/lib/format";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { BarChart3, Info } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

/** Ratios arrive as fractions from the provider and are shown as percentages. */
// The server normalises every percentage at the provider boundary, so these
// arrive in percent units already and must not be scaled again here.
const asPercent = (value: number | null, locale: string) =>
  value === null ? EMPTY : `${formatNumber(value, locale, { maximumFractionDigits: 1 })}%`;

export default function Peers() {
  const { locale, isIndonesian } = useLanguage();
  const { compactMoney } = useMoney();
  const [draft, setDraft] = useState("AAPL, MSFT, NVDA");
  const [symbols, setSymbols] = useState(["AAPL", "MSFT", "NVDA"]);

  const input = useMemo(() => ({ symbols }), [symbols]);
  const comparison = trpc.market.peerComparison.useQuery(input, { refetchInterval: 12 * 60 * 60_000, retry: false });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = Array.from(
      new Set(
        draft
          .split(",")
          .map(symbol => symbol.trim().toUpperCase())
          .filter(Boolean),
      ),
    ).slice(0, 5);
    if (next.length >= 2) setSymbols(next);
  };

  const peers = comparison.data?.peers ?? [];

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Universe peer pilihan Anda" : "Your chosen peer universe"}
        title={isIndonesian ? "Bandingkan peer" : "Peer compare"}
        description={
          isIndonesian
            ? "Bandingkan hingga lima simbol. FinLens tidak mengasumsikan siapa peer suatu emiten — Anda yang memilih pembandingnya."
            : "Compare up to five symbols. FinLens does not assume who a company's peers are — you choose the comparison set."
        }
        updatedAt={comparison.data?.updatedAt}
        loading={comparison.isFetching}
        error={comparison.isError}
      />

      <Panel className="p-3">
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={draft}
            onChange={event => setDraft(event.target.value)}
            aria-label={isIndonesian ? "Simbol peer dipisahkan koma" : "Comma-separated peer symbols"}
            placeholder="AAPL, MSFT, NVDA"
            className="h-9 font-mono text-xs"
          />
          <Button type="submit" size="sm" className="shrink-0">
            {isIndonesian ? "Bandingkan" : "Compare"}
          </Button>
        </form>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          {isIndonesian
            ? "Dua sampai lima simbol, dipisahkan koma. Hanya data yang benar-benar dikembalikan penyedia yang ditampilkan — sel kosong berarti tidak tersedia, bukan nol."
            : "Two to five symbols, comma separated. Only data the provider actually returned is shown — an empty cell means unavailable, not zero."}
        </p>
      </Panel>

      <Panel className="min-w-0 overflow-hidden">
        <PanelHeader
          eyebrow={isIndonesian ? "Metrik pembanding" : "Comparable metrics"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 className="size-4 text-info" aria-hidden="true" />
              {isIndonesian ? "Snapshot berbasis penyedia" : "Provider-backed snapshot"}
            </span>
          }
        />
        {comparison.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Perbandingan gagal dimuat" : "The comparison could not load"}
            description={
              isIndonesian
                ? "Perbandingan peer memerlukan kunci Alpha Vantage, dan free tier membatasi jumlah permintaan per menit."
                : "Peer comparison needs an Alpha Vantage key, and the free tier limits requests per minute."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => comparison.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        ) : comparison.isLoading ? (
          <div className="p-3">
            <div className="h-48 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : !peers.length ? (
          <StateBlock
            variant="empty"
            title={isIndonesian ? "Belum ada snapshot peer" : "No peer snapshot"}
            description={
              isIndonesian
                ? "Penyedia tidak mengembalikan data untuk simbol yang dipilih."
                : "The provider returned no data for the selected symbols."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-border bg-surface-sunken text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="p-2.5">
                    {isIndonesian ? "Perusahaan" : "Company"}
                  </th>
                  <th scope="col" className="p-2.5">
                    {isIndonesian ? "Sektor / industri" : "Sector / industry"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      {isIndonesian ? "Kap. pasar" : "Market cap"}
                      <InfoTip term="marketCap" />
                    </span>
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      P/E
                      <InfoTip term="peRatio" />
                    </span>
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      {isIndonesian ? "Margin" : "Margin"}
                      <InfoTip term="profitMargin" />
                    </span>
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      ROE
                      <InfoTip term="returnOnEquity" />
                    </span>
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    {isIndonesian ? "Pertumbuhan" : "Growth"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      Beta
                      <InfoTip term="beta" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {peers.map(peer => (
                  <tr key={peer.symbol} className="border-b border-border/60 last:border-0">
                    <td className="p-2.5">
                      <p className="font-mono text-xs font-semibold">{peer.symbol}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{peer.name}</p>
                    </td>
                    <td className="p-2.5 text-[11px] text-muted-foreground">
                      {peer.sector ?? EMPTY}
                      {peer.industry ? <span className="block">{peer.industry}</span> : null}
                    </td>
                    <td className="p-2.5 text-right font-mono tabular">{compactMoney(peer.marketCap, peer.currency ?? "USD")}</td>
                    <td className="p-2.5 text-right font-mono tabular">{formatNumber(peer.pe, locale)}</td>
                    <td className="p-2.5 text-right font-mono tabular">{asPercent(peer.profitMargin, locale)}</td>
                    <td className="p-2.5 text-right font-mono tabular">{asPercent(peer.returnOnEquity, locale)}</td>
                    <td className="p-2.5 text-right font-mono tabular">{asPercent(peer.revenueGrowthYoY, locale)}</td>
                    <td className="p-2.5 text-right font-mono tabular">{formatNumber(peer.beta, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="border-warn/20 bg-warn-muted p-3">
        <div className="flex gap-2.5">
          <Info className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "P/E, margin, ROE, dan pertumbuhan tidak dapat dibandingkan begitu saja lintas industri. Samakan dulu mata uang, periode fiskal, struktur modal, dan model bisnis sebelum menafsirkan selisihnya."
              : "P/E, margin, ROE, and growth cannot be compared mechanically across industries. Align currency, fiscal period, capital structure, and business model before reading anything into the differences."}
          </p>
        </div>
      </Panel>
    </div>
  );
}
