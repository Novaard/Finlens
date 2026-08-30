import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useLanguage } from "@/contexts/LanguageContext";
import { THEMES, useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Bitcoin,
  Building2,
  ChartCandlestick,
  Clock3,
  Coins,
  Landmark,
  Languages,
  LineChart,
  type LucideIcon,
  Monitor,
  Palette,
  Search,
  TrendingUp,
} from "lucide-react";
import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { NAV_SECTIONS } from "./navigation";

const HISTORY_KEY = "finlens-search-history";
const HISTORY_LIMIT = 8;

/** Opens the palette from anywhere — the sidebar trigger, a page, a shortcut. */
type CommandPaletteContextValue = { open: () => void; close: () => void; isOpen: boolean };
const CommandPaletteContext = createContext<CommandPaletteContextValue | null>(null);

export function useCommandPalette() {
  const context = useContext(CommandPaletteContext);
  if (!context) throw new Error("useCommandPalette must be used within CommandPaletteProvider");
  return context;
}

function readHistory(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Asset-class icon, so results are scannable without reading the label. */
function iconForAssetType(assetType: string): LucideIcon {
  const value = assetType.toUpperCase();
  if (value.includes("CRYPTO")) return Bitcoin;
  if (value.includes("CURRENCY")) return Coins;
  if (value.includes("INDEX")) return LineChart;
  if (value.includes("FUTURE") || value.includes("COMMODITY")) return TrendingUp;
  if (value.includes("ETF") || value.includes("FUND")) return Landmark;
  return Building2;
}

/** Shown before the user types, and as recovery suggestions when nothing matches. */
const STARTER_SYMBOLS = [
  { symbol: "BBCA.JK", hint: { id: "Bank Central Asia", en: "Bank Central Asia" } },
  { symbol: "^JKSE", hint: { id: "Indeks IHSG", en: "IDX Composite" } },
  { symbol: "AAPL", hint: { id: "Apple", en: "Apple" } },
  { symbol: "^GSPC", hint: { id: "S&P 500", en: "S&P 500" } },
  { symbol: "BTC-USD", hint: { id: "Bitcoin", en: "Bitcoin" } },
  { symbol: "GC=F", hint: { id: "Emas berjangka", en: "Gold futures" } },
];

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>(() => readHistory());
  const [, setLocation] = useLocation();
  const { isIndonesian, setLocale, locale } = useLanguage();
  const { setTheme, preference } = useTheme();

  // Deferred so keystrokes stay responsive while a search request is in flight.
  const deferredQuery = useDeferredValue(query);
  const trimmed = deferredQuery.trim();

  const search = trpc.market.search.useQuery(
    { query: trimmed },
    { enabled: isOpen && trimmed.length > 0, staleTime: 5 * 60_000, placeholderData: previous => previous },
  );

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen(current => !current);
        return;
      }
      // "/" is the conventional search shortcut, but must not hijack typing.
      const target = event.target as HTMLElement | null;
      const isTyping = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (event.key === "/" && !isTyping && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setIsOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!isOpen) setQuery("");
  }, [isOpen]);

  const rememberSymbol = useCallback((symbol: string) => {
    setHistory(current => {
      const next = [symbol, ...current.filter(item => item !== symbol)].slice(0, HISTORY_LIMIT);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // History is a convenience; failing to persist it is not an error.
      }
      return next;
    });
  }, []);

  const goToSymbol = useCallback(
    (symbol: string) => {
      rememberSymbol(symbol);
      setLocation(`/markets?symbol=${encodeURIComponent(symbol)}`);
      close();
    },
    [close, rememberSymbol, setLocation],
  );

  const runCommand = useCallback(
    (action: () => void) => {
      action();
      close();
    },
    [close],
  );

  const results = search.data?.results ?? [];
  const isSearching = trimmed.length > 0;
  const showEmptyState = isSearching && !search.isFetching && results.length === 0;

  const navItems = useMemo(() => NAV_SECTIONS.flatMap(section => section.items), []);

  const value = useMemo<CommandPaletteContextValue>(() => ({ open, close, isOpen }), [open, close, isOpen]);

  return (
    <CommandPaletteContext.Provider value={value}>
      {children}
      <CommandDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={isIndonesian ? "Pencarian cepat" : "Quick search"}
        description={
          isIndonesian
            ? "Cari instrumen, buka halaman, atau ubah pengaturan tampilan."
            : "Search instruments, jump to a page, or change display settings."
        }
        // cmdk filters client-side by default, which would hide server search
        // results whose labels do not literally contain the query.
        shouldFilter={!isSearching}
      >
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={
            isIndonesian ? "Cari BBCA, Apple, Bitcoin, emas, atau halaman…" : "Search BBCA, Apple, Bitcoin, gold, or a page…"
          }
        />
        <CommandList className="max-h-[26rem]">
          {showEmptyState && (
            <div className="px-4 py-6 text-center">
              <Search className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium">
                {isIndonesian ? `Tidak ada hasil untuk "${trimmed}"` : `No results for "${trimmed}"`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {isIndonesian
                  ? "Coba kode ticker langsung, misalnya BBCA.JK untuk saham Indonesia, atau salah satu contoh di bawah."
                  : "Try a ticker directly — for example BBCA.JK for an Indonesian share — or one of the examples below."}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {STARTER_SYMBOLS.map(item => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => goToSymbol(item.symbol)}
                    className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-[11px] transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    {item.symbol}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => goToSymbol(trimmed.toUpperCase())}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                {isIndonesian ? `Tetap buka "${trimmed.toUpperCase()}"` : `Open "${trimmed.toUpperCase()}" anyway`}
                <ArrowRight className="size-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {!showEmptyState && <CommandEmpty>{isIndonesian ? "Mencari…" : "Searching…"}</CommandEmpty>}

          {isSearching && results.length > 0 && (
            <CommandGroup heading={isIndonesian ? "Instrumen" : "Instruments"}>
              {results.map(item => {
                const Icon = iconForAssetType(item.assetType);
                return (
                  <CommandItem
                    key={item.symbol}
                    value={`instrument-${item.symbol}`}
                    onSelect={() => goToSymbol(item.symbol)}
                    className="gap-3"
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-md",
                        item.isIndonesia ? "bg-warn-muted text-warn" : "bg-info-muted text-info",
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-xs font-semibold">{item.symbol}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{item.name}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[10px] font-medium">{item.exchange}</span>
                      <span className="block text-[10px] uppercase text-muted-foreground">
                        {item.assetType}
                        {item.currency ? ` · ${item.currency}` : ""}
                      </span>
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}

          {!isSearching && history.length > 0 && (
            <CommandGroup heading={isIndonesian ? "Pencarian terakhir" : "Recent"}>
              {history.map(symbol => (
                <CommandItem key={symbol} value={`recent-${symbol}`} onSelect={() => goToSymbol(symbol)} className="gap-3">
                  <Clock3 className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="font-mono text-xs">{symbol}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {!isSearching && (
            <CommandGroup heading={isIndonesian ? "Contoh instrumen" : "Try an instrument"}>
              {STARTER_SYMBOLS.map(item => (
                <CommandItem
                  key={item.symbol}
                  value={`starter-${item.symbol}`}
                  onSelect={() => goToSymbol(item.symbol)}
                  className="gap-3"
                >
                  <ChartCandlestick className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="font-mono text-xs">{item.symbol}</span>
                  <span className="text-[11px] text-muted-foreground">{item.hint[isIndonesian ? "id" : "en"]}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          <CommandSeparator />

          <CommandGroup heading={isIndonesian ? "Buka halaman" : "Go to"}>
            {navItems.map(item => (
              <CommandItem
                key={item.path}
                value={`nav ${item.label.en} ${item.label.id} ${item.path}`}
                onSelect={() => runCommand(() => setLocation(item.path))}
                className="gap-3"
              >
                <item.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>{item.label[isIndonesian ? "id" : "en"]}</span>
                <CommandShortcut>{item.path}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={isIndonesian ? "Tema" : "Theme"}>
            {THEMES.map(theme => (
              <CommandItem
                key={theme.id}
                value={`theme ${theme.label.en} ${theme.label.id}`}
                onSelect={() => runCommand(() => setTheme(theme.id))}
                className="gap-3"
              >
                <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>{theme.label[isIndonesian ? "id" : "en"]}</span>
                <span className="text-[11px] text-muted-foreground">{theme.hint[isIndonesian ? "id" : "en"]}</span>
                {preference === theme.id && <CommandShortcut>✓</CommandShortcut>}
              </CommandItem>
            ))}
            <CommandItem value="theme system" onSelect={() => runCommand(() => setTheme("system"))} className="gap-3">
              <Monitor className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>{isIndonesian ? "Ikuti sistem" : "Follow system"}</span>
              {preference === "system" && <CommandShortcut>✓</CommandShortcut>}
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading={isIndonesian ? "Tampilan" : "Display"}>
            <CommandItem
              value="language indonesia bahasa"
              onSelect={() => runCommand(() => setLocale("id-ID"))}
              className="gap-3"
            >
              <Languages className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>Bahasa Indonesia</span>
              {locale === "id-ID" && <CommandShortcut>✓</CommandShortcut>}
            </CommandItem>
            <CommandItem value="language english" onSelect={() => runCommand(() => setLocale("en-US"))} className="gap-3">
              <Languages className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>English</span>
              {locale === "en-US" && <CommandShortcut>✓</CommandShortcut>}
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </CommandPaletteContext.Provider>
  );
}
