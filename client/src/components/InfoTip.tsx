import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import { HelpCircle } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Explains a metric in place, in the reader's language.
 *
 * Every tooltip carries the whole explanation: the plain-language reading, the
 * precise definition, the formula FinLens actually computes, and the source.
 * There is no audience switch gating any of it -- a reader who opens a tooltip
 * has already asked for the detail, and hiding the formula behind a mode only
 * meant the people who needed it never found it.
 *
 * The trigger is a real focusable button so the explanation is reachable by
 * keyboard and on touch, where hover does not exist.
 */
export function InfoTip({
  term,
  children,
  className,
  side = "top",
}: {
  term: GlossaryKey;
  /** Optional custom trigger. Defaults to a small help icon. */
  children?: ReactNode;
  className?: string;
  side?: "top" | "right" | "bottom" | "left";
}) {
  const { isIndonesian } = useLanguage();
  const entry = GLOSSARY[term];
  const language = isIndonesian ? "id" : "en";

  const label = entry.term[language];
  const plain = entry.beginner[language];
  const precise = entry.expert[language];

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {children ? (
          <button
            type="button"
            className={cn(
              "cursor-help border-b border-dotted border-muted-foreground/50 text-left decoration-dotted underline-offset-4 transition-colors hover:border-foreground/60",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
            aria-label={isIndonesian ? `Penjelasan: ${label}` : `Explain: ${label}`}
          >
            {children}
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              // The icon stays 16px, but a pseudo-element extends the pointer
              // target to comfortably clear the 24px minimum. Growing the icon
              // itself would coarsen every dense metric row it sits in.
              "before:absolute before:-inset-2 before:content-['']",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
            aria-label={isIndonesian ? `Penjelasan: ${label}` : `Explain: ${label}`}
          >
            <HelpCircle className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-xs space-y-2 p-3 text-left">
        <p className="text-xs font-semibold text-popover-foreground">{label}</p>
        <p className="text-[11px] leading-relaxed text-popover-foreground/85">{plain}</p>
        <p className="border-t border-border/60 pt-2 text-[11px] leading-relaxed text-popover-foreground/70">{precise}</p>
        {entry.formula && (
          <p className="font-mono text-[10px] leading-relaxed text-muted-foreground">{entry.formula}</p>
        )}
        {entry.source && (
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {isIndonesian ? "Sumber" : "Source"}: {entry.source}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A metric label with its explanation attached — the standard way to caption a
 * number anywhere in FinLens.
 */
export function MetricLabel({
  term,
  children,
  className,
}: {
  term: GlossaryKey;
  children?: ReactNode;
  className?: string;
}) {
  const { isIndonesian } = useLanguage();
  const entry = GLOSSARY[term];
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span>{children ?? entry.term[isIndonesian ? "id" : "en"]}</span>
      <InfoTip term={term} />
    </span>
  );
}

/**
 * A short plain-language line explaining what a surface is for, or what it is
 * deliberately not claiming.
 *
 * These used to render only in a "beginner" mode. That hid the disclaimers --
 * exactly the sentences a professional reader also needs in order to know what
 * a heuristic label does and does not assert -- so they are now always shown.
 */
export function PlainNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[11px] leading-relaxed text-muted-foreground", className)}>{children}</p>;
}
