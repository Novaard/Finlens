import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMarketProfile, type MarketCatalogueEntry } from "@/contexts/MarketProfileContext";
import { cn } from "@/lib/utils";
import { Check, Globe2, Home, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const REGION_LABEL: Record<string, { id: string; en: string }> = {
  "asia-pacific": { id: "Asia-Pasifik", en: "Asia-Pacific" },
  europe: { id: "Eropa", en: "Europe" },
  americas: { id: "Amerika", en: "Americas" },
  "middle-east-africa": { id: "Timur Tengah & Afrika", en: "Middle East & Africa" },
};

const REGION_ORDER = ["asia-pacific", "europe", "americas", "middle-east-africa"];

/**
 * Where the reader states their country and the other markets they follow.
 *
 * Opens by itself on first run, and from the header afterwards. Nothing is
 * stored until the reader confirms — a time-zone guess is offered as a
 * pre-selection, not applied behind their back.
 */
export function MarketProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { isIndonesian } = useLanguage();
  const { home, watched, catalogue, suggestion, setProfile, loading } = useMarketProfile();
  const language = isIndonesian ? "id" : "en";

  const [draftHome, setDraftHome] = useState<string | null>(home ?? suggestion);
  const [draftWatched, setDraftWatched] = useState<string[]>(watched);
  const [query, setQuery] = useState("");

  // Re-seed each time the dialog opens so a cancelled edit does not linger.
  useEffect(() => {
    if (!open) return;
    setDraftHome(home ?? suggestion);
    setDraftWatched(watched);
    setQuery("");
  }, [open, home, watched, suggestion]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = (entry: MarketCatalogueEntry) =>
      !needle ||
      entry.name.id.toLowerCase().includes(needle) ||
      entry.name.en.toLowerCase().includes(needle) ||
      entry.code.toLowerCase().includes(needle) ||
      entry.currency.toLowerCase().includes(needle) ||
      entry.exchange.toLowerCase().includes(needle);
    return REGION_ORDER.map(region => ({
      region,
      entries: catalogue.filter(entry => entry.region === region && matches(entry)),
    })).filter(group => group.entries.length > 0);
  }, [catalogue, query]);

  const homeEntry = catalogue.find(entry => entry.code === draftHome) ?? null;

  const confirm = () => {
    if (!draftHome) return;
    setProfile(draftHome, draftWatched);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border p-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Globe2 className="size-4 text-primary" aria-hidden="true" />
            {isIndonesian ? "Pasar Anda" : "Your markets"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {isIndonesian
              ? "Pilih negara Anda, lalu negara lain yang ingin Anda pantau. FinLens memakai pilihan ini untuk menentukan indeks acuan, mata uang tampilan, jam bursa, serta berita dan agenda mana yang diperlakukan sebagai lokal."
              : "Pick your own country, then the other countries you follow. FinLens uses this to decide the benchmark shown first, the display currency, the exchange hours, and which news and calendar entries count as local."}
          </DialogDescription>
        </DialogHeader>

        <div className="border-b border-border p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={isIndonesian ? "Cari negara, bursa, atau mata uang" : "Search country, exchange, or currency"}
              aria-label={isIndonesian ? "Cari pasar" : "Search markets"}
              className="h-9 pl-8 text-xs"
            />
          </div>
          {homeEntry && (
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              {isIndonesian
                ? `Negara asal: ${homeEntry.name.id} — acuan ${homeEntry.benchmarkLabel ?? "tidak tersedia dari sumber gratis"}, mata uang ${homeEntry.currency}, bursa ${homeEntry.exchange}.`
                : `Home market: ${homeEntry.name.en} — benchmark ${homeEntry.benchmarkLabel ?? "not available from a free source"}, currency ${homeEntry.currency}, exchange ${homeEntry.exchange}.`}
            </p>
          )}
        </div>

        <div className="max-h-[45vh] overflow-y-auto p-3">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : !filtered.length ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {isIndonesian ? "Tidak ada pasar yang cocok." : "No market matches that search."}
            </p>
          ) : (
            <div className="space-y-4">
              {filtered.map(group => (
                <section key={group.region}>
                  <h3 className="eyebrow mb-1.5">{REGION_LABEL[group.region]?.[language] ?? group.region}</h3>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {group.entries.map(entry => {
                      const isHome = draftHome === entry.code;
                      const isWatched = draftWatched.includes(entry.code);
                      return (
                        <div
                          key={entry.code}
                          className={cn(
                            "flex items-center gap-2 rounded-lg border border-border bg-surface p-2 transition-colors",
                            isHome && "border-primary/40 bg-primary/5",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">{entry.name[language]}</p>
                            <p className="truncate text-[10px] text-muted-foreground">
                              {entry.currency} · {entry.exchange}
                              {!entry.benchmarkAvailable && (
                                <span className="text-warn">
                                  {isIndonesian ? " · indeks tidak tersedia" : " · no index feed"}
                                </span>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftHome(entry.code);
                              setDraftWatched(current => current.filter(code => code !== entry.code));
                            }}
                            aria-pressed={isHome}
                            aria-label={
                              isIndonesian ? `Jadikan ${entry.name.id} negara asal` : `Set ${entry.name.en} as home market`
                            }
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent",
                              isHome && "border-primary bg-primary text-primary-foreground hover:bg-primary",
                            )}
                          >
                            <Home className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isHome}
                            onClick={() =>
                              setDraftWatched(current =>
                                current.includes(entry.code)
                                  ? current.filter(code => code !== entry.code)
                                  : [...current, entry.code],
                              )
                            }
                            aria-pressed={isWatched}
                            aria-label={
                              isIndonesian ? `Pantau pasar ${entry.name.id}` : `Follow the ${entry.name.en} market`
                            }
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent disabled:opacity-30",
                              isWatched && "border-info bg-info/15 text-info",
                            )}
                          >
                            <Check className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-3 border-t border-border p-3">
          <p className="text-[11px] text-muted-foreground">
            {isIndonesian
              ? `${draftWatched.length} pasar dipantau selain negara asal.`
              : `${draftWatched.length} followed market${draftWatched.length === 1 ? "" : "s"} besides home.`}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              {isIndonesian ? "Batal" : "Cancel"}
            </Button>
            <Button size="sm" onClick={confirm} disabled={!draftHome}>
              {isIndonesian ? "Simpan" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
