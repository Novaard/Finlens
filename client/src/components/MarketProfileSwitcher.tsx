import { MarketProfileDialog } from "@/components/MarketProfileDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMarketProfile } from "@/contexts/MarketProfileContext";
import { cn } from "@/lib/utils";
import { Globe2 } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Header control for the reader's market profile.
 *
 * Opens itself once, on the first visit, because every number in the app reads
 * differently depending on the answer — leaving it unset would mean quietly
 * defaulting a reader in Jakarta to a US-centric view.
 */
export function MarketProfileSwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { isIndonesian } = useLanguage();
  const { home, watched, configured, entryOf, loading } = useMarketProfile();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Wait for the catalogue so the dialog opens with content, not skeletons.
    if (!configured && !loading) setOpen(true);
  }, [configured, loading]);

  const entry = entryOf(home);
  const label = entry ? entry.code : isIndonesian ? "Pilih" : "Set";

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
              !configured && "border-warn/40 text-warn",
              className,
            )}
            aria-label={isIndonesian ? "Atur pasar Anda" : "Set your markets"}
          >
            <Globe2 className="size-3.5" aria-hidden="true" />
            {!compact && (
              <span className="tabular">
                {label}
                {watched.length > 0 && <span className="text-muted-foreground"> +{watched.length}</span>}
              </span>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-64">
          {entry
            ? isIndonesian
              ? `Negara asal ${entry.name.id}${watched.length ? `, memantau ${watched.length} pasar lain` : ""}. Klik untuk mengubah.`
              : `Home market ${entry.name.en}${watched.length ? `, following ${watched.length} more` : ""}. Click to change.`
            : isIndonesian
              ? "Pilih negara Anda dan pasar yang ingin dipantau."
              : "Choose your country and the markets you follow."}
        </TooltipContent>
      </Tooltip>

      <MarketProfileDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
