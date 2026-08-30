import { CommandPaletteProvider } from "@/components/CommandPalette";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import DashboardLayout from "./components/DashboardLayout";
import ErrorBoundary from "./components/ErrorBoundary";
import { CurrencyProvider } from "./contexts/CurrencyContext";
import { MarketProfileProvider, useMarketProfile } from "./contexts/MarketProfileContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import Analysis from "./pages/Analysis";
import Calendar from "./pages/Calendar";
import Earnings from "./pages/Earnings";
import Flows from "./pages/Flows";
import FxLab from "./pages/FxLab";
import GlobalMarkets from "./pages/GlobalMarkets";
import Home from "./pages/Home";
import Intelligence from "./pages/Intelligence";
import Markets from "./pages/Markets";
import Peers from "./pages/Peers";
import Report from "./pages/Report";
import Research from "./pages/Research";
import Screener from "./pages/Screener";
import Workspace from "./pages/Workspace";

const ROUTES = [
  { path: "/", component: Home },
  { path: "/markets", component: Markets },
  { path: "/screener", component: Screener },
  { path: "/analysis", component: Analysis },
  { path: "/flows", component: Flows },
  { path: "/global", component: GlobalMarkets },
  { path: "/intelligence", component: Intelligence },
  { path: "/fx", component: FxLab },
  { path: "/calendar", component: Calendar },
  { path: "/workspace", component: Workspace },
  { path: "/report", component: Report },
  { path: "/research", component: Research },
  { path: "/earnings", component: Earnings },
  { path: "/peers", component: Peers },
];

function Router() {
  return (
    <Switch>
      {ROUTES.map(({ path, component: Page }) => (
        <Route key={path} path={path}>
          <DashboardLayout>
            <Page />
          </DashboardLayout>
        </Route>
      ))}
      {/* The fallback gets the same chrome as every other route, so a mistyped
          URL leaves the reader with navigation instead of a dead end. */}
      <Route>
        <DashboardLayout>
          <NotFound />
        </DashboardLayout>
      </Route>
    </Switch>
  );
}

/**
 * Bridges the market profile into the currency layer.
 *
 * The reader's home market decides which currency amounts default to, so the
 * profile has to be resolved before the currency provider mounts.
 */
function CurrencyFromProfile({ children }: { children: React.ReactNode }) {
  const { homeCurrency } = useMarketProfile();
  return <CurrencyProvider homeCurrency={homeCurrency}>{children}</CurrencyProvider>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="terminal">
        <LanguageProvider>
          <MarketProfileProvider>
            <CurrencyFromProfile>
              <TooltipProvider>
                <CommandPaletteProvider>
                  <Toaster />
                  <Router />
                </CommandPaletteProvider>
              </TooltipProvider>
            </CurrencyFromProfile>
          </MarketProfileProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
