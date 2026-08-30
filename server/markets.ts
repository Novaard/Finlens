/**
 * The market (country) catalogue behind the FinLens user profile.
 *
 * A reader tells FinLens which country they are in and which other countries
 * they follow; everything user-facing then orients around that choice — the
 * benchmark shown first, the currency figures are converted into, the exchange
 * session labels, the news and calendar emphasis.
 *
 * Entries are metadata only. Symbols follow Yahoo Finance conventions and every
 * number attached to them at runtime comes from a provider. A market whose
 * index has no free quote is still listed, with `benchmark: null`, so a reader
 * from that country can still select it honestly instead of being told their
 * country does not exist.
 */

export type MarketRegion = "asia-pacific" | "europe" | "americas" | "middle-east-africa";

export type MarketEntry = {
  /** ISO 3166-1 alpha-2 — stable, and what flag and locale lookups key off. */
  code: string;
  name: { id: string; en: string };
  region: MarketRegion;
  /** ISO 4217 currency of the domestic exchange. */
  currency: string;
  /** Primary exchange, as a reader would name it. */
  exchange: string;
  /** IANA zone, used to say whether the session is open in the reader's terms. */
  timeZone: string;
  /** Local trading session in exchange time, 24h. */
  session: { open: string; close: string };
  /** Headline index, or null where no free quote exists. */
  benchmark: string | null;
  benchmarkLabel: string | null;
  /** Yahoo FX symbol for USD to local, used to source a conversion rate. */
  fxSymbol: string | null;
  /** Yahoo ticker suffix for domestic listings, where one exists. */
  tickerSuffix: string | null;
};

const market = (
  code: string,
  id: string,
  en: string,
  region: MarketRegion,
  currency: string,
  exchange: string,
  timeZone: string,
  open: string,
  close: string,
  benchmark: string | null,
  benchmarkLabel: string | null,
  tickerSuffix: string | null,
): MarketEntry => ({
  code,
  name: { id, en },
  region,
  currency,
  exchange,
  timeZone,
  session: { open, close },
  benchmark,
  benchmarkLabel,
  fxSymbol: currency === "USD" ? null : `USD${currency}=X`,
  tickerSuffix,
});

