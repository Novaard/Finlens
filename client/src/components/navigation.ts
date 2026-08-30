import {
  BookOpenText,
  Building2,
  CalendarDays,
  ChartCandlestick,
  FileText,
  FlaskConical,
  Globe2,
  LayoutDashboard,
  ListFilter,
  type LucideIcon,
  Repeat2,
  Sigma,
  TrendingUp,
  UsersRound,
  WalletCards,
} from "lucide-react";

export type NavItem = {
  path: string;
  icon: LucideIcon;
  label: { id: string; en: string };
  /** One-line purpose, shown in the sidebar tooltip and the command palette. */
  hint: { id: string; en: string };
};

export type NavSection = {
  id: string;
  label: { id: string; en: string };
  items: NavItem[];
};

/**
 * The single source of truth for FinLens navigation.
 *
 * Grouped by task rather than by data type so a newcomer can find things by
 * what they are trying to do. Both the sidebar and the command palette read
 * from here, so a new page appears in both by adding one entry.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "orient",
    label: { id: "Orientasi", en: "Orient" },
    items: [
      {
        path: "/",
        icon: LayoutDashboard,
        label: { id: "Ringkasan", en: "Overview" },
        hint: { id: "Kondisi pasar hari ini dalam satu layar", en: "Today's market condition on one screen" },
      },
      {
        path: "/global",
        icon: Globe2,
        label: { id: "Pasar Global", en: "Global Markets" },
        hint: { id: "Indeks per wilayah dan nada risiko lintas-wilayah", en: "Regional indices and cross-region risk tone" },
      },
      {
        path: "/report",
        icon: FileText,
        label: { id: "Laporan Harian", en: "Daily Brief" },
        hint: { id: "Ringkasan eksekutif, katalis, dan risiko", en: "Executive summary, catalysts, and risks" },
      },
    ],
  },
  {
    id: "analyse",
    label: { id: "Analisis", en: "Analyse" },
    items: [
      {
        path: "/markets",
        icon: ChartCandlestick,
        label: { id: "Instrumen", en: "Instruments" },
        hint: { id: "Chart, indikator teknikal, dan konteks per instrumen", en: "Charts, technical indicators, and per-instrument context" },
      },
      {
        path: "/screener",
        icon: ListFilter,
        label: { id: "Screener", en: "Screener" },
        hint: { id: "Saring instrumen dengan filter lanjutan", en: "Filter instruments with advanced criteria" },
      },
      {
        path: "/analysis",
        icon: Sigma,
        label: { id: "Analisis Kuantitatif", en: "Quant Analysis" },
        hint: {
          id: "Statistik risiko, indikator lanjutan, profil volume, dan skor fundamental",
          en: "Risk statistics, advanced indicators, volume profile, and fundamental scores",
        },
      },
      {
        path: "/research",
        icon: Building2,
        label: { id: "Riset Emiten", en: "Company Research" },
        hint: { id: "Fundamental, laporan keuangan, dan kualitas laba", en: "Fundamentals, financial statements, and earnings quality" },
      },
      {
        path: "/peers",
        icon: UsersRound,
        label: { id: "Bandingkan Peer", en: "Peer Compare" },
        hint: { id: "Sandingkan beberapa emiten pada metrik yang sama", en: "Line up several companies on the same metrics" },
      },
      {
        path: "/fx",
        icon: Repeat2,
        label: { id: "Lab FX", en: "FX Lab" },
        hint: { id: "Konversi, cross-rate, dan korelasi mata uang", en: "Conversion, cross rates, and currency correlation" },
      },
    ],
  },
  {
    id: "context",
    label: { id: "Konteks", en: "Context" },
    items: [
      {
        path: "/intelligence",
        icon: BookOpenText,
        label: { id: "Intelligence", en: "Intelligence" },
        hint: { id: "Berita terhubung ke instrumen dan dampaknya", en: "News linked to instruments and their impact" },
      },
      {
        path: "/flows",
        icon: FlaskConical,
        label: { id: "Aliran Dana", en: "Capital Flows" },
        hint: {
          id: "Sentimen pasar, order book, selisih antar-bursa, on-chain, dan rotasi narasi",
          en: "Market sentiment, order book, cross-venue gaps, on-chain, and narrative rotation",
        },
      },
      {
        path: "/earnings",
        icon: TrendingUp,
        label: { id: "Earnings", en: "Earnings" },
        hint: { id: "Riwayat dan agenda rilis laba", en: "Earnings history and upcoming releases" },
      },
      {
        path: "/calendar",
        icon: CalendarDays,
        label: { id: "Kalender", en: "Calendar" },
        hint: { id: "Rilis data ekonomi dan jadwal earnings", en: "Economic data releases and earnings schedule" },
      },
    ],
  },
  {
    id: "personal",
    label: { id: "Milik Saya", en: "Mine" },
    items: [
      {
        path: "/workspace",
        icon: WalletCards,
        label: { id: "Workspace", en: "Workspace" },
        hint: { id: "Watchlist, portofolio, dan alert harga", en: "Watchlist, portfolio, and price alerts" },
      },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap(section => section.items);

export const findNavItem = (path: string) => ALL_NAV_ITEMS.find(item => item.path === path);
