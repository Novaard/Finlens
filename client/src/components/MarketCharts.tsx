import { useLanguage } from "@/contexts/LanguageContext";
import { EMPTY, formatCompact, formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Eye, EyeOff } from "lucide-react";
import { useCallback, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";

export type ChartCandle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };

type Overlay = { key: "sma" | "ema"; label: string; colorVar: string; points: Array<{ x: number; y: number } | null> };

const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / Math.max(values.length, 1);

/**
 * Overlay averages are computed here rather than fetched.
 *
 * These are cosmetic guide lines drawn over the visible window only — the
 * authoritative indicator values shown in the technical panel come from the
 * server (`server/technical.ts`), which is the single source for anything a
 * reader might act on.
 */
function simpleMovingAverage(candles: ChartCandle[], period: number): Array<number | null> {
  return candles.map((_, index) =>
    index < period - 1 ? null : average(candles.slice(index - period + 1, index + 1).map(candle => candle.close)),
  );
}

function exponentialMovingAverage(candles: ChartCandle[], period: number): Array<number | null> {
  const factor = 2 / (period + 1);
  let previous: number | null = null;
  return candles.map((candle, index) => {
    if (index < period - 1) return null;
    const value =
      index === period - 1
        ? average(candles.slice(0, period).map(item => item.close))
        : (previous as number) + factor * (candle.close - (previous as number));
    previous = value;
    return value;
  });
}

const CHART_WIDTH = 960;
const PRICE_TOP = 16;
const VOLUME_HEIGHT = 46;

