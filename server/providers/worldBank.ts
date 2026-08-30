/**
 * Global macroeconomic indicators from the World Bank.
 *
 * Keyless, no quota, and covers every country — which is what FinLens needs to
 * escape its FRED-only, US-only macro view. Indonesia, the app's home market,
 * had no macro coverage at all before this.
 *
 * The trade-off versus FRED is frequency: World Bank series are annual and
 * publish with a lag, so they describe structural conditions rather than the
 * current month. Both are surfaced, clearly labelled.
 */

import { fetchJson } from "./http";

export type WorldBankIndicator = {
  id: string;
  label: { id: string; en: string };
  unit: "percent" | "usd" | "index";
  /** Which direction is generally favourable, for tone only — never advice. */
  higherIsBetter: boolean | null;
  description: { id: string; en: string };
};

/** The indicator set FinLens surfaces, chosen to describe an economy's shape. */
export const WORLD_BANK_INDICATORS: WorldBankIndicator[] = [
  {
    id: "NY.GDP.MKTP.KD.ZG",
    label: { id: "Pertumbuhan PDB", en: "GDP growth" },
    unit: "percent",
    higherIsBetter: true,
    description: {
      id: "Pertumbuhan ekonomi riil setahun. Angka positif berarti ekonomi membesar dibanding tahun sebelumnya.",
      en: "Real economic growth over a year. A positive figure means the economy expanded versus the year before.",
    },
  },
  {
    id: "FP.CPI.TOTL.ZG",
    label: { id: "Inflasi", en: "Inflation" },
    unit: "percent",
    higherIsBetter: false,
    description: {
      id: "Kenaikan harga konsumen setahun. Inflasi tinggi menggerus daya beli dan biasanya memicu suku bunga naik.",
      en: "The annual rise in consumer prices. High inflation erodes purchasing power and usually invites higher interest rates.",
    },
  },
  {
    id: "SL.UEM.TOTL.ZS",
    label: { id: "Tingkat pengangguran", en: "Unemployment rate" },
    unit: "percent",
    higherIsBetter: false,
    description: {
      id: "Persentase angkatan kerja yang tidak bekerja. Estimasi model ILO, sehingga dapat berbeda dari angka resmi nasional.",
      en: "The share of the labour force without work. An ILO modelled estimate, so it can differ from the national headline figure.",
    },
  },
  {
    id: "NY.GDP.PCAP.CD",
    label: { id: "PDB per kapita", en: "GDP per capita" },
    unit: "usd",
    higherIsBetter: true,
    description: {
      id: "Output ekonomi per penduduk dalam dolar AS berjalan. Ukuran kasar tingkat kesejahteraan rata-rata.",
      en: "Economic output per person in current US dollars. A rough gauge of average prosperity.",
    },
  },
  {
    id: "BN.CAB.XOKA.GD.ZS",
    label: { id: "Neraca transaksi berjalan", en: "Current account balance" },
    unit: "percent",
    higherIsBetter: null,
    description: {
      id: "Selisih transaksi dengan luar negeri terhadap PDB. Defisit besar membuat mata uang lebih bergantung pada aliran modal asing.",
      en: "Cross-border transactions as a share of GDP. A large deficit leaves the currency more dependent on foreign capital inflows.",
    },
  },
  {
    id: "FR.INR.RINR",
    label: { id: "Suku bunga riil", en: "Real interest rate" },
    unit: "percent",
    higherIsBetter: null,
    description: {
      id: "Suku bunga pinjaman setelah dikurangi inflasi. Nilai tinggi berarti biaya modal riil mahal.",
      en: "The lending rate after subtracting inflation. A high value means real borrowing costs are expensive.",
    },
  },
];

