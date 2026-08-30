import { InfoTip } from "@/components/InfoTip";
import { PageHeader, Panel, RangeBar, Sparkline, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  directionOf,
  directionSymbol,
  directionTextClass,
  EMPTY,
  formatCompact,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowDown, ArrowUp, ArrowUpDown, ListFilter, RotateCcw, Search, X } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";

type AssetClass = "equity" | "index" | "fx" | "commodity" | "crypto" | "bond" | "etf";
type Region = "indonesia" | "us" | "europe" | "japan" | "greater-china" | "asia-pacific" | "india" | "latam" | "global";
type SortKey = "symbol" | "name" | "price" | "changePercent" | "volume" | "marketCap" | "trailingPe" | "rangePercentile";

const ASSET_CLASS_LABEL: Record<AssetClass, { id: string; en: string }> = {
  equity: { id: "Saham", en: "Equities" },
  index: { id: "Indeks", en: "Indices" },
  fx: { id: "Valas", en: "FX" },
  commodity: { id: "Komoditas", en: "Commodities" },
  crypto: { id: "Kripto", en: "Crypto" },
  bond: { id: "Obligasi", en: "Bonds" },
  etf: { id: "ETF", en: "ETFs" },
};

const REGION_LABEL: Record<Region, { id: string; en: string }> = {
  indonesia: { id: "Indonesia", en: "Indonesia" },
  us: { id: "Amerika Serikat", en: "United States" },
  europe: { id: "Eropa", en: "Europe" },
  japan: { id: "Jepang", en: "Japan" },
  "greater-china": { id: "Tiongkok Raya", en: "Greater China" },
  "asia-pacific": { id: "Asia-Pasifik", en: "Asia-Pacific" },
  india: { id: "India", en: "India" },
  latam: { id: "Amerika Latin", en: "Latin America" },
  global: { id: "Global", en: "Global" },
};

/** A filter preset answers a question rather than naming a threshold. */
const PRESETS = [
  {
    id: "movers",
    label: { id: "Penggerak terbesar", en: "Biggest movers" },
    hint: { id: "Bergerak lebih dari 2% hari ini", en: "Moving more than 2% today" },
    apply: { minChangePercent: 2 },
  },
  {
    id: "fallers",
    label: { id: "Pelemahan tajam", en: "Sharp decliners" },
    hint: { id: "Turun lebih dari 2% hari ini", en: "Down more than 2% today" },
    apply: { maxChangePercent: -2 },
  },
  {
    id: "near-high",
    label: { id: "Dekat puncak 52 minggu", en: "Near 52-week high" },
    hint: { id: "Di 90% teratas rentang setahun", en: "In the top 10% of the yearly range" },
    apply: { minRangePercentile: 90 },
  },
  {
    id: "near-low",
    label: { id: "Dekat dasar 52 minggu", en: "Near 52-week low" },
    hint: { id: "Di 10% terbawah rentang setahun", en: "In the bottom 10% of the yearly range" },
    apply: { maxRangePercentile: 10 },
  },
  {
    id: "indonesia",
    label: { id: "Fokus Indonesia", en: "Indonesia focus" },
    hint: { id: "Seluruh instrumen Indonesia", en: "Every Indonesian instrument" },
    apply: { regions: ["indonesia"] as Region[] },
  },
] as const;

type FilterState = {
  search: string;
  assetClasses: AssetClass[];
  regions: Region[];
  minChangePercent?: number;
  maxChangePercent?: number;
  minRangePercentile?: number;
  maxRangePercentile?: number;
  minPrice?: number;
  maxPrice?: number;
  sortKey: SortKey;
  sortDirection: "asc" | "desc";
};

const INITIAL_FILTERS: FilterState = {
  search: "",
  assetClasses: [],
  regions: [],
  sortKey: "changePercent",
  sortDirection: "desc",
};