export function CandlestickChart({
  candles,
  currency,
  className,
  maxCandles = 160,
}: {
  candles: ChartCandle[];
  currency?: string | null;
  className?: string;
  maxCandles?: number;
}) {
  const { locale, isIndonesian } = useLanguage();
  const [hovered, setHovered] = useState<number | null>(null);
  const [showVolume, setShowVolume] = useState(true);
  const [overlays, setOverlays] = useState<Array<"sma" | "ema">>(["sma"]);

  const drawing = useMemo(() => {
    const data = candles.slice(-maxCandles);
    if (data.length < 2) return null;

    const priceHeight = showVolume ? 232 : 288;
    const totalHeight = showVolume ? priceHeight + VOLUME_HEIGHT + 12 : priceHeight + 12;
    const high = Math.max(...data.map(candle => candle.high));
    const low = Math.min(...data.map(candle => candle.low));
    // Guard against a flat series, where high === low would divide by zero.
    const span = Math.max(high - low, Math.abs(high) * 0.002, 1e-8);
    const toY = (value: number) => PRICE_TOP + ((high - value) / span) * (priceHeight - PRICE_TOP - 8);
    const step = CHART_WIDTH / data.length;
    const maxVolume = Math.max(...data.map(candle => candle.volume), 1);

    const toPoints = (values: Array<number | null>) =>
      values.map((value, index) => (value === null ? null : { x: index * step + step / 2, y: toY(value) }));

    const built: Overlay[] = [
      { key: "sma", label: "SMA 20", colorVar: "var(--chart-3)", points: toPoints(simpleMovingAverage(data, 20)) },
      { key: "ema", label: "EMA 20", colorVar: "var(--chart-2)", points: toPoints(exponentialMovingAverage(data, 20)) },
    ];

    // Four evenly spaced gridlines, labelled with real prices.
    const gridValues = [0, 1, 2, 3, 4].map(index => high - (span * index) / 4);

    return { data, priceHeight, totalHeight, high, low, toY, step, maxVolume, overlays: built, gridValues };
  }, [candles, maxCandles, showVolume]);

  const onPointerMove = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      if (!drawing) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = (event.clientX - rect.left) / rect.width;
      setHovered(Math.max(0, Math.min(drawing.data.length - 1, Math.floor(ratio * drawing.data.length))));
    },
    [drawing],
  );

  // Arrow keys step the crosshair, so candle values are reachable without a pointer.
  const onKeyDown = useCallback(
    (event: KeyboardEvent<SVGSVGElement>) => {
      if (!drawing) return;
      const last = drawing.data.length - 1;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setHovered(current => Math.min(last, (current ?? last) + 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setHovered(current => Math.max(0, (current ?? last) - 1));
      } else if (event.key === "Home") {
        event.preventDefault();
        setHovered(0);
      } else if (event.key === "End") {
        event.preventDefault();
        setHovered(last);
      } else if (event.key === "Escape") {
        setHovered(null);
      }
    },
    [drawing],
  );

  if (!drawing) {
    return (
      <div
        className={cn(
          "flex min-h-56 items-center justify-center rounded-lg border border-dashed border-border px-4 text-center text-xs text-muted-foreground",
          className,
        )}
      >
        {isIndonesian
          ? "Tidak ada data candle untuk interval ini."
          : "No candle data is available for this interval."}
      </div>
    );
  }

  const active = hovered === null ? drawing.data.at(-1) : drawing.data[hovered];
  const isUp = active ? active.close >= active.open : true;

  const toPath = (points: Array<{ x: number; y: number } | null>) => {
    let path = "";
    let penDown = false;
    for (const point of points) {
      if (!point) {
        penDown = false;
        continue;
      }
      path += `${penDown ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)} `;
      penDown = true;
    }
    return path.trim();
  };

  const toggleOverlay = (key: "sma" | "ema") =>
    setOverlays(current => (current.includes(key) ? current.filter(item => item !== key) : [...current, key]));

  return (
    <div className={cn("panel-sunken p-3", className)}>
      {/* OHLC readout — the numeric equivalent of the crosshair, always present. */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded border border-border bg-surface px-2 py-1 font-mono tabular">
            <span className="text-muted-foreground">O</span> {formatNumber(active?.open, locale)}{" "}
            <span className="text-muted-foreground">H</span> {formatNumber(active?.high, locale)}{" "}
            <span className="text-muted-foreground">L</span> {formatNumber(active?.low, locale)}{" "}
            <span className="text-muted-foreground">C</span>{" "}
            <span className={isUp ? "text-bull" : "text-bear"}>{formatNumber(active?.close, locale)}</span>
          </span>
          {active && (
            <span className="text-muted-foreground">
              {formatDateTime(active.timestamp, locale)}
              {currency ? ` · ${currency}` : ""}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {drawing.overlays.map(overlay => (
            <button
              key={overlay.key}
              type="button"
              onClick={() => toggleOverlay(overlay.key)}
              aria-pressed={overlays.includes(overlay.key)}
              className={cn(
                "rounded border px-2 py-1 text-[10px] font-medium transition-colors",
                overlays.includes(overlay.key)
                  ? "border-primary/35 bg-primary/12 text-primary"
                  : "border-border text-muted-foreground hover:bg-accent",
              )}
            >
              {overlay.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowVolume(value => !value)}
            aria-pressed={showVolume}
            className={cn(
              "inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition-colors",
              showVolume ? "border-primary/35 bg-primary/12 text-primary" : "border-border text-muted-foreground hover:bg-accent",
            )}
          >
            {showVolume ? <Eye className="size-3" aria-hidden="true" /> : <EyeOff className="size-3" aria-hidden="true" />}
            {isIndonesian ? "Volume" : "Volume"}
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${drawing.totalHeight}`}
        className="h-auto w-full touch-none overflow-visible"
        role="img"
        tabIndex={0}
        aria-label={
          isIndonesian
            ? `Grafik candlestick, ${drawing.data.length} periode. Gunakan tombol panah untuk menelusuri nilai tiap candle.`
            : `Candlestick chart, ${drawing.data.length} periods. Use the arrow keys to step through candle values.`
        }
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHovered(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setHovered(null)}
      >
        {drawing.gridValues.map((value, index) => {
          const y = PRICE_TOP + index * ((drawing.priceHeight - PRICE_TOP - 8) / 4);
          return (
            <g key={index}>
              <line x1="0" x2={CHART_WIDTH} y1={y} y2={y} stroke="var(--grid)" strokeWidth="1" />
              <text x={CHART_WIDTH - 3} y={y - 3} textAnchor="end" fontSize="9" fill="var(--muted-foreground)">
                {formatNumber(value, locale)}
              </text>
            </g>
          );
        })}

        {drawing.data.map((candle, index) => {
          const x = index * drawing.step + drawing.step / 2;
          const up = candle.close >= candle.open;
          const colour = up ? "var(--bull)" : "var(--bear)";
          const bodyTop = drawing.toY(Math.max(candle.open, candle.close));
          const bodyBottom = drawing.toY(Math.min(candle.open, candle.close));
          const bodyWidth = Math.max(1.5, drawing.step * 0.6);
          return (
            <g key={candle.timestamp}>
              <line x1={x} x2={x} y1={drawing.toY(candle.high)} y2={drawing.toY(candle.low)} stroke={colour} strokeWidth="1" />
              {/* Hollow bodies on up candles: direction stays legible without colour. */}
              <rect
                x={x - bodyWidth / 2}
                y={bodyTop}
                width={bodyWidth}
                height={Math.max(1, bodyBottom - bodyTop)}
                fill={up ? "transparent" : colour}
                stroke={colour}
                strokeWidth="1"
                rx="0.5"
              />
              {showVolume && (
                <rect
                  x={x - bodyWidth / 2}
                  y={drawing.totalHeight - 6 - (candle.volume / drawing.maxVolume) * VOLUME_HEIGHT}
                  width={bodyWidth}
                  height={(candle.volume / drawing.maxVolume) * VOLUME_HEIGHT}
                  fill={colour}
                  opacity="0.35"
                />
              )}
            </g>
          );
        })}

        {drawing.overlays
          .filter(overlay => overlays.includes(overlay.key))
          .map(overlay => (
            <path
              key={overlay.key}
              d={toPath(overlay.points)}
              fill="none"
              stroke={overlay.colorVar}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          ))}

        {hovered !== null && active && (
          <g pointerEvents="none">
            <line
              x1={hovered * drawing.step + drawing.step / 2}
              x2={hovered * drawing.step + drawing.step / 2}
              y1="0"
              y2={drawing.totalHeight}
              stroke="var(--foreground)"
              strokeDasharray="3 3"
              opacity="0.4"
            />
            <line
              x1="0"
              x2={CHART_WIDTH}
              y1={drawing.toY(active.close)}
              y2={drawing.toY(active.close)}
              stroke="var(--foreground)"
              strokeDasharray="3 3"
              opacity="0.28"
            />
          </g>
        )}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>
          {isIndonesian ? "Volume terakhir" : "Latest volume"}: {formatCompact(active?.volume ?? null, locale) || EMPTY}
        </span>
        <span>
          {isIndonesian
            ? "Klik grafik lalu gunakan ← → untuk membaca nilai tiap candle."
            : "Focus the chart and use ← → to read each candle's values."}
        </span>
      </div>
    </div>
  );
}