/** Countries FinLens tracks, home market first. */
export const TRACKED_COUNTRIES = [
  { code: "IDN", label: { id: "Indonesia", en: "Indonesia" } },
  { code: "USA", label: { id: "Amerika Serikat", en: "United States" } },
  { code: "CHN", label: { id: "Tiongkok", en: "China" } },
  { code: "JPN", label: { id: "Jepang", en: "Japan" } },
  { code: "IND", label: { id: "India", en: "India" } },
  { code: "DEU", label: { id: "Jerman", en: "Germany" } },
  { code: "GBR", label: { id: "Inggris", en: "United Kingdom" } },
  { code: "SGP", label: { id: "Singapura", en: "Singapore" } },
  { code: "EUU", label: { id: "Uni Eropa", en: "European Union" } },
  { code: "WLD", label: { id: "Dunia", en: "World" } },
] as const;

export type CountryObservation = {
  countryCode: string;
  countryName: string;
  indicatorId: string;
  /** Observation year, as reported. */
  year: string;
  value: number;
};

type WorldBankRow = {
  indicator?: { id?: string; value?: string };
  country?: { id?: string; value?: string };
  countryiso3code?: string;
  date?: string;
  value?: number | null;
};

/**
 * Fetches the most recent non-empty value of one indicator for several
 * countries in a single request.
 *
 * `mrnev=1` asks the API for the latest non-empty value per country, which
 * avoids pulling decades of history just to find the current reading.
 */
async function fetchIndicator(indicatorId: string, countryCodes: string[]): Promise<CountryObservation[]> {
  const countries = countryCodes.join(";");
  const url =
    `https://api.worldbank.org/v2/country/${encodeURIComponent(countries)}` +
    `/indicator/${encodeURIComponent(indicatorId)}?format=json&per_page=${countryCodes.length * 2}&mrnev=1`;

  const payload = await fetchJson<[unknown, WorldBankRow[] | null]>(url, { timeoutMs: 20_000 });
  const rows = Array.isArray(payload) ? payload[1] : null;
  if (!rows) return [];

  return rows.flatMap<CountryObservation>(row => {
    const value = typeof row.value === "number" && Number.isFinite(row.value) ? row.value : null;
    const code = row.countryiso3code || row.country?.id;
    if (value === null || !code || !row.date) return [];
    return [{
      countryCode: code,
      countryName: row.country?.value ?? code,
      indicatorId,
      year: row.date,
      value,
    }];
  });
}

export type GlobalMacroSnapshot = {
  indicators: WorldBankIndicator[];
  countries: Array<{
    code: string;
    name: string;
    observations: Array<{ indicatorId: string; year: string; value: number }>;
  }>;
  updatedAt: string;
  source: string;
  /** Indicators that returned nothing on this refresh, named rather than hidden. */
  unavailable: string[];
};

/**
 * Builds the cross-country macro snapshot.
 *
 * Indicators are fetched in parallel and a failed one is reported by name
 * rather than silently dropped, so a partial snapshot is visibly partial.
 */
export async function fetchGlobalMacro(
  countryCodes: string[] = TRACKED_COUNTRIES.map(country => country.code),
): Promise<GlobalMacroSnapshot> {
  const results = await Promise.allSettled(
    WORLD_BANK_INDICATORS.map(indicator => fetchIndicator(indicator.id, countryCodes)),
  );

  const observations: CountryObservation[] = [];
  const unavailable: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled" && result.value.length) observations.push(...result.value);
    else unavailable.push(WORLD_BANK_INDICATORS[index].id);
  });

  if (!observations.length) throw new Error("World Bank returned no observations on this refresh");

  const byCountry = new Map<string, GlobalMacroSnapshot["countries"][number]>();
  for (const observation of observations) {
    const existing = byCountry.get(observation.countryCode);
    const entry = existing ?? { code: observation.countryCode, name: observation.countryName, observations: [] };
    entry.observations.push({ indicatorId: observation.indicatorId, year: observation.year, value: observation.value });
    if (!existing) byCountry.set(observation.countryCode, entry);
  }

  // Preserve the declared country order so Indonesia stays first.
  const ordered = countryCodes.flatMap(code => {
    const entry = byCountry.get(code);
    return entry ? [entry] : [];
  });

  return {
    indicators: WORLD_BANK_INDICATORS,
    countries: ordered,
    updatedAt: new Date().toISOString(),
    source: "World Bank Open Data",
    unavailable,
  };
}
