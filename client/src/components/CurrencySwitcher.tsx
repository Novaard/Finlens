import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { Check, Coins } from "lucide-react";

/**
 * Picks the currency every monetary figure is shown in.
 *
 * "Native" leaves each instrument in its own currency, which is the honest
 * default — no conversion, no rate risk in the number.
 */
export function CurrencySwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { preference, setPreference, currencies, rates, ratesSource, isConverting } = useCurrency();
  const { isIndonesian } = useLanguage();
  const language = isIndonesian ? "id" : "en";

  const activeLabel = preference ?? (isIndonesian ? "Asli" : "Native");

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
              isConverting && "border-primary/35 text-primary",
              className,
            )}
            aria-label={isIndonesian ? "Ganti mata uang tampilan" : "Change display currency"}
          >
            <Coins className="size-3.5" aria-hidden="true" />
            {!compact && <span>{activeLabel}</span>}
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {isIndonesian ? "Mata uang tampilan" : "Display currency"}
        </TooltipContent>
      </Tooltip>

      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {isIndonesian ? "Mata uang tampilan" : "Display currency"}
        </DropdownMenuLabel>

        <DropdownMenuItem onClick={() => setPreference(null)} className="gap-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium">{isIndonesian ? "Mata uang asli" : "Native currency"}</span>
            <span className="block text-[10px] leading-snug text-muted-foreground">
              {isIndonesian
                ? "Setiap instrumen tetap dalam mata uangnya sendiri — tanpa konversi."
                : "Every instrument stays in its own currency — no conversion."}
            </span>
          </span>
          {preference === null && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <div className="max-h-64 overflow-y-auto">
          {currencies.map(currency => {
            // A currency the rate table does not cover cannot be offered
            // honestly, so it is disabled rather than silently failing.
            const available = currency.code === "USD" || typeof rates?.[currency.code] === "number";
            return (
              <DropdownMenuItem
                key={currency.code}
                onClick={() => available && setPreference(currency.code)}
                disabled={!available}
                className="gap-2.5"
              >
                <span className="w-8 shrink-0 font-mono text-[11px] font-semibold">{currency.code}</span>
                <span className="min-w-0 flex-1 truncate text-xs">{currency.label[language]}</span>
                {!available && (
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {isIndonesian ? "kurs tidak ada" : "no rate"}
                  </span>
                )}
                {preference === currency.code && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
              </DropdownMenuItem>
            );
          })}
        </div>

        {isConverting && (
          <>
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
              {isIndonesian
                ? "Dikonversi memakai kurs hari ini. Angka dari laporan keuangan lama karenanya adalah perkiraan, bukan kurs saat laporan itu terbit."
                : "Converted at today's rate. Figures from older financial statements are therefore an approximation, not the rate at the time they were reported."}
              {ratesSource ? ` ${ratesSource}.` : ""}
            </p>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
