import { trpc } from "@/lib/trpc";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Who the reader is, in market terms.
 *
 * FinLens is useless as a generic world terminal: someone in Jakarta cares
 * about the IHSG, the rupiah, and Bank Indonesia; someone in Frankfurt cares
 * about the DAX and the ECB. So the reader states their home market and any
 * other markets they follow, and the app orients around that answer — which
 * board comes first, which currency amounts are shown in, which news and
 * economic events are treated as local rather than foreign.
 *
 * The choice is explicit, never inferred silently. FinLens can *suggest* a home
 * market from the browser time zone, but the reader confirms it before anything
 * is stored, because getting this wrong changes every number they read.
 */

const HOME_KEY = "finlens-home-market";
const WATCHED_KEY = "finlens-watched-markets";
const ONBOARDED_KEY = "finlens-market-profile-set";

/**
 * Time zone to country, for the *suggestion* only.
 *
 * Only zones that map unambiguously to one market in the catalogue are listed.
 * A zone that is missing simply means no suggestion, which is a better outcome
 * than a confident wrong guess.
 */
const ZONE_TO_MARKET: Record<string, string> = {
  "Asia/Jakarta": "ID",
  "Asia/Pontianak": "ID",
  "Asia/Makassar": "ID",
  "Asia/Jayapura": "ID",
  "Asia/Singapore": "SG",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Bangkok": "TH",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Saigon": "VN",
  "Asia/Tokyo": "JP",
  "Asia/Hong_Kong": "HK",
  "Asia/Shanghai": "CN",
  "Asia/Chongqing": "CN",
  "Asia/Seoul": "KR",
  "Asia/Taipei": "TW",
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU",
  "Australia/Perth": "AU",
  "Pacific/Auckland": "NZ",
  "Europe/London": "GB",
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Amsterdam": "NL",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Zurich": "CH",
  "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO",
  "Europe/Warsaw": "PL",
  "Europe/Istanbul": "TR",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Sao_Paulo": "BR",
  "America/Mexico_City": "MX",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Santiago": "CL",
  "Asia/Riyadh": "SA",
  "Asia/Dubai": "AE",
  "Asia/Qatar": "QA",
  "Africa/Johannesburg": "ZA",
  "Africa/Cairo": "EG",
  "Asia/Jerusalem": "IL",
};

export type MarketCatalogueEntry = {
  code: string;
  name: { id: string; en: string };
  region: string;
  currency: string;
  exchange: string;
  timeZone: string;
  session: { open: string; close: string };
  benchmark: string | null;
  benchmarkLabel: string | null;
  tickerSuffix: string | null;
  benchmarkAvailable: boolean;
};

type MarketProfileValue = {
  /** ISO code of the reader's own country, or null before they have said. */
  home: string | null;
  /** Other markets the reader follows, in the order they chose them. */
  watched: string[];
  /** Home first, then the watched list — the order every board should use. */
  ordered: string[];
  /** True once the reader has confirmed a profile. */
  configured: boolean;
  /** Suggested home market from the browser time zone; never auto-applied. */
  suggestion: string | null;
  catalogue: MarketCatalogueEntry[];
  entryOf: (code: string | null | undefined) => MarketCatalogueEntry | null;
  /** The home market's currency, which seeds the display-currency default. */
  homeCurrency: string | null;
  setHome: (code: string) => void;
  toggleWatched: (code: string) => void;
  setProfile: (home: string, watched: string[]) => void;
  /** Clears the stored profile so the reader is asked again. */
  reset: () => void;
  loading: boolean;
};

const MarketProfileContext = createContext<MarketProfileValue | undefined>(undefined);

function readStored(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Persisting the profile is best-effort; the session still works without it.
  }
}

function detectSuggestion(): string | null {
  if (typeof Intl === "undefined") return null;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return ZONE_TO_MARKET[zone] ?? null;
  } catch {
    return null;
  }
}

export function MarketProfileProvider({ children }: { children: React.ReactNode }) {
  const [home, setHomeState] = useState<string | null>(() => readStored(HOME_KEY));
  const [watched, setWatchedState] = useState<string[]>(() => {
    const raw = readStored(WATCHED_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((code): code is string => typeof code === "string") : [];
    } catch {
      return [];
    }
  });
  const [configured, setConfigured] = useState(() => readStored(ONBOARDED_KEY) === "1");
  const [suggestion] = useState(detectSuggestion);

  // Metadata only, so it is cheap and stays cached for the session.
  const catalogueQuery = trpc.profile.catalogue.useQuery(undefined, {
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const catalogue = useMemo<MarketCatalogueEntry[]>(
    () => catalogueQuery.data?.markets ?? [],
    [catalogueQuery.data],
  );

  useEffect(() => write(HOME_KEY, home), [home]);
  useEffect(() => write(WATCHED_KEY, JSON.stringify(watched)), [watched]);
  useEffect(() => write(ONBOARDED_KEY, configured ? "1" : null), [configured]);

  const setHome = useCallback((code: string) => {
    const next = code.toUpperCase();
    setHomeState(next);
    // A market cannot be both home and "also watched" — that would show it twice.
    setWatchedState(current => current.filter(entry => entry !== next));
    setConfigured(true);
  }, []);

  const toggleWatched = useCallback((code: string) => {
    const next = code.toUpperCase();
    setWatchedState(current =>
      current.includes(next) ? current.filter(entry => entry !== next) : [...current, next],
    );
  }, []);

  const setProfile = useCallback((nextHome: string, nextWatched: string[]) => {
    const homeCode = nextHome.toUpperCase();
    setHomeState(homeCode);
    setWatchedState(Array.from(new Set(nextWatched.map(code => code.toUpperCase()))).filter(code => code !== homeCode));
    setConfigured(true);
  }, []);

  const reset = useCallback(() => {
    setHomeState(null);
    setWatchedState([]);
    setConfigured(false);
  }, []);

  const entryOf = useCallback(
    (code: string | null | undefined) =>
      code ? catalogue.find(entry => entry.code === code.toUpperCase()) ?? null : null,
    [catalogue],
  );

  const value = useMemo<MarketProfileValue>(() => {
    const ordered = home ? [home, ...watched.filter(code => code !== home)] : watched;
    return {
      home,
      watched,
      ordered,
      configured,
      suggestion,
      catalogue,
      entryOf,
      homeCurrency: entryOf(home)?.currency ?? null,
      setHome,
      toggleWatched,
      setProfile,
      reset,
      loading: catalogueQuery.isLoading,
    };
  }, [home, watched, configured, suggestion, catalogue, entryOf, setHome, toggleWatched, setProfile, reset, catalogueQuery.isLoading]);

  return <MarketProfileContext.Provider value={value}>{children}</MarketProfileContext.Provider>;
}

export function useMarketProfile() {
  const context = useContext(MarketProfileContext);
  if (!context) throw new Error("useMarketProfile must be used within MarketProfileProvider");
  return context;
}
