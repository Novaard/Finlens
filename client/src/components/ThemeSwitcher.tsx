import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { THEMES, useTheme } from "@/contexts/ThemeContext";
import { cn } from "@/lib/utils";
import { Check, Monitor, Moon, Sun } from "lucide-react";

/** Two-colour chip previewing a palette's surface and instrument colour. */
function Swatch({ colors }: { colors: readonly [string, string] | readonly string[] }) {
  return (
    <span
      className="flex size-5 shrink-0 overflow-hidden rounded-md border border-border-strong"
      aria-hidden="true"
    >
      <span className="w-1/2" style={{ background: colors[0] }} />
      <span className="w-1/2" style={{ background: colors[1] }} />
    </span>
  );
}

export function ThemeSwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { preference, isDark, setTheme } = useTheme();
  const { isIndonesian } = useLanguage();

  const activeLabel =
    preference === "system"
      ? isIndonesian ? "Ikuti sistem" : "Follow system"
      : THEMES.find(theme => theme.id === preference)?.label[isIndonesian ? "id" : "en"];

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
              className,
            )}
            aria-label={isIndonesian ? "Ganti tema" : "Change theme"}
          >
            {isDark ? <Moon className="size-3.5" aria-hidden="true" /> : <Sun className="size-3.5" aria-hidden="true" />}
            {!compact && <span className="hidden sm:inline">{activeLabel}</span>}
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{isIndonesian ? "Tema tampilan" : "Display theme"}</TooltipContent>
      </Tooltip>

      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {isIndonesian ? "Tema gelap" : "Dark themes"}
        </DropdownMenuLabel>
        {THEMES.filter(theme => theme.appearance === "dark").map(theme => (
          <DropdownMenuItem key={theme.id} onClick={() => setTheme(theme.id)} className="gap-2.5">
            <Swatch colors={theme.swatch} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">{theme.label[isIndonesian ? "id" : "en"]}</span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {theme.hint[isIndonesian ? "id" : "en"]}
              </span>
            </span>
            {preference === theme.id && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {isIndonesian ? "Tema terang" : "Light themes"}
        </DropdownMenuLabel>
        {THEMES.filter(theme => theme.appearance === "light").map(theme => (
          <DropdownMenuItem key={theme.id} onClick={() => setTheme(theme.id)} className="gap-2.5">
            <Swatch colors={theme.swatch} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">{theme.label[isIndonesian ? "id" : "en"]}</span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {theme.hint[isIndonesian ? "id" : "en"]}
              </span>
            </span>
            {preference === theme.id && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setTheme("system")} className="gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-border-strong">
            <Monitor className="size-3" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium">{isIndonesian ? "Ikuti sistem" : "Follow system"}</span>
            <span className="block truncate text-[10px] text-muted-foreground">
              {isIndonesian ? "Terminal saat gelap, Terang saat terang" : "Terminal when dark, Daylight when light"}
            </span>
          </span>
          {preference === "system" && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