/** Multi-select chip row — the primary filter control on this page. */
function ChipGroup<T extends string>({
  options,
  selected,
  onToggle,
  labelFor,
}: {
  options: readonly T[];
  selected: T[];
  onToggle: (value: T) => void;
  labelFor: (value: T) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(option => {
        const isActive = selected.includes(option);
        return (
          <button
            key={option}
            type="button"
            onClick={() => onToggle(option)}
            aria-pressed={isActive}
            className={cn(
              "rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors",
              isActive
                ? "border-primary/40 bg-primary/15 text-primary"
                : "border-border bg-surface text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {labelFor(option)}
          </button>
        );
      })}
    </div>
  );
}

function SortButton({
  column,
  active,
  direction,
  onSort,
  children,
  align = "left",
}: {
  column: SortKey;
  active: SortKey;
  direction: "asc" | "desc";
  onSort: (key: SortKey) => void;
  children: React.ReactNode;
  align?: "left" | "right";
}) {
  const isActive = active === column;
  const Icon = !isActive ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      aria-sort={isActive ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "inline-flex min-h-6 w-full items-center gap-1 text-[10px] font-semibold uppercase tracking-wide transition-colors hover:text-foreground",
        align === "right" && "justify-end",
        isActive ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {children}
      <Icon className="size-3 shrink-0" aria-hidden="true" />
    </button>
  );
}

export default function Screener() {
  const { isIndonesian, locale } = useLanguage();
  const [, setLocation] = useLocation();
  const language = isIndonesian ? "id" : "en";
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [mode, setMode] = useState<{ mode: "universe" } | { mode: "predefined"; screenId: string }>({ mode: "universe" });

  // Deferred so typing in the search box never blocks the table repaint.
  const deferredSearch = useDeferredValue(filters.search);

  const options = trpc.screener.options.useQuery(undefined, { staleTime: Number.POSITIVE_INFINITY });

  const query = trpc.screener.run.useQuery(
    {
      source: mode,
      filters: {
        search: deferredSearch.trim() || undefined,
        assetClasses: filters.assetClasses.length ? filters.assetClasses : undefined,
        regions: filters.regions.length ? filters.regions : undefined,
        minChangePercent: filters.minChangePercent,
        maxChangePercent: filters.maxChangePercent,
        minRangePercentile: filters.minRangePercentile,
        maxRangePercentile: filters.maxRangePercentile,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        sortKey: filters.sortKey,
        sortDirection: filters.sortDirection,
        limit: 200,
      },
    },
    { refetchInterval: 60_000, placeholderData: previous => previous },
  );

  const data = query.data;
  const rows = data?.rows ?? [];

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.search.trim()) count++;
    if (filters.assetClasses.length) count++;
    if (filters.regions.length) count++;
    if (filters.minChangePercent !== undefined || filters.maxChangePercent !== undefined) count++;
    if (filters.minRangePercentile !== undefined || filters.maxRangePercentile !== undefined) count++;
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) count++;
    return count;
  }, [filters]);

  const toggle = <T extends string>(key: "assetClasses" | "regions", value: T) =>
    setFilters(current => {
      const list = current[key] as T[];
      return { ...current, [key]: list.includes(value) ? list.filter(item => item !== value) : [...list, value] };
    });

  const sortBy = (key: SortKey) =>
    setFilters(current => ({
      ...current,
      sortKey: key,
      // First click on a new column sorts descending, which is what "best first"
      // means for every numeric column here.
      sortDirection: current.sortKey === key ? (current.sortDirection === "asc" ? "desc" : "asc") : "desc",
    }));

  const reset = () => {
    setFilters(INITIAL_FILTERS);
    setMode({ mode: "universe" });
  };

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Screener" : "Screener"}
        title={isIndonesian ? "Saring pasar dunia" : "Screen the world's markets"}
        description={
          isIndonesian
            ? "Saring saham, indeks, valas, komoditas, kripto, obligasi, dan ETF dengan kriteria yang bisa digabung. Semua angka berasal dari provider, bukan estimasi."
            : "Filter equities, indices, FX, commodities, crypto, bonds, and ETFs with combinable criteria. Every number comes from a provider, never an estimate."
        }
        updatedAt={data?.refreshedAt}
        loading={query.isFetching}
        error={query.isError}
      />

      {/* Preset row — a starting point for people who do not know what to filter on. */}
      <Panel className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="eyebrow shrink-0">{isIndonesian ? "Mulai cepat" : "Quick start"}</span>
          {PRESETS.map(preset => (
            <Tooltip key={preset.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setFilters({ ...INITIAL_FILTERS, ...preset.apply })}
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {preset.label[language]}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{preset.hint[language]}</TooltipContent>
            </Tooltip>
          ))}
          {options.data?.predefinedScreens.map(screen => (
            <button
              key={screen.id}
              type="button"
              onClick={() => {
                setFilters(INITIAL_FILTERS);
                setMode({ mode: "predefined", screenId: screen.id });
              }}
              className={cn(
                "rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                mode.mode === "predefined" && mode.screenId === screen.id
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-border bg-surface hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {screen.label[language]}
            </button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* ------------------------------------------------------ filter rail */}
        <Panel className="h-fit space-y-4 p-3 lg:sticky lg:top-[calc(var(--header-height)+0.75rem)]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <ListFilter className="size-3.5 text-primary" aria-hidden="true" />
              {isIndonesian ? "Filter" : "Filters"}
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  {activeFilterCount}
                </span>
              )}
            </span>
            {(activeFilterCount > 0 || mode.mode === "predefined") && (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                {isIndonesian ? "Atur ulang" : "Reset"}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="screener-search" className="text-[11px] text-muted-foreground">
              {isIndonesian ? "Nama atau kode" : "Name or ticker"}
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="screener-search"
                value={filters.search}
                onChange={event => setFilters(current => ({ ...current, search: event.target.value }))}
                placeholder={isIndonesian ? "BBCA, gold, bitcoin…" : "BBCA, gold, bitcoin…"}
                className="h-8 pl-8 text-xs"
              />
              {filters.search && (
                <button
                  type="button"
                  onClick={() => setFilters(current => ({ ...current, search: "" }))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={isIndonesian ? "Bersihkan pencarian" : "Clear search"}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">{isIndonesian ? "Kelas aset" : "Asset class"}</Label>
            <ChipGroup
              options={(options.data?.assetClasses ?? []) as AssetClass[]}
              selected={filters.assetClasses}
              onToggle={value => toggle("assetClasses", value)}
              labelFor={value => ASSET_CLASS_LABEL[value]?.[language] ?? value}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">{isIndonesian ? "Wilayah" : "Region"}</Label>
            <ChipGroup
              options={(options.data?.regions ?? []) as Region[]}
              selected={filters.regions}
              onToggle={value => toggle("regions", value)}
              labelFor={value => REGION_LABEL[value]?.[language] ?? value}
            />
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {isIndonesian ? "Perubahan harian (%)" : "Daily change (%)"}
              <InfoTip term="changePercent" />
            </Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="decimal"
                value={filters.minChangePercent ?? ""}
                onChange={event =>
                  setFilters(current => ({
                    ...current,
                    minChangePercent: event.target.value === "" ? undefined : Number(event.target.value),
                  }))
                }
                placeholder={isIndonesian ? "min" : "min"}
                className="h-8 text-xs"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <Input
                type="number"
                inputMode="decimal"
                value={filters.maxChangePercent ?? ""}
                onChange={event =>
                  setFilters(current => ({
                    ...current,
                    maxChangePercent: event.target.value === "" ? undefined : Number(event.target.value),
                  }))
                }
                placeholder={isIndonesian ? "maks" : "max"}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {isIndonesian ? "Posisi dalam rentang 52 minggu" : "Position in 52-week range"}
              <InfoTip term="fiftyTwoWeekRange" />
            </Label>
            <Slider
              value={[filters.minRangePercentile ?? 0, filters.maxRangePercentile ?? 100]}
              min={0}
              max={100}
              step={5}
              onValueChange={([min, max]) =>
                setFilters(current => ({
                  ...current,
                  minRangePercentile: min === 0 ? undefined : min,
                  maxRangePercentile: max === 100 ? undefined : max,
                }))
              }
              aria-label={isIndonesian ? "Rentang posisi 52 minggu" : "52-week range position"}
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{isIndonesian ? `${filters.minRangePercentile ?? 0}% (dasar)` : `${filters.minRangePercentile ?? 0}% (low)`}</span>
              <span>{isIndonesian ? `${filters.maxRangePercentile ?? 100}% (puncak)` : `${filters.maxRangePercentile ?? 100}% (high)`}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">{isIndonesian ? "Rentang harga" : "Price range"}</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="decimal"
                value={filters.minPrice ?? ""}
                onChange={event =>
                  setFilters(current => ({ ...current, minPrice: event.target.value === "" ? undefined : Number(event.target.value) }))
                }
                placeholder="min"
                className="h-8 text-xs"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <Input
                type="number"
                inputMode="decimal"
                value={filters.maxPrice ?? ""}
                onChange={event =>
                  setFilters(current => ({ ...current, maxPrice: event.target.value === "" ? undefined : Number(event.target.value) }))
                }
                placeholder="max"
                className="h-8 text-xs"
              />
            </div>
            <p className="text-[10px] leading-snug text-muted-foreground">
              {isIndonesian
                ? "Harga dibandingkan dalam mata uang asli tiap instrumen, tanpa konversi."
                : "Prices are compared in each instrument's own currency, without conversion."}
            </p>
          </div>
        </Panel>

        {/* ------------------------------------------------------------ results */}
        <Panel className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
            <div className="text-xs">
              <span className="font-semibold">{data ? formatNumber(data.matched, locale, { maximumFractionDigits: 0 }) : EMPTY}</span>
              <span className="text-muted-foreground">
                {" "}
                {isIndonesian ? "hasil dari" : "matches of"}{" "}
                {data ? formatNumber(data.scanned, locale, { maximumFractionDigits: 0 }) : EMPTY}{" "}
                {isIndonesian ? "instrumen terharga" : "priced instruments"}
              </span>
            </div>
            {data && (
              <div className="flex items-center gap-3 text-[11px]">
                <span className="text-bull">
                  ▲ {data.breadth.advancing} {isIndonesian ? "naik" : "up"}
                </span>
                <span className="text-bear">
                  ▼ {data.breadth.declining} {isIndonesian ? "turun" : "down"}
                </span>
                <span className="text-muted-foreground">
                  • {data.breadth.unchanged} {isIndonesian ? "datar" : "flat"}
                </span>
              </div>
            )}
          </div>

          {query.isError ? (
            <StateBlock
              variant="error"
              title={isIndonesian ? "Screener tidak dapat dimuat" : "The screener could not load"}
              description={
                isIndonesian
                  ? "Penyedia data tidak merespons pada pembaruan ini. Coba lagi sebentar lagi."
                  : "The data provider did not respond on this refresh. Try again shortly."
              }
              action={
                <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                  {isIndonesian ? "Coba lagi" : "Retry"}
                </Button>
              }
            />
          ) : query.isLoading ? (
            <StateBlock
              variant="loading"
              title={isIndonesian ? "Memuat harga instrumen…" : "Loading instrument prices…"}
              description={
                isIndonesian
                  ? "Mengambil kutipan untuk seluruh universe dari penyedia data."
                  : "Fetching quotes for the whole universe from the data provider."
              }
            />
          ) : rows.length === 0 ? (
            <StateBlock
              variant="empty"
              title={isIndonesian ? "Tidak ada instrumen yang cocok" : "No instruments match"}
              description={
                isIndonesian
                  ? "Kriteria saat ini terlalu sempit. Longgarkan salah satu filter, atau mulai dari salah satu preset di atas."
                  : "The current criteria are too narrow. Loosen one filter, or start from one of the presets above."
              }
              action={
                <Button size="sm" variant="outline" onClick={reset}>
                  <RotateCcw className="mr-1.5 size-3.5" aria-hidden="true" />
                  {isIndonesian ? "Atur ulang filter" : "Reset filters"}
                </Button>
              }
            />
          ) : (
            /* The header is `sticky top-0`, which needs a scrollport to stick
               to. `overflow-x-auto` alone made this div the scrollport but left
               it unbounded vertically, so the header never stuck and several
               hundred rows scrolled with no column labels or sort state. */
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full min-w-[720px] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-surface-sunken">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left">
                      <SortButton column="symbol" active={filters.sortKey} direction={filters.sortDirection} onSort={sortBy}>
                        {isIndonesian ? "Instrumen" : "Instrument"}
                      </SortButton>
                    </th>
                    <th className="hidden px-3 py-2 text-left md:table-cell">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {isIndonesian ? "Sektor" : "Sector"}
                      </span>
                    </th>
                    <th className="px-3 py-2 text-right">
                      <SortButton column="price" active={filters.sortKey} direction={filters.sortDirection} onSort={sortBy} align="right">
                        {isIndonesian ? "Harga" : "Price"}
                      </SortButton>
                    </th>
                    <th className="px-3 py-2 text-right">
                      <SortButton
                        column="changePercent"
                        active={filters.sortKey}
                        direction={filters.sortDirection}
                        onSort={sortBy}
                        align="right"
                      >
                        {isIndonesian ? "Perubahan" : "Change"}
                      </SortButton>
                    </th>
                    <th className="hidden px-3 py-2 text-right lg:table-cell">
                      <SortButton
                        column="rangePercentile"
                        active={filters.sortKey}
                        direction={filters.sortDirection}
                        onSort={sortBy}
                        align="right"
                      >
                        {isIndonesian ? "Rentang 52m" : "52w range"}
                      </SortButton>
                    </th>
                    <th className="hidden px-3 py-2 text-right sm:table-cell">
                      <SortButton column="volume" active={filters.sortKey} direction={filters.sortDirection} onSort={sortBy} align="right">
                        {isIndonesian ? "Volume" : "Volume"}
                      </SortButton>
                    </th>
                    <th className="hidden px-3 py-2 text-right xl:table-cell">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {isIndonesian ? "Tren 1 bln" : "1M trend"}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const direction = directionOf(row.changePercent);
                    return (
                      <tr
                        key={row.symbol}
                        onClick={() => setLocation(`/markets?symbol=${encodeURIComponent(row.symbol)}`)}
                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-accent/60 focus-within:bg-accent/60"
                      >
                        <td className="px-3 py-2">
                          {/* The row's click handler is invisible to a keyboard
                              and to a screen reader, so the symbol itself is a
                              real link -- the row click stays as a convenience
                              for pointer users. */}
                          <Link
                            href={`/markets?symbol=${encodeURIComponent(row.symbol)}`}
                            onClick={(event: React.MouseEvent) => event.stopPropagation()}
                            className="inline-flex min-h-6 w-full items-center font-mono text-xs font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {row.symbol}
                          </Link>
                          <div className="max-w-[220px] truncate text-[11px] text-muted-foreground">{row.name}</div>
                        </td>
                        <td className="hidden px-3 py-2 text-[11px] text-muted-foreground md:table-cell">
                          <div className="truncate">{row.sector}</div>
                          <div className="text-[10px] opacity-70">
                            {REGION_LABEL[row.region as Region]?.[language] ?? row.region}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular">
                          <div>{formatNumber(row.price, locale)}</div>
                          <div className="text-[10px] text-muted-foreground">{row.currency ?? EMPTY}</div>
                        </td>
                        <td className={cn("px-3 py-2 text-right font-mono tabular font-semibold", directionTextClass[direction])}>
                          <span aria-hidden="true">{directionSymbol[direction]} </span>
                          {formatPercent(row.changePercent, locale)}
                        </td>
                        <td className="hidden px-3 py-2 lg:table-cell">
                          <RangeBar
                            percentile={row.rangePercentile}
                            low={row.fiftyTwoWeekLow}
                            high={row.fiftyTwoWeekHigh}
                            locale={locale}
                          />
                        </td>
                        <td className="hidden px-3 py-2 text-right font-mono tabular text-muted-foreground sm:table-cell">
                          {formatCompact(row.volume, locale)}
                        </td>
                        <td className="hidden px-3 py-2 xl:table-cell">
                          <Sparkline values={row.spark} direction={direction} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
