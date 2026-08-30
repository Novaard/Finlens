import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * FinLens theming.
 *
 * A theme is a named palette defined in `index.css` under `[data-theme]`. Each
 * one declares whether it is dark or light, which is stamped separately as
 * `[data-appearance]` and drives the `dark:` variant used by the shadcn
 * primitives. `"system"` is not a palette — it follows the OS and resolves to
 * `terminal` or `light`.
 */

export const THEMES = [
  {
    id: "terminal",
    appearance: "dark",
    label: { en: "Terminal", id: "Terminal" },
    hint: { en: "Near-black with an emerald instrument", id: "Nyaris hitam dengan aksen emerald" },
    swatch: ["oklch(0.135 0.014 264)", "oklch(0.79 0.14 163)"],
  },
  {
    id: "midnight",
    appearance: "dark",
    label: { en: "Midnight", id: "Tengah Malam" },
    hint: { en: "Deep navy, calmer for long sessions", id: "Biru tua, lebih tenang untuk sesi panjang" },
    swatch: ["oklch(0.145 0.028 265)", "oklch(0.72 0.15 252)"],
  },
  {
    id: "graphite",
    appearance: "dark",
    label: { en: "Graphite", id: "Grafit" },
    hint: { en: "Neutral greys with amber accents", id: "Abu netral dengan aksen amber" },
    swatch: ["oklch(0.155 0.003 250)", "oklch(0.8 0.13 76)"],
  },
  {
    id: "light",
    appearance: "light",
    label: { en: "Daylight", id: "Terang" },
    hint: { en: "Bright workspace, emerald instrument", id: "Ruang kerja terang, aksen emerald" },
    swatch: ["oklch(0.98 0.005 250)", "oklch(0.5 0.13 164)"],
  },
  {
    id: "paper",
    appearance: "light",
    label: { en: "Paper", id: "Kertas" },
    hint: { en: "Warm and low-glare, indigo instrument", id: "Hangat dan minim silau, aksen indigo" },
    swatch: ["oklch(0.975 0.012 88)", "oklch(0.48 0.16 266)"],
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export type ThemePreference = ThemeId | "system";
type Appearance = "dark" | "light";

const THEME_IDS = THEMES.map(theme => theme.id) as readonly ThemeId[];
const STORAGE_KEY = "finlens-theme";

/** Which palette `system` resolves to in each OS appearance. */
const SYSTEM_DARK: ThemeId = "terminal";
const SYSTEM_LIGHT: ThemeId = "light";

const isThemeId = (value: unknown): value is ThemeId => THEME_IDS.includes(value as ThemeId);
const isPreference = (value: unknown): value is ThemePreference => value === "system" || isThemeId(value);

/**
 * Legacy values: the previous implementation stored only `terminal | light |
 * system`, so stored preferences stay valid and need no migration.
 */
function readInitialPreference(fallback: ThemePreference): ThemePreference {
  if (typeof window === "undefined") return fallback;
  const queryTheme = new URLSearchParams(window.location.search).get("theme");
  if (isPreference(queryTheme)) return queryTheme;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isPreference(stored)) return stored;
  } catch {
    // localStorage can be unavailable in private browsing or sandboxed frames.
  }
  return fallback;
}

type ThemeContextValue = {
  /** What the user chose, which may be `"system"`. */
  preference: ThemePreference;
  /** The palette actually applied. Never `"system"`. */
  theme: ThemeId;
  appearance: Appearance;
  isDark: boolean;
  setTheme: (preference: ThemePreference) => void;
  /** Cycles dark → light within the current appearance family. */
  toggleAppearance: () => void;
  themes: typeof THEMES;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({
  children,
  defaultTheme = "terminal",
}: {
  children: React.ReactNode;
  defaultTheme?: ThemePreference;
}) {
  const [preference, setPreference] = useState<ThemePreference>(() => readInitialPreference(defaultTheme));
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setSystemPrefersDark(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const theme: ThemeId = preference === "system" ? (systemPrefersDark ? SYSTEM_DARK : SYSTEM_LIGHT) : preference;
  const appearance: Appearance = THEMES.find(entry => entry.id === theme)?.appearance ?? "dark";

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = appearance;
    // The shadcn primitives key off a `.dark` class rather than the attribute.
    root.classList.toggle("dark", appearance === "dark");
    // Lets the browser paint form controls and scrollbars to match.
    root.style.colorScheme = appearance;
  }, [theme, appearance]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Persisting the preference is best-effort.
    }
  }, [preference]);

  const setTheme = useCallback((next: ThemePreference) => {
    // Tint the crossfade only while the palette actually swaps, so the rest of
    // the app is not permanently paying for a global transition rule.
    const root = document.documentElement;
    root.classList.add("theme-transition");
    window.setTimeout(() => root.classList.remove("theme-transition"), 220);
    setPreference(next);
  }, []);

  const toggleAppearance = useCallback(() => {
    setTheme(appearance === "dark" ? SYSTEM_LIGHT : SYSTEM_DARK);
  }, [appearance, setTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, theme, appearance, isDark: appearance === "dark", setTheme, toggleAppearance, themes: THEMES }),
    [preference, theme, appearance, setTheme, toggleAppearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
