import ErrorBoundary from "@/components/ErrorBoundary";
import { SignInDialog } from "@/components/SignInDialog";
import { useCommandPalette } from "@/components/CommandPalette";
import { NAV_SECTIONS, findNavItem } from "@/components/navigation";
import { CurrencySwitcher } from "@/components/CurrencySwitcher";
import { MarketProfileSwitcher } from "@/components/MarketProfileSwitcher";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/useMobile";
import { cn } from "@/lib/utils";
import { Activity, Check, ChevronRight, Languages, LogIn, LogOut, PanelLeft, Search } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { useLocation } from "wouter";

/** Remembers which navigation sections the reader folded away. */
const NAV_SECTIONS_KEY = "finlens-nav-sections";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "260px" } as CSSProperties}>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </SidebarProvider>
  );
}

/**
 * Opens the command palette. Rendered as a fake input rather than a button so
 * it reads as "search" at a glance, which is where users look first.
 */
function SearchTrigger({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { open } = useCommandPalette();
  const { isIndonesian } = useLanguage();
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const label = isIndonesian ? "Cari instrumen, halaman, pengaturan…" : "Search instruments, pages, settings…";

  return (
    <button
      type="button"
      onClick={open}
      // Collapses to an icon-only button where the header has no room for the
      // placeholder, which would otherwise truncate to an unreadable stub.
      aria-label={compact ? label : undefined}
      className={cn(
        "group flex h-9 items-center rounded-lg border border-border bg-surface text-left text-xs text-muted-foreground transition-colors hover:border-border-strong hover:bg-accent",
        compact ? "w-9 justify-center" : "gap-2 px-3",
        className,
      )}
    >
      <Search className="size-3.5 shrink-0" aria-hidden="true" />
      {!compact && (
        <>
          <span className="flex-1 truncate">{label}</span>
          <kbd className="hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium sm:inline-block">
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </>
      )}
    </button>
  );
}

function LanguageSwitcher() {
  const { locale, setLocale, isIndonesian } = useLanguage();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            aria-label={isIndonesian ? "Ganti bahasa" : "Change language"}
          >
            <Languages className="size-3.5" aria-hidden="true" />
            <span>{isIndonesian ? "ID" : "EN"}</span>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{isIndonesian ? "Bahasa antarmuka" : "Interface language"}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setLocale("id-ID")} className="gap-2">
          <span className="flex-1 text-xs">Bahasa Indonesia</span>
          {locale === "id-ID" && <Check className="size-3.5 text-primary" aria-hidden="true" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setLocale("en-US")} className="gap-2">
          <span className="flex-1 text-xs">English</span>
          {locale === "en-US" && <Check className="size-3.5 text-primary" aria-hidden="true" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [signInOpen, setSignInOpen] = useState(false);

  /**
   * Which navigation sections are open.
   *
   * Absent means open, so a new section added later shows up rather than
   * hiding. Persisting is best-effort: `localStorage` throws outright when site
   * data is blocked.
   */
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(NAV_SECTIONS_KEY) ?? "{}");
      return stored && typeof stored === "object" ? (stored as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const toggleSection = (id: string) => {
    setOpenSections(current => {
      const next = { ...current, [id]: current[id] === false };
      try {
        localStorage.setItem(NAV_SECTIONS_KEY, JSON.stringify(next));
      } catch {
        // Remembering the layout is a convenience, not a requirement.
      }
      return next;
    });
  };
  const { isIndonesian, t } = useLanguage();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const isMobile = useIsMobile();
  const language = isIndonesian ? "id" : "en";
  const activeItem = findNavItem(location);

  return (
    <>
      <Sidebar collapsible="icon" className="border-r border-sidebar-border">
        <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-2.5">
          <div className="flex w-full items-center gap-2.5">
            <button
              onClick={toggleSidebar}
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-primary transition-colors hover:bg-accent"
              aria-label={isIndonesian ? "Buka atau tutup navigasi" : "Toggle navigation"}
            >
              <PanelLeft className="size-4" aria-hidden="true" />
            </button>
            {!isCollapsed && (
              <div className="flex min-w-0 flex-col">
                <span className="text-sm font-extrabold tracking-tight">FINLENS</span>
                <span className="text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  {isIndonesian ? "Terminal intelijen pasar" : "Market intelligence terminal"}
                </span>
              </div>
            )}
          </div>
        </SidebarHeader>

        <SidebarContent className="gap-0 px-2 py-2">
          {NAV_SECTIONS.map(section => {
            const isOpen = openSections[section.id] !== false;
            const holdsActivePage = section.items.some(item => item.path === location);
            return (
              // `shrink-0` is load-bearing: without it this flex child is
              // compressed rather than scrolled once the menu outgrows the
              // viewport, and the group label lands on top of the item above it.
              <SidebarGroup key={section.id} className="shrink-0 px-0 py-0.5">
                {!isCollapsed && (
                  <SidebarGroupLabel asChild>
                    <button
                      type="button"
                      onClick={() => toggleSection(section.id)}
                      aria-expanded={isOpen}
                      className="group/label flex h-7 w-full items-center gap-1 rounded-md px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                    >
                      <ChevronRight
                        className={cn("size-3 shrink-0 transition-transform", isOpen && "rotate-90")}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 truncate">{section.label[language]}</span>
                      {/* A folded section that holds the current page still says so. */}
                      {!isOpen && holdsActivePage && (
                        <span className="ml-auto size-1.5 shrink-0 rounded-full bg-sidebar-primary" aria-hidden="true" />
                      )}
                    </button>
                  </SidebarGroupLabel>
                )}
                {(isOpen || isCollapsed) && (
                  <SidebarMenu className="gap-0.5">
                    {section.items.map(item => {
                      const isActive = location === item.path;
                      return (
                        <SidebarMenuItem key={item.path}>
                          <SidebarMenuButton
                            isActive={isActive}
                            onClick={() => setLocation(item.path)}
                            tooltip={`${item.label[language]} — ${item.hint[language]}`}
                            className={cn(
                              "h-8 rounded-lg px-2.5 text-[13px] font-medium transition-colors",
                              "data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground",
                            )}
                          >
                            <item.icon
                              className={cn("size-4", isActive ? "text-sidebar-primary" : "text-muted-foreground")}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label[language]}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                )}
              </SidebarGroup>
            );
          })}
        </SidebarContent>

        <SidebarFooter className="gap-2 border-t border-sidebar-border p-2">
          {/* One line rather than a card. The provider list is reference
              material and was costing the menu about fifty pixels of height on
              the screens where height was already the problem. */}
          {!isCollapsed && (
            <p
              className="flex items-center gap-1.5 px-1 text-[10px] text-muted-foreground"
              title="Yahoo · Frankfurter · CNBC · Fed · ECB · Kontan"
            >
              <Activity className="size-3 shrink-0 animate-pulse text-bull" aria-hidden="true" />
              <span className="truncate">{t("live")}</span>
            </p>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left transition-colors hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center">
              <Avatar className="size-8 shrink-0 border border-border">
                <AvatarFallback className="bg-sidebar-accent text-[11px] font-semibold text-sidebar-primary">
                  {user?.name?.charAt(0).toUpperCase() ?? "F"}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <p className="truncate text-xs font-medium leading-none">{user?.name || t("guest")}</p>
                <p className="mt-1 truncate text-[10px] text-muted-foreground">
                  {user?.email || (isIndonesian ? "Masuk untuk fitur personal" : "Sign in for personal tools")}
                </p>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {user ? (
                <DropdownMenuItem onClick={logout} className="cursor-pointer text-destructive focus:text-destructive">
                  <LogOut className="mr-2 size-4" aria-hidden="true" />
                  {t("signOut")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => setSignInOpen(true)} className="cursor-pointer">
                  <LogIn className="mr-2 size-4" aria-hidden="true" />
                  {t("signIn")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      <a
        href="#finlens-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground"
      >
        {isIndonesian ? "Lewati ke konten utama" : "Skip to main content"}
      </a>
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-xl lg:px-4">
          {isMobile && <SidebarTrigger className="size-8 shrink-0 rounded-lg" />}
          {isMobile && activeItem && (
            <span className="truncate text-sm font-semibold">{activeItem.label[language]}</span>
          )}
          <SearchTrigger compact={isMobile} className={cn("min-w-0", isMobile ? "ml-auto" : "w-full max-w-md")} />
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <MarketProfileSwitcher compact={isMobile} />
            <CurrencySwitcher compact={isMobile} />
            <LanguageSwitcher />
            <ThemeSwitcher compact={isMobile} />
          </div>
        </header>

        <main id="finlens-main" className="min-w-0 flex-1 p-3 lg:p-4">
          {/* A second boundary around the page only. A panel that throws leaves
              the sidebar and header usable instead of blanking the terminal. */}
          <div className="mx-auto w-full max-w-[var(--page-max)]">
            <ErrorBoundary compact>{children}</ErrorBoundary>
          </div>
        </main>
      </SidebarInset>

      <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />
    </>
  );
}
