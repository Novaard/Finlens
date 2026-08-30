import { MarketProfileDialog } from "@/components/MarketProfileDialog";
import { Panel, PanelHeader, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMarketProfile } from "@/contexts/MarketProfileContext";
import { directionOf, directionSymbol, directionTextClass, EMPTY, formatNumber, formatPercent } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CircleDot, Clock, Globe2, Settings2 } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

const SESSION_STYLE: Record<string, string> = {
  open: "bg-bull-muted text-bull",
  closed: "bg-muted text-muted-foreground",
  weekend: "bg-muted text-muted-foreground",
};

/**
 * The reader's own market board.
 *
 * Home market first, then whatever else they follow. Index levels are shown as
 * plain numbers — an index is not an amount of money, so it is never restated
 * in the display currency.
 */
export function YourMarketsPanel() {
  const { isIndonesian, locale } = useLanguage();
  const { ordered, home, configured } = useMarketProfile();
  const [, setLocation] = useLocation();
  const [editing, setEditing] = useState(false);
  const language = isIndonesian ? "id" : "en";

  const snapshot = trpc.profile.markets.useQuery(
    { codes: ordered },
    { enabled: ordered.length > 0, refetchInterval: 3 * 60_000 },
  );

  const sessionLabel = (state: string) =>
    state === "open"
      ? isIndonesian ? "Buka" : "Open"
      : state === "weekend"
        ? isIndonesian ? "Akhir pekan" : "Weekend"
        : isIndonesian ? "Tutup" : "Closed";

  return (
    <>
      <Panel className="min-w-0">
        <PanelHeader
          eyebrow={isIndonesian ? "Berdasarkan profil Anda" : "From your profile"}
          title={
            <span className="inline-flex items-center gap-1.5">
              <Globe2 className="size-4 text-primary" aria-hidden="true" />
              {isIndonesian ? "Pasar Anda" : "Your markets"}
            </span>
          }
          action={
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} className="h-7 gap-1.5 text-[11px]">
              <Settings2 className="size-3.5" aria-hidden="true" />
              {isIndonesian ? "Ubah" : "Edit"}
            </Button>
          }
        />

        {!configured || !ordered.length ? (
          <StateBlock
            variant="empty"
            title={isIndonesian ? "Belum ada pasar yang dipilih" : "No markets chosen yet"}
            description={
              isIndonesian
                ? "Pilih negara Anda dan pasar lain yang ingin dipantau agar FinLens menyesuaikan acuan, mata uang, dan jam bursa."
                : "Choose your country and the other markets you follow, so FinLens can align the benchmark, currency, and exchange hours."
            }
            action={
              <Button size="sm" onClick={() => setEditing(true)}>
                {isIndonesian ? "Atur pasar" : "Set markets"}
              </Button>
            }
          />
        ) : snapshot.isLoading ? (
          <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {ordered.map(code => (
              <div key={code} className="h-24 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : snapshot.isError ? (
          <StateBlock
            variant="error"
            title={isIndonesian ? "Papan pasar gagal dimuat" : "Your market board could not load"}
            description={
              isIndonesian
                ? "Penyedia indeks tidak merespons pada pembaruan ini."
                : "The index provider did not respond on this refresh."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => snapshot.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        ) : (
          <div className="finlens-stagger grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.data?.markets.map(entry => {
              const change = entry.benchmark?.changePercent ?? null;
              const direction = directionOf(change);
              const isHome = entry.market.code === home;
              const clickable = entry.benchmark?.symbol && entry.benchmark.price !== null;
              return (
                <div
                  key={entry.market.code}
                  className={cn(
                    "panel-sunken group p-3 transition-colors",
                    isHome && "border-primary/30",
                    clickable && "cursor-pointer hover:border-primary/30 hover:bg-accent",
                  )}
                  onClick={() =>
                    clickable && setLocation(`/markets?symbol=${encodeURIComponent(entry.benchmark!.symbol)}`)
                  }
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onKeyDown={event => {
                    if (clickable && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setLocation(`/markets?symbol=${encodeURIComponent(entry.benchmark!.symbol)}`);
                    }
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-semibold">
                        {entry.market.name[language]}
                        {isHome && (
                          <span className="rounded bg-primary/15 px-1 py-px text-[9px] font-semibold uppercase text-primary">
                            {isIndonesian ? "Asal" : "Home"}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {entry.benchmark?.label ?? entry.market.exchange}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase",
                        SESSION_STYLE[entry.session.state] ?? "bg-muted text-muted-foreground",
                      )}
                    >
                      {sessionLabel(entry.session.state)}
                    </span>
                  </div>

                  {entry.benchmark?.price !== null && entry.benchmark ? (
                    <>
                      <p className="mt-3 font-mono text-base font-semibold tracking-tight tabular">
                        {formatNumber(entry.benchmark.price, locale)}
                      </p>
                      <div className={cn("mt-0.5 flex items-center gap-1.5 text-xs font-medium", directionTextClass[direction])}>
                        <span aria-hidden="true">{directionSymbol[direction]}</span>
                        <span className="tabular">{change === null ? EMPTY : formatPercent(change, locale)}</span>
                        <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Clock className="size-3" aria-hidden="true" />
                          {entry.session.localTime}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                      {entry.benchmark?.unavailable ??
                        entry.notes[0] ??
                        (isIndonesian ? "Indeks tidak tersedia" : "Index unavailable")}
                    </p>
                  )}

                  <p className="mt-2 flex items-center gap-1 border-t border-border pt-2 text-[10px] text-muted-foreground">
                    <CircleDot className="size-2.5" aria-hidden="true" />
                    {entry.market.currency}
                    {entry.usdRate !== null && entry.market.currency !== "USD" && (
                      <span className="tabular">
                        {" "}
                        · 1 USD = {formatNumber(entry.usdRate, locale, { maximumFractionDigits: 2 })}
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {snapshot.data && (
          <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "Level indeks ditampilkan apa adanya dan tidak dikonversi — indeks bukan jumlah uang. Status sesi memakai jam bursa normal; FinLens tidak punya kalender hari libur gratis."
              : "Index levels are shown as they are, never converted — an index is not an amount of money. Session status uses normal exchange hours; FinLens has no free public-holiday calendar."}
          </p>
        )}
      </Panel>

      <MarketProfileDialog open={editing} onOpenChange={setEditing} />
    </>
  );
}
