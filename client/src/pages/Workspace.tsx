import { SignInDialog } from "@/components/SignInDialog";
import { InfoTip } from "@/components/InfoTip";
import { PageHeader, Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import {
  directionOf,
  directionTextClass,
  EMPTY,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRelative,
} from "@/lib/format";
import { useMoney } from "@/hooks/useMoney";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BellRing, Bookmark, CirclePlus, Trash2, WalletCards } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function Workspace() {
  const { user } = useAuth();
  const { locale, isIndonesian } = useLanguage();
  const { money } = useMoney();

  const watchlist = trpc.watchlist.list.useQuery(undefined, { enabled: Boolean(user) });
  const overview = trpc.portfolio.overview.useQuery(undefined, { enabled: Boolean(user), refetchInterval: 60_000 });
  const alerts = trpc.alerts.list.useQuery(undefined, { enabled: Boolean(user) });

  const addWatchlist = trpc.watchlist.add.useMutation({ onSuccess: () => watchlist.refetch() });
  const removeWatchlist = trpc.watchlist.remove.useMutation({ onSuccess: () => watchlist.refetch() });
  const addAlert = trpc.alerts.add.useMutation({ onSuccess: () => alerts.refetch() });
  const addPosition = trpc.portfolio.add.useMutation({ onSuccess: () => overview.refetch() });

  const [signInOpen, setSignInOpen] = useState(false);
  const [watchSymbol, setWatchSymbol] = useState("");
  const [alertSymbol, setAlertSymbol] = useState("");
  const [threshold, setThreshold] = useState("");
  const [positionSymbol, setPositionSymbol] = useState("");
  const [quantity, setQuantity] = useState("");
  const [costBasis, setCostBasis] = useState("");

  if (!user) {
    return (
      <div className="finlens-enter mx-auto flex min-h-[65vh] max-w-xl items-center">
        <Panel className="w-full p-6 text-center">
          <WalletCards className="mx-auto size-7 text-primary" aria-hidden="true" />
          <p className="eyebrow mt-4 text-primary">{isIndonesian ? "Workspace personal" : "Personal workspace"}</p>
          <h1 className="mt-1.5 text-xl font-bold">
            {isIndonesian ? "Simpan konteks pasar Anda." : "Save your market context."}
          </h1>
          <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "Masuk untuk membuat watchlist pribadi, mencatat posisi, dan mengatur alert harga berbasis aturan. FinLens tidak pernah menyimpulkan atau membuat kepemilikan atas nama Anda."
              : "Sign in to build a private watchlist, record positions, and set rule-based price alerts. FinLens never infers or creates holdings on your behalf."}
          </p>
          <Button onClick={() => setSignInOpen(true)} className="mt-5">
            {isIndonesian ? "Masuk ke workspace" : "Sign in to your workspace"}
          </Button>
        </Panel>
        <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />
      </div>
    );
  }

  const submitWatch = () => {
    const symbol = watchSymbol.trim().toUpperCase();
    if (!symbol) return;
    addWatchlist.mutate(
      { symbol, assetClass: "equity" },
      {
        onSuccess: () => {
          setWatchSymbol("");
          toast.success(isIndonesian ? `${symbol} ditambahkan` : `${symbol} added`);
        },
        onError: error => toast.error(error.message),
      },
    );
  };

  const submitAlert = () => {
    const symbol = alertSymbol.trim().toUpperCase();
    if (!symbol || !threshold.trim()) return;
    addAlert.mutate(
      { symbol, direction: "above", threshold: threshold.trim() },
      {
        onSuccess: () => {
          setAlertSymbol("");
          setThreshold("");
          toast.success(isIndonesian ? "Alert tersimpan" : "Alert saved");
        },
        onError: error => toast.error(error.message),
      },
    );
  };

  const submitPosition = () => {
    const symbol = positionSymbol.trim().toUpperCase();
    if (!symbol || !quantity.trim() || !costBasis.trim()) return;
    addPosition.mutate(
      {
        symbol,
        assetClass: "equity",
        quantity: quantity.trim(),
        costBasis: costBasis.trim(),
        // The currency is resolved server-side from the instrument's quote.
        // Sending "USD" here recorded every IDR position as dollars.
        openedAt: new Date(),
      },
      {
        onSuccess: () => {
          setPositionSymbol("");
          setQuantity("");
          setCostBasis("");
          toast.success(isIndonesian ? "Posisi tercatat" : "Position recorded");
        },
        onError: error => toast.error(error.message),
      },
    );
  };

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Alat pemantauan privat" : "Private monitoring tools"}
        title={isIndonesian ? "Workspace saya" : "My workspace"}
        description={
          isIndonesian
            ? "Simbol pilihan Anda, posisi yang Anda catat sendiri, dan ambang alert berbasis aturan."
            : "Your chosen symbols, positions you record yourself, and rule-based alert thresholds."
        }
        updatedAt={overview.data?.refreshedAt}
        loading={overview.isFetching}
        error={overview.isError}
      />

      <section className="grid gap-3 lg:grid-cols-2">
        {/* -------------------------------------------------------- watchlist */}
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow="Watchlist"
            title={
              <span className="inline-flex items-center gap-1.5">
                <Bookmark className="size-4 text-warn" aria-hidden="true" />
                {isIndonesian ? "Instrumen yang dipantau" : "Tracked instruments"}
              </span>
            }
          />
          <div className="space-y-3 p-3">
            <div className="flex gap-2">
              <Input
                value={watchSymbol}
                onChange={event => setWatchSymbol(event.target.value)}
                onKeyDown={event => event.key === "Enter" && submitWatch()}
                placeholder={isIndonesian ? "Tambah simbol, misal BBCA.JK" : "Add a symbol, e.g. BBCA.JK"}
                aria-label={isIndonesian ? "Simbol watchlist" : "Watchlist symbol"}
                className="h-9 font-mono text-xs"
              />
              <Button onClick={submitWatch} size="icon" className="size-9 shrink-0" disabled={addWatchlist.isPending}>
                <CirclePlus className="size-4" aria-hidden="true" />
                <span className="sr-only">{isIndonesian ? "Tambah" : "Add"}</span>
              </Button>
            </div>
            {watchlist.isError ? (
              <StateBlock
                variant="error"
                title={isIndonesian ? "Watchlist gagal dimuat" : "Watchlist could not load"}
                description={
                  isIndonesian
                    ? "Data tersimpan Anda tidak hilang — permintaan ini yang gagal. Coba muat ulang."
                    : "Your saved records are not lost — this request failed. Try loading them again."
                }
                action={
                  <Button size="sm" variant="outline" onClick={() => watchlist.refetch()}>
                    {isIndonesian ? "Muat ulang" : "Reload"}
                  </Button>
                }
              />
            ) : watchlist.data?.length ? (
              <ul className="space-y-1.5">
                {watchlist.data.map(item => (
                  <li key={item.id} className="panel-sunken flex items-center justify-between gap-2 px-3 py-2">
                    <span className="font-mono text-xs font-semibold">{item.symbol}</span>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {item.assetClass}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeWatchlist.mutate({ symbol: item.symbol })}
                        className="text-muted-foreground transition-colors hover:text-destructive"
                        aria-label={isIndonesian ? `Hapus ${item.symbol}` : `Remove ${item.symbol}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Watchlist masih kosong" : "Your watchlist is empty"}
                description={
                  isIndonesian
                    ? "Tambahkan simbol di atas, atau simpan dari halaman Instrumen."
                    : "Add a symbol above, or save one from the Instruments page."
                }
              />
            )}
          </div>
        </Panel>

        {/* ----------------------------------------------------------- alerts */}
        <Panel className="min-w-0">
          <PanelHeader
            eyebrow={isIndonesian ? "Alert harga" : "Price alerts"}
            title={
              <span className="inline-flex items-center gap-1.5">
                <BellRing className="size-4 text-bear" aria-hidden="true" />
                {isIndonesian ? "Ambang berbasis aturan" : "Rule-based thresholds"}
              </span>
            }
          />
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input
                value={alertSymbol}
                onChange={event => setAlertSymbol(event.target.value)}
                placeholder={isIndonesian ? "Simbol" : "Symbol"}
                aria-label={isIndonesian ? "Simbol alert" : "Alert symbol"}
                className="h-9 font-mono text-xs"
              />
              <Input
                value={threshold}
                onChange={event => setThreshold(event.target.value)}
                placeholder={isIndonesian ? "Harga" : "Price"}
                inputMode="decimal"
                aria-label={isIndonesian ? "Ambang harga" : "Price threshold"}
                className="h-9 font-mono text-xs tabular"
              />
              <Button onClick={submitAlert} size="sm" className="h-9 shrink-0" disabled={addAlert.isPending}>
                {isIndonesian ? "Tambah" : "Add"}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {isIndonesian
                ? "Alert membandingkan data provider terbaru dengan ambang yang dipilih. Alert aktif setelah refresh terjadwal produksi dikonfigurasi."
                : "Alerts compare fresh provider data against the chosen threshold. They fire once the production scheduled refresh is configured."}
            </p>
            {alerts.isError ? (
              <StateBlock
                variant="error"
                title={isIndonesian ? "Alert gagal dimuat" : "Alerts could not load"}
                description={
                  isIndonesian
                    ? "Data tersimpan Anda tidak hilang — permintaan ini yang gagal. Coba muat ulang."
                    : "Your saved records are not lost — this request failed. Try loading them again."
                }
                action={
                  <Button size="sm" variant="outline" onClick={() => alerts.refetch()}>
                    {isIndonesian ? "Muat ulang" : "Reload"}
                  </Button>
                }
              />
            ) : alerts.data?.length ? (
              <ul className="space-y-1.5">
                {alerts.data.map(alert => (
                  <li key={alert.id} className="panel-sunken flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-mono text-xs font-semibold">{alert.symbol}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {isIndonesian ? "Picu saat" : "Trigger"} {alert.direction} {alert.threshold}
                      </p>
                    </div>
                    <span className="rounded bg-bull-muted px-1.5 py-0.5 text-[10px] font-semibold text-bull">
                      {isIndonesian ? "Aktif" : "Active"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <StateBlock
                variant="empty"
                title={isIndonesian ? "Belum ada alert" : "No alerts yet"}
                description={
                  isIndonesian ? "Tambahkan simbol dan harga di atas." : "Add a symbol and a price above."
                }
              />
            )}
          </div>
        </Panel>
      </section>

      {/* ------------------------------------------------------------ portfolio */}
      <Panel className="min-w-0 overflow-hidden">
        <PanelHeader
          eyebrow={isIndonesian ? "Pelacak portofolio" : "Portfolio tracker"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <WalletCards className="size-4 text-info" aria-hidden="true" />
              {isIndonesian ? "Posisi & P&L live" : "Positions & live P&L"}
              <InfoTip term="unrealizedPnl" />
            </span>
          }
          action={
            <div className="flex flex-wrap gap-2">
              <Input
                value={positionSymbol}
                onChange={event => setPositionSymbol(event.target.value)}
                placeholder={isIndonesian ? "Simbol" : "Symbol"}
                aria-label={isIndonesian ? "Simbol posisi" : "Position symbol"}
                className="h-8 w-24 font-mono text-xs"
              />
              <Input
                value={quantity}
                onChange={event => setQuantity(event.target.value)}
                placeholder={isIndonesian ? "Jml" : "Qty"}
                inputMode="decimal"
                aria-label={isIndonesian ? "Jumlah" : "Quantity"}
                className="h-8 w-20 font-mono text-xs tabular"
              />
              <Input
                value={costBasis}
                onChange={event => setCostBasis(event.target.value)}
                placeholder={isIndonesian ? "Harga beli" : "Cost"}
                inputMode="decimal"
                aria-label={isIndonesian ? "Harga perolehan" : "Cost basis"}
                className="h-8 w-24 font-mono text-xs tabular"
              />
              <Button onClick={submitPosition} size="sm" className="h-8" disabled={addPosition.isPending}>
                {isIndonesian ? "Catat" : "Record"}
              </Button>
            </div>
          }
        />
        {overview.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Portofolio gagal dimuat" : "Portfolio could not load"}
            description={
              isIndonesian
                ? "Posisi tersimpan Anda tidak hilang — permintaan ini yang gagal. Coba muat ulang."
                : "Your saved positions are not lost — this request failed. Try loading them again."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => overview.refetch()}>
                {isIndonesian ? "Muat ulang" : "Reload"}
              </Button>
            }
          />
        ) : overview.data?.positions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-border bg-surface-sunken text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="p-2.5">
                    {isIndonesian ? "Instrumen" : "Instrument"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    {isIndonesian ? "Jumlah" : "Quantity"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      {isIndonesian ? "Harga perolehan" : "Cost basis"}
                      <InfoTip term="costBasis" />
                    </span>
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    {isIndonesian ? "Harga live" : "Live price"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    {isIndonesian ? "Nilai pasar" : "Market value"}
                  </th>
                  <th scope="col" className="p-2.5 text-right">
                    {isIndonesian ? "P&L belum terealisasi" : "Unrealised P&L"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.data.positions.map(position => {
                  const direction = directionOf(position.unrealizedPnl);
                  return (
                    <tr key={position.id} className="border-b border-border/60 last:border-0">
                      <td className="p-2.5">
                        <p className="font-mono text-xs font-semibold">{position.symbol}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {position.quote
                            ? `Yahoo Finance · ${formatRelative(position.quote.updatedAt, locale)}`
                            : isIndonesian ? "Kutipan tidak tersedia" : "Quote unavailable"}
                        </p>
                      </td>
                      <td className="p-2.5 text-right font-mono tabular text-muted-foreground">{position.quantity}</td>
                      <td className="p-2.5 text-right font-mono tabular text-muted-foreground">
                        {money(Number(position.costBasis), position.currency)}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular text-muted-foreground">
                        {position.quote ? money(position.quote.price, position.quote.currency) : EMPTY}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular font-semibold">
                        {money(position.marketValue, position.valueCurrency)}
                      </td>
                      <td className={cn("p-2.5 text-right font-mono tabular font-semibold", directionTextClass[direction])}>
                        {position.unrealizedPnl === null ? (
                          EMPTY
                        ) : (
                          <>
                            {money(position.unrealizedPnl, position.valueCurrency)}
                            <span className="ml-1 text-[10px]">
                              ({formatPercent(position.unrealizedPnlPercent, locale)})
                            </span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <StateBlock
            variant="empty"
            title={isIndonesian ? "Belum ada posisi tercatat" : "No positions recorded"}
            description={
              isIndonesian
                ? "Catat simbol, jumlah, dan harga perolehan untuk menghitung nilai pasar dan P&L dari kutipan provider."
                : "Record a symbol, quantity, and cost basis to compute market value and P&L from provider quotes."
            }
          />
        )}
      </Panel>

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        {isIndonesian
          ? "Nilai P&L dihitung dalam mata uang asli tiap instrumen dan belum memperhitungkan biaya transaksi, pajak, maupun aksi korporasi."
          : "P&L is computed in each instrument's own currency and excludes transaction costs, tax, and corporate actions."}
        {" "}
        {formatNumber(overview.data?.positions.length ?? 0, locale, { maximumFractionDigits: 0 })}{" "}
        {isIndonesian ? "posisi tercatat." : "positions recorded."}
      </p>
    </div>
  );
}