export const MARKETS: MarketEntry[] = [
  // ------------------------------------------------------------ Asia-Pacific
  market("ID", "Indonesia", "Indonesia", "asia-pacific", "IDR", "Bursa Efek Indonesia (IDX)", "Asia/Jakarta", "09:00", "15:50", "^JKSE", "IDX Composite (IHSG)", ".JK"),
  market("SG", "Singapura", "Singapore", "asia-pacific", "SGD", "Singapore Exchange (SGX)", "Asia/Singapore", "09:00", "17:00", "^STI", "Straits Times Index", ".SI"),
  market("MY", "Malaysia", "Malaysia", "asia-pacific", "MYR", "Bursa Malaysia", "Asia/Kuala_Lumpur", "09:00", "17:00", "^KLSE", "FTSE Bursa Malaysia KLCI", ".KL"),
  market("TH", "Thailand", "Thailand", "asia-pacific", "THB", "Stock Exchange of Thailand", "Asia/Bangkok", "10:00", "16:30", "^SET.BK", "SET Index", ".BK"),
  market("PH", "Filipina", "Philippines", "asia-pacific", "PHP", "Philippine Stock Exchange", "Asia/Manila", "09:30", "15:30", "PSEI.PS", "PSEi", ".PS"),
  market("VN", "Vietnam", "Vietnam", "asia-pacific", "VND", "Ho Chi Minh Stock Exchange", "Asia/Ho_Chi_Minh", "09:00", "15:00", null, null, ".VN"),
  market("JP", "Jepang", "Japan", "asia-pacific", "JPY", "Tokyo Stock Exchange", "Asia/Tokyo", "09:00", "15:30", "^N225", "Nikkei 225", ".T"),
  market("HK", "Hong Kong", "Hong Kong", "asia-pacific", "HKD", "Hong Kong Exchanges (HKEX)", "Asia/Hong_Kong", "09:30", "16:00", "^HSI", "Hang Seng Index", ".HK"),
  market("CN", "Tiongkok", "China", "asia-pacific", "CNY", "Shanghai Stock Exchange", "Asia/Shanghai", "09:30", "15:00", "000001.SS", "SSE Composite", ".SS"),
  market("KR", "Korea Selatan", "South Korea", "asia-pacific", "KRW", "Korea Exchange (KRX)", "Asia/Seoul", "09:00", "15:30", "^KS11", "KOSPI", ".KS"),
  market("TW", "Taiwan", "Taiwan", "asia-pacific", "TWD", "Taiwan Stock Exchange", "Asia/Taipei", "09:00", "13:30", "^TWII", "TAIEX", ".TW"),
  market("IN", "India", "India", "asia-pacific", "INR", "National Stock Exchange of India", "Asia/Kolkata", "09:15", "15:30", "^NSEI", "NIFTY 50", ".NS"),
  market("AU", "Australia", "Australia", "asia-pacific", "AUD", "Australian Securities Exchange", "Australia/Sydney", "10:00", "16:00", "^AXJO", "S&P/ASX 200", ".AX"),
  market("NZ", "Selandia Baru", "New Zealand", "asia-pacific", "NZD", "NZX", "Pacific/Auckland", "10:00", "16:45", "^NZ50", "S&P/NZX 50", ".NZ"),
  // ------------------------------------------------------------------ Europe
  market("GB", "Inggris", "United Kingdom", "europe", "GBP", "London Stock Exchange", "Europe/London", "08:00", "16:30", "^FTSE", "FTSE 100", ".L"),
  market("DE", "Jerman", "Germany", "europe", "EUR", "Deutsche Boerse (Xetra)", "Europe/Berlin", "09:00", "17:30", "^GDAXI", "DAX", ".DE"),
  market("FR", "Prancis", "France", "europe", "EUR", "Euronext Paris", "Europe/Paris", "09:00", "17:30", "^FCHI", "CAC 40", ".PA"),
  market("NL", "Belanda", "Netherlands", "europe", "EUR", "Euronext Amsterdam", "Europe/Amsterdam", "09:00", "17:30", "^AEX", "AEX", ".AS"),
  market("ES", "Spanyol", "Spain", "europe", "EUR", "Bolsa de Madrid", "Europe/Madrid", "09:00", "17:30", "^IBEX", "IBEX 35", ".MC"),
  market("IT", "Italia", "Italy", "europe", "EUR", "Borsa Italiana", "Europe/Rome", "09:00", "17:30", "FTSEMIB.MI", "FTSE MIB", ".MI"),
  market("CH", "Swiss", "Switzerland", "europe", "CHF", "SIX Swiss Exchange", "Europe/Zurich", "09:00", "17:30", "^SSMI", "SMI", ".SW"),
  market("SE", "Swedia", "Sweden", "europe", "SEK", "Nasdaq Stockholm", "Europe/Stockholm", "09:00", "17:30", "^OMX", "OMX Stockholm 30", ".ST"),
  market("NO", "Norwegia", "Norway", "europe", "NOK", "Oslo Bors", "Europe/Oslo", "09:00", "16:20", "^OSEAX", "Oslo All-Share", ".OL"),
  market("PL", "Polandia", "Poland", "europe", "PLN", "Warsaw Stock Exchange", "Europe/Warsaw", "09:00", "17:00", "WIG20.WA", "WIG20", ".WA"),
  // ---------------------------------------------------------------- Americas
  market("US", "Amerika Serikat", "United States", "americas", "USD", "NYSE / Nasdaq", "America/New_York", "09:30", "16:00", "^GSPC", "S&P 500", null),
  market("CA", "Kanada", "Canada", "americas", "CAD", "Toronto Stock Exchange", "America/Toronto", "09:30", "16:00", "^GSPTSE", "S&P/TSX Composite", ".TO"),
  market("BR", "Brasil", "Brazil", "americas", "BRL", "B3", "America/Sao_Paulo", "10:00", "17:00", "^BVSP", "Ibovespa", ".SA"),
  market("MX", "Meksiko", "Mexico", "americas", "MXN", "Bolsa Mexicana de Valores", "America/Mexico_City", "08:30", "15:00", "^MXX", "IPC", ".MX"),
  market("AR", "Argentina", "Argentina", "americas", "ARS", "Bolsas y Mercados Argentinos", "America/Argentina/Buenos_Aires", "11:00", "17:00", "^MERV", "S&P Merval", ".BA"),
  market("CL", "Chili", "Chile", "americas", "CLP", "Bolsa de Santiago", "America/Santiago", "09:30", "16:00", "^IPSA", "S&P IPSA", ".SN"),
  // -------------------------------------------------------- Middle East & Africa
  market("SA", "Arab Saudi", "Saudi Arabia", "middle-east-africa", "SAR", "Saudi Exchange (Tadawul)", "Asia/Riyadh", "10:00", "15:00", "^TASI.SR", "Tadawul All Share", ".SR"),
  market("AE", "Uni Emirat Arab", "United Arab Emirates", "middle-east-africa", "AED", "Dubai Financial Market", "Asia/Dubai", "10:00", "15:00", "DFMGI.AE", "DFM General", ".AE"),
  market("QA", "Qatar", "Qatar", "middle-east-africa", "QAR", "Qatar Stock Exchange", "Asia/Qatar", "09:30", "13:15", null, null, ".QA"),
  market("TR", "Turki", "Turkiye", "middle-east-africa", "TRY", "Borsa Istanbul", "Europe/Istanbul", "10:00", "18:00", "XU100.IS", "BIST 100", ".IS"),
  market("ZA", "Afrika Selatan", "South Africa", "middle-east-africa", "ZAR", "Johannesburg Stock Exchange", "Africa/Johannesburg", "09:00", "17:00", "^J203.JO", "FTSE/JSE All Share", ".JO"),
  market("EG", "Mesir", "Egypt", "middle-east-africa", "EGP", "Egyptian Exchange", "Africa/Cairo", "10:00", "14:30", "^CASE30", "EGX 30", ".CA"),
  market("IL", "Israel", "Israel", "middle-east-africa", "ILS", "Tel Aviv Stock Exchange", "Asia/Jerusalem", "09:59", "17:14", "TA35.TA", "TA-35", ".TA"),
];

export const MARKET_BY_CODE = new Map(MARKETS.map(entry => [entry.code, entry]));

export const marketOf = (code: string | null | undefined): MarketEntry | null =>
  code ? MARKET_BY_CODE.get(code.toUpperCase()) ?? null : null;

/** Every currency a listed market trades in, for the display-currency picker. */
export const MARKET_CURRENCIES = Array.from(new Set(MARKETS.map(entry => entry.currency))).sort();
