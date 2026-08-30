import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type Locale = "id-ID" | "en-US";
type LanguageContextValue = { locale: Locale; setLocale: (locale: Locale) => void; t: (key: string) => string; isIndonesian: boolean };

const copy: Record<Locale, Record<string, string>> = {
  "id-ID": { workspace: "Workspace", overview: "Ringkasan", markets: "Pasar", research: "Riset Perusahaan", peers: "Perbandingan Peer", earnings: "Pelacak Earnings", intelligence: "Intelligence", fx: "Lab FX", report: "Summary Report", calendar: "Kalender Event", portfolio: "Workspace Saya", live: "Layanan data live", guest: "Mode tamu", signIn: "Masuk", signOut: "Keluar", language: "Bahasa", theme: "Tema", terminal: "Terminal gelap", light: "Workspace terang", system: "Ikuti sistem", global: "Pasar global" },
  "en-US": { workspace: "Workspace", overview: "Overview", markets: "Markets", research: "Company Research", peers: "Peer Compare", earnings: "Earnings Tracker", intelligence: "Intelligence", fx: "FX Lab", report: "Summary Report", calendar: "Event Calendar", portfolio: "My Workspace", live: "Live data services", guest: "Guest mode", signIn: "Sign in", signOut: "Sign out", language: "Language", theme: "Theme", terminal: "Dark terminal", light: "Light workspace", system: "Follow system", global: "Global markets" },
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

/**
 * Reads the stored locale without assuming storage is reachable.
 *
 * `localStorage` THROWS rather than returning null when site data is blocked --
 * a sandboxed iframe, Safari's private mode, or third-party cookie blocking.
 * `LanguageProvider` sits above the router, so an unguarded read took the whole
 * terminal down to the error boundary.
 */
function readInitialLocale(): Locale {
  try {
    const queryLocale = new URLSearchParams(window.location.search).get("locale");
    if (queryLocale === "en-US" || queryLocale === "id-ID") return queryLocale;
    const stored = localStorage.getItem("finlens-locale");
    return stored === "en-US" || stored === "id-ID" ? stored : "id-ID";
  } catch {
    return "id-ID";
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>(readInitialLocale);
  useEffect(() => {
    try {
      localStorage.setItem("finlens-locale", locale);
    } catch {
      // Persisting the choice is best-effort; the session still works without it.
    }
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo(() => ({ locale, setLocale, t: (key: string) => copy[locale][key] ?? key, isIndonesian: locale === "id-ID" }), [locale]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
