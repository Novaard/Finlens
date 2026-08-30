import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Building2, Clock3, Search } from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState, type KeyboardEvent } from "react";

const HISTORY_KEY = "finlens-search-history";

/**
 * Inline instrument autocomplete for a page that is already about one symbol.
 *
 * The global command palette (⌘K) covers app-wide search; this stays for
 * in-context switching without leaving the page. Both write to the same recent
 * history so a symbol looked up in one appears in the other.
 */
export function InstrumentSearch({
  value,
  onChange,
  onSelect,
  isIndonesian,
}: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (symbol: string) => void;
  isIndonesian: boolean;
}) {
  const deferred = useDeferredValue(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const query = deferred.trim();
  const search = trpc.market.search.useQuery(
    { query },
    {
      // Two characters minimum: a single letter matches almost everything and
      // spent a provider request on every keystroke.
      enabled: open && query.length >= 2,
      staleTime: 5 * 60_000,
      placeholderData: previous => previous,
    },
  );
  const suggestions = search.data?.results ?? [];
  // Set when the upstream lookup failed; the local catalogue may still match.
  const searchUnavailable = search.data?.unavailable ?? null;

  useEffect(() => setActiveIndex(0), [deferred]);

  // Clicking outside should dismiss the list, not leave it floating over content.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const select = (symbol: string) => {
    const next = [symbol, ...history.filter(item => item !== symbol)].slice(0, 8);
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // History is a convenience; failing to persist it is not an error.
    }
    onChange(symbol);
    onSelect(symbol);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index => Math.min(index + 1, Math.max(suggestions.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(index => Math.max(index - 1, 0));
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // Falling through to the raw input lets a reader open a ticker the
      // provider's search does not index.
      if (suggestions[activeIndex]) select(suggestions[activeIndex].symbol);
      else if (value.trim()) select(value.trim().toUpperCase());
    }
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="flex h-9 items-center rounded-lg border border-border bg-surface px-2.5 focus-within:border-primary/40">
        <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Input
          value={value}
          onFocus={() => setOpen(true)}
          onChange={event => {
            onChange(event.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-label={isIndonesian ? "Cari instrumen atau perusahaan" : "Search an instrument or company"}
          aria-expanded={open}
          aria-controls="instrument-search-suggestions"
          aria-autocomplete="list"
          className="h-8 border-0 bg-transparent font-mono text-xs shadow-none focus-visible:ring-0"
          placeholder={isIndonesian ? "BBCA.JK, Apple, Bitcoin, emas…" : "BBCA.JK, Apple, Bitcoin, gold…"}
        />
      </div>

      {open && (
        <div
          id="instrument-search-suggestions"
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-80 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-xl"
        >
          {search.isFetching && !suggestions.length && (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              {isIndonesian ? "Mencari instrumen…" : "Finding instruments…"}
            </p>
          )}

          {/* A failed lookup must not read as "no such instrument". */}
          {searchUnavailable && (
            <p className="px-2.5 py-2 text-[11px] leading-relaxed text-warn">
              {isIndonesian
                ? "Penyedia pencarian tidak merespons, jadi daftar ini hanya dari katalog lokal FinLens."
                : "The search provider did not respond, so this list covers FinLens's local catalogue only."}
            </p>
          )}

          {suggestions.map((item, index) => (
            <button
              key={item.symbol}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={event => event.preventDefault()}
              onClick={() => select(item.symbol)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                index === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-md",
                  item.isIndonesia ? "bg-warn-muted text-warn" : "bg-info-muted text-info",
                )}
              >
                <Building2 className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-xs font-semibold">{item.symbol}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{item.name}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[10px] font-medium">{item.exchange}</span>
                <span className="block text-[9px] uppercase text-muted-foreground">
                  {item.assetType}
                  {item.currency ? ` · ${item.currency}` : ""}
                </span>
              </span>
            </button>
          ))}

          {!search.isFetching && query.length > 0 && !suggestions.length && (
            <div className="px-2.5 py-3 text-xs leading-relaxed text-muted-foreground">
              {isIndonesian
                ? "Tidak ada hasil langsung. Tekan Enter untuk mencoba kode ticker apa adanya — misalnya BBCA.JK untuk saham Indonesia."
                : "No direct match. Press Enter to try the ticker as typed — for example BBCA.JK for an Indonesian share."}
            </div>
          )}

          {!query && history.length > 0 && (
            <div className="border-t border-border px-1 pt-1.5">
              <p className="px-1.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Clock3 className="mr-1 inline size-3" aria-hidden="true" />
                {isIndonesian ? "Pencarian terakhir" : "Recent searches"}
              </p>
              {history.map(symbol => (
                <button
                  key={symbol}
                  type="button"
                  onClick={() => select(symbol)}
                  className="mt-0.5 w-full rounded-md px-1.5 py-1.5 text-left font-mono text-xs transition-colors hover:bg-accent"
                >
                  {symbol}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
