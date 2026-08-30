/**
 * The curated FinLens instrument universe.
 *
 * Every curated surface — screener, watchboards, search fallback — reads from
 * here rather than from its own literal list. Symbols use Yahoo Finance
 * conventions: `^` index, `=X` FX, `=F` futures, `-USD` crypto, `.JK` Jakarta,
 * `.T` Tokyo, `.HK` Hong Kong, `.L` London, `.DE` Xetra, `.PA` Paris,
 * `.AX` Sydney, `.NS` India, `.SI` Singapore, `.KS` Korea, `.SW` Zurich.
 *
 * Entries are metadata only. Every number attached to them at runtime comes
 * from a provider — nothing here is a price.
 */

export type AssetClass = "equity" | "index" | "fx" | "commodity" | "crypto" | "bond" | "etf";

export type Region =
  | "indonesia"
  | "us"
  | "europe"
  | "japan"
  | "greater-china"
  | "asia-pacific"
  | "india"
  | "latam"
  | "global";

export type UniverseEntry = {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  region: Region;
  exchange: string;
  currency: string;
  /** GICS-style sector for equities; a descriptive bucket for everything else. */
  sector: string;
};

const entry = (
  symbol: string,
  name: string,
  assetClass: AssetClass,
  region: Region,
  exchange: string,
  currency: string,
  sector: string,
): UniverseEntry => ({ symbol, name, assetClass, region, exchange, currency, sector });

// ---------------------------------------------------------------- Indonesia
const INDONESIA: UniverseEntry[] = [
  entry("^JKSE", "IDX Composite (IHSG)", "index", "indonesia", "IDX", "IDR", "Broad market"),
  entry("BBCA.JK", "Bank Central Asia", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("BBRI.JK", "Bank Rakyat Indonesia", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("BMRI.JK", "Bank Mandiri", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("BBNI.JK", "Bank Negara Indonesia", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("TLKM.JK", "Telkom Indonesia", "equity", "indonesia", "IDX", "IDR", "Communication Services"),
  entry("ASII.JK", "Astra International", "equity", "indonesia", "IDX", "IDR", "Consumer Discretionary"),
  entry("GOTO.JK", "GoTo Gojek Tokopedia", "equity", "indonesia", "IDX", "IDR", "Technology"),
  entry("ICBP.JK", "Indofood CBP Sukses Makmur", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("INDF.JK", "Indofood Sukses Makmur", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("UNVR.JK", "Unilever Indonesia", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("SMGR.JK", "Semen Indonesia", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("UNTR.JK", "United Tractors", "equity", "indonesia", "IDX", "IDR", "Industrials"),
  entry("ADRO.JK", "Alamtri Resources Indonesia", "equity", "indonesia", "IDX", "IDR", "Energy"),
  entry("PTBA.JK", "Bukit Asam", "equity", "indonesia", "IDX", "IDR", "Energy"),
  entry("ITMG.JK", "Indo Tambangraya Megah", "equity", "indonesia", "IDX", "IDR", "Energy"),
  entry("ANTM.JK", "Aneka Tambang", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("INCO.JK", "Vale Indonesia", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("MDKA.JK", "Merdeka Copper Gold", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("INKP.JK", "Indah Kiat Pulp & Paper", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("KLBF.JK", "Kalbe Farma", "equity", "indonesia", "IDX", "IDR", "Health Care"),
  entry("CPIN.JK", "Charoen Pokphand Indonesia", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("AMRT.JK", "Sumber Alfaria Trijaya", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("MAPI.JK", "Mitra Adiperkasa", "equity", "indonesia", "IDX", "IDR", "Consumer Discretionary"),
  entry("EXCL.JK", "XL Axiata", "equity", "indonesia", "IDX", "IDR", "Communication Services"),
  entry("ISAT.JK", "Indosat Ooredoo Hutchison", "equity", "indonesia", "IDX", "IDR", "Communication Services"),
  entry("TOWR.JK", "Sarana Menara Nusantara", "equity", "indonesia", "IDX", "IDR", "Real Estate"),
  entry("TBIG.JK", "Tower Bersama Infrastructure", "equity", "indonesia", "IDX", "IDR", "Real Estate"),
  entry("BRPT.JK", "Barito Pacific", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("TPIA.JK", "Chandra Asri Pacific", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("PGAS.JK", "Perusahaan Gas Negara", "equity", "indonesia", "IDX", "IDR", "Utilities"),
  entry("PGEO.JK", "Pertamina Geothermal Energy", "equity", "indonesia", "IDX", "IDR", "Utilities"),
  entry("JSMR.JK", "Jasa Marga", "equity", "indonesia", "IDX", "IDR", "Industrials"),
  entry("BRIS.JK", "Bank Syariah Indonesia", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("ARTO.JK", "Bank Jago", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("BBTN.JK", "Bank Tabungan Negara", "equity", "indonesia", "IDX", "IDR", "Financials"),
  entry("MEDC.JK", "Medco Energi Internasional", "equity", "indonesia", "IDX", "IDR", "Energy"),
  entry("AKRA.JK", "AKR Corporindo", "equity", "indonesia", "IDX", "IDR", "Energy"),
  entry("ESSA.JK", "ESSA Industries Indonesia", "equity", "indonesia", "IDX", "IDR", "Materials"),
  entry("MYOR.JK", "Mayora Indah", "equity", "indonesia", "IDX", "IDR", "Consumer Staples"),
  entry("SIDO.JK", "Industri Jamu Sido Muncul", "equity", "indonesia", "IDX", "IDR", "Health Care"),
  entry("BUKA.JK", "Bukalapak", "equity", "indonesia", "IDX", "IDR", "Technology"),
  entry("EMTK.JK", "Elang Mahkota Teknologi", "equity", "indonesia", "IDX", "IDR", "Communication Services"),
  entry("CTRA.JK", "Ciputra Development", "equity", "indonesia", "IDX", "IDR", "Real Estate"),
  entry("PWON.JK", "Pakuwon Jati", "equity", "indonesia", "IDX", "IDR", "Real Estate"),
];

// ----------------------------------------------------------------- Americas
const US_EQUITY: UniverseEntry[] = [
  entry("AAPL", "Apple", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("MSFT", "Microsoft", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("NVDA", "NVIDIA", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("GOOGL", "Alphabet", "equity", "us", "NASDAQ", "USD", "Communication Services"),
  entry("AMZN", "Amazon", "equity", "us", "NASDAQ", "USD", "Consumer Discretionary"),
  entry("META", "Meta Platforms", "equity", "us", "NASDAQ", "USD", "Communication Services"),
  entry("TSLA", "Tesla", "equity", "us", "NASDAQ", "USD", "Consumer Discretionary"),
  entry("AVGO", "Broadcom", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("BRK-B", "Berkshire Hathaway", "equity", "us", "NYSE", "USD", "Financials"),
  entry("JPM", "JPMorgan Chase", "equity", "us", "NYSE", "USD", "Financials"),
  entry("V", "Visa", "equity", "us", "NYSE", "USD", "Financials"),
  entry("MA", "Mastercard", "equity", "us", "NYSE", "USD", "Financials"),
  entry("BAC", "Bank of America", "equity", "us", "NYSE", "USD", "Financials"),
  entry("GS", "Goldman Sachs", "equity", "us", "NYSE", "USD", "Financials"),
  entry("WFC", "Wells Fargo", "equity", "us", "NYSE", "USD", "Financials"),
  entry("UNH", "UnitedHealth", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("JNJ", "Johnson & Johnson", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("LLY", "Eli Lilly", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("ABBV", "AbbVie", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("MRK", "Merck", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("PFE", "Pfizer", "equity", "us", "NYSE", "USD", "Health Care"),
  entry("XOM", "Exxon Mobil", "equity", "us", "NYSE", "USD", "Energy"),
  entry("CVX", "Chevron", "equity", "us", "NYSE", "USD", "Energy"),
  entry("COP", "ConocoPhillips", "equity", "us", "NYSE", "USD", "Energy"),
  entry("WMT", "Walmart", "equity", "us", "NYSE", "USD", "Consumer Staples"),
  entry("COST", "Costco", "equity", "us", "NASDAQ", "USD", "Consumer Staples"),
  entry("PG", "Procter & Gamble", "equity", "us", "NYSE", "USD", "Consumer Staples"),
  entry("KO", "Coca-Cola", "equity", "us", "NYSE", "USD", "Consumer Staples"),
  entry("PEP", "PepsiCo", "equity", "us", "NASDAQ", "USD", "Consumer Staples"),
  entry("MCD", "McDonald's", "equity", "us", "NYSE", "USD", "Consumer Discretionary"),
  entry("NKE", "Nike", "equity", "us", "NYSE", "USD", "Consumer Discretionary"),
  entry("HD", "Home Depot", "equity", "us", "NYSE", "USD", "Consumer Discretionary"),
  entry("DIS", "Walt Disney", "equity", "us", "NYSE", "USD", "Communication Services"),
  entry("NFLX", "Netflix", "equity", "us", "NASDAQ", "USD", "Communication Services"),
  entry("CRM", "Salesforce", "equity", "us", "NYSE", "USD", "Technology"),
  entry("ORCL", "Oracle", "equity", "us", "NYSE", "USD", "Technology"),
  entry("ADBE", "Adobe", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("AMD", "Advanced Micro Devices", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("INTC", "Intel", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("QCOM", "Qualcomm", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("TXN", "Texas Instruments", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("MU", "Micron Technology", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("PLTR", "Palantir Technologies", "equity", "us", "NASDAQ", "USD", "Technology"),
  entry("UBER", "Uber Technologies", "equity", "us", "NYSE", "USD", "Industrials"),
  entry("BA", "Boeing", "equity", "us", "NYSE", "USD", "Industrials"),
  entry("CAT", "Caterpillar", "equity", "us", "NYSE", "USD", "Industrials"),
  entry("GE", "GE Aerospace", "equity", "us", "NYSE", "USD", "Industrials"),
  entry("HON", "Honeywell", "equity", "us", "NASDAQ", "USD", "Industrials"),
  entry("LIN", "Linde", "equity", "us", "NASDAQ", "USD", "Materials"),
  entry("NEE", "NextEra Energy", "equity", "us", "NYSE", "USD", "Utilities"),
];

// ------------------------------------------------------------------ Indices
const INDICES: UniverseEntry[] = [
  entry("^GSPC", "S&P 500", "index", "us", "SNP", "USD", "Broad market"),
  entry("^IXIC", "NASDAQ Composite", "index", "us", "NASDAQ", "USD", "Broad market"),
  entry("^DJI", "Dow Jones Industrial Average", "index", "us", "DJI", "USD", "Broad market"),
  entry("^RUT", "Russell 2000", "index", "us", "RUT", "USD", "Small cap"),
  entry("^NDX", "NASDAQ 100", "index", "us", "NASDAQ", "USD", "Large cap growth"),
  entry("^VIX", "CBOE Volatility Index", "index", "us", "CBOE", "USD", "Volatility"),
  entry("^FTSE", "FTSE 100", "index", "europe", "FTSE", "GBP", "Broad market"),
  entry("^GDAXI", "DAX", "index", "europe", "XETRA", "EUR", "Broad market"),
  entry("^FCHI", "CAC 40", "index", "europe", "PAR", "EUR", "Broad market"),
  entry("^STOXX50E", "EURO STOXX 50", "index", "europe", "STOXX", "EUR", "Broad market"),
  entry("^IBEX", "IBEX 35", "index", "europe", "MCE", "EUR", "Broad market"),
  entry("^AEX", "AEX", "index", "europe", "AMS", "EUR", "Broad market"),
  entry("^SSMI", "Swiss Market Index", "index", "europe", "SIX", "CHF", "Broad market"),
  entry("^N225", "Nikkei 225", "index", "japan", "OSA", "JPY", "Broad market"),
  entry("^HSI", "Hang Seng", "index", "greater-china", "HKG", "HKD", "Broad market"),
  entry("000001.SS", "SSE Composite", "index", "greater-china", "SHH", "CNY", "Broad market"),
  entry("^TWII", "TAIEX", "index", "greater-china", "TAI", "TWD", "Broad market"),
  entry("^KS11", "KOSPI", "index", "asia-pacific", "KSC", "KRW", "Broad market"),
  entry("^AXJO", "S&P/ASX 200", "index", "asia-pacific", "ASX", "AUD", "Broad market"),
  entry("^STI", "Straits Times Index", "index", "asia-pacific", "SES", "SGD", "Broad market"),
  entry("^NSEI", "NIFTY 50", "index", "india", "NSE", "INR", "Broad market"),
  entry("^BSESN", "BSE SENSEX", "index", "india", "BSE", "INR", "Broad market"),
  entry("^JKSE", "IDX Composite (IHSG)", "index", "indonesia", "IDX", "IDR", "Broad market"),
  entry("^KLSE", "FTSE Bursa Malaysia KLCI", "index", "asia-pacific", "KLS", "MYR", "Broad market"),
  entry("^BVSP", "Ibovespa", "index", "latam", "SAO", "BRL", "Broad market"),
  entry("^MXX", "IPC Mexico", "index", "latam", "MEX", "MXN", "Broad market"),
];

// --------------------------------------------------------- Regional equities
const REGIONAL_EQUITY: UniverseEntry[] = [
  entry("7203.T", "Toyota Motor", "equity", "japan", "Tokyo", "JPY", "Consumer Discretionary"),
  entry("6758.T", "Sony Group", "equity", "japan", "Tokyo", "JPY", "Technology"),
  entry("9984.T", "SoftBank Group", "equity", "japan", "Tokyo", "JPY", "Technology"),
  entry("8306.T", "Mitsubishi UFJ Financial", "equity", "japan", "Tokyo", "JPY", "Financials"),
  entry("6861.T", "Keyence", "equity", "japan", "Tokyo", "JPY", "Technology"),
  entry("0700.HK", "Tencent Holdings", "equity", "greater-china", "Hong Kong", "HKD", "Communication Services"),
  entry("9988.HK", "Alibaba Group", "equity", "greater-china", "Hong Kong", "HKD", "Consumer Discretionary"),
  entry("3690.HK", "Meituan", "equity", "greater-china", "Hong Kong", "HKD", "Consumer Discretionary"),
  entry("1299.HK", "AIA Group", "equity", "greater-china", "Hong Kong", "HKD", "Financials"),
  entry("0939.HK", "China Construction Bank", "equity", "greater-china", "Hong Kong", "HKD", "Financials"),
  entry("2330.TW", "TSMC", "equity", "greater-china", "Taiwan", "TWD", "Technology"),
  entry("005930.KS", "Samsung Electronics", "equity", "asia-pacific", "Korea", "KRW", "Technology"),
  entry("000660.KS", "SK Hynix", "equity", "asia-pacific", "Korea", "KRW", "Technology"),
  entry("D05.SI", "DBS Group", "equity", "asia-pacific", "Singapore", "SGD", "Financials"),
  entry("O39.SI", "OCBC Bank", "equity", "asia-pacific", "Singapore", "SGD", "Financials"),
  entry("BHP.AX", "BHP Group", "equity", "asia-pacific", "Sydney", "AUD", "Materials"),
  entry("CBA.AX", "Commonwealth Bank of Australia", "equity", "asia-pacific", "Sydney", "AUD", "Financials"),
  entry("RELIANCE.NS", "Reliance Industries", "equity", "india", "NSE", "INR", "Energy"),
  entry("TCS.NS", "Tata Consultancy Services", "equity", "india", "NSE", "INR", "Technology"),
  entry("HDFCBANK.NS", "HDFC Bank", "equity", "india", "NSE", "INR", "Financials"),
  entry("INFY.NS", "Infosys", "equity", "india", "NSE", "INR", "Technology"),
  entry("ASML.AS", "ASML Holding", "equity", "europe", "Amsterdam", "EUR", "Technology"),
  entry("MC.PA", "LVMH", "equity", "europe", "Paris", "EUR", "Consumer Discretionary"),
  entry("OR.PA", "L'Oreal", "equity", "europe", "Paris", "EUR", "Consumer Staples"),
  entry("TTE.PA", "TotalEnergies", "equity", "europe", "Paris", "EUR", "Energy"),
  entry("SAP.DE", "SAP", "equity", "europe", "Xetra", "EUR", "Technology"),
  entry("SIE.DE", "Siemens", "equity", "europe", "Xetra", "EUR", "Industrials"),
  entry("ALV.DE", "Allianz", "equity", "europe", "Xetra", "EUR", "Financials"),
  entry("NESN.SW", "Nestle", "equity", "europe", "Zurich", "CHF", "Consumer Staples"),
  entry("NOVN.SW", "Novartis", "equity", "europe", "Zurich", "CHF", "Health Care"),
  entry("RO.SW", "Roche Holding", "equity", "europe", "Zurich", "CHF", "Health Care"),
  entry("AZN.L", "AstraZeneca", "equity", "europe", "London", "GBp", "Health Care"),
  entry("SHEL.L", "Shell", "equity", "europe", "London", "GBp", "Energy"),
  entry("HSBA.L", "HSBC Holdings", "equity", "europe", "London", "GBp", "Financials"),
  entry("ULVR.L", "Unilever", "equity", "europe", "London", "GBp", "Consumer Staples"),
];

// ----------------------------------------------------------------------- FX
const FX: UniverseEntry[] = [
  entry("EURUSD=X", "Euro / US Dollar", "fx", "global", "FX", "USD", "Major pair"),
  entry("GBPUSD=X", "British Pound / US Dollar", "fx", "global", "FX", "USD", "Major pair"),
  entry("USDJPY=X", "US Dollar / Japanese Yen", "fx", "global", "FX", "JPY", "Major pair"),
  entry("USDCHF=X", "US Dollar / Swiss Franc", "fx", "global", "FX", "CHF", "Major pair"),
  entry("AUDUSD=X", "Australian Dollar / US Dollar", "fx", "global", "FX", "USD", "Major pair"),
  entry("NZDUSD=X", "New Zealand Dollar / US Dollar", "fx", "global", "FX", "USD", "Major pair"),
  entry("USDCAD=X", "US Dollar / Canadian Dollar", "fx", "global", "FX", "CAD", "Major pair"),
  entry("USDIDR=X", "US Dollar / Indonesian Rupiah", "fx", "indonesia", "FX", "IDR", "Emerging Asia"),
  entry("EURIDR=X", "Euro / Indonesian Rupiah", "fx", "indonesia", "FX", "IDR", "Emerging Asia"),
  entry("SGDIDR=X", "Singapore Dollar / Indonesian Rupiah", "fx", "indonesia", "FX", "IDR", "Emerging Asia"),
  entry("JPYIDR=X", "Japanese Yen / Indonesian Rupiah", "fx", "indonesia", "FX", "IDR", "Emerging Asia"),
  entry("USDSGD=X", "US Dollar / Singapore Dollar", "fx", "asia-pacific", "FX", "SGD", "Asia pair"),
  entry("USDCNY=X", "US Dollar / Chinese Yuan", "fx", "greater-china", "FX", "CNY", "Asia pair"),
  entry("USDHKD=X", "US Dollar / Hong Kong Dollar", "fx", "greater-china", "FX", "HKD", "Asia pair"),
  entry("USDKRW=X", "US Dollar / Korean Won", "fx", "asia-pacific", "FX", "KRW", "Asia pair"),
  entry("USDINR=X", "US Dollar / Indian Rupee", "fx", "india", "FX", "INR", "Asia pair"),
  entry("USDTHB=X", "US Dollar / Thai Baht", "fx", "asia-pacific", "FX", "THB", "Asia pair"),
  entry("USDMYR=X", "US Dollar / Malaysian Ringgit", "fx", "asia-pacific", "FX", "MYR", "Asia pair"),
  entry("USDPHP=X", "US Dollar / Philippine Peso", "fx", "asia-pacific", "FX", "PHP", "Asia pair"),
  entry("USDVND=X", "US Dollar / Vietnamese Dong", "fx", "asia-pacific", "FX", "VND", "Asia pair"),
  entry("EURGBP=X", "Euro / British Pound", "fx", "europe", "FX", "GBP", "Cross"),
  entry("EURJPY=X", "Euro / Japanese Yen", "fx", "global", "FX", "JPY", "Cross"),
  entry("GBPJPY=X", "British Pound / Japanese Yen", "fx", "global", "FX", "JPY", "Cross"),
  entry("USDBRL=X", "US Dollar / Brazilian Real", "fx", "latam", "FX", "BRL", "Emerging"),
  entry("USDMXN=X", "US Dollar / Mexican Peso", "fx", "latam", "FX", "MXN", "Emerging"),
  entry("USDTRY=X", "US Dollar / Turkish Lira", "fx", "europe", "FX", "TRY", "Emerging"),
  entry("USDZAR=X", "US Dollar / South African Rand", "fx", "global", "FX", "ZAR", "Emerging"),
  entry("DX-Y.NYB", "US Dollar Index", "fx", "global", "ICE", "USD", "Index"),
];

// --------------------------------------------------------------- Commodities
const COMMODITIES: UniverseEntry[] = [
  entry("GC=F", "Gold futures", "commodity", "global", "COMEX", "USD", "Precious metals"),
  entry("SI=F", "Silver futures", "commodity", "global", "COMEX", "USD", "Precious metals"),
  entry("PL=F", "Platinum futures", "commodity", "global", "NYMEX", "USD", "Precious metals"),
  entry("PA=F", "Palladium futures", "commodity", "global", "NYMEX", "USD", "Precious metals"),
  entry("HG=F", "Copper futures", "commodity", "global", "COMEX", "USD", "Industrial metals"),
  entry("CL=F", "WTI crude oil futures", "commodity", "global", "NYMEX", "USD", "Energy"),
  entry("BZ=F", "Brent crude oil futures", "commodity", "global", "ICE", "USD", "Energy"),
  entry("NG=F", "Natural gas futures", "commodity", "global", "NYMEX", "USD", "Energy"),
  entry("RB=F", "RBOB gasoline futures", "commodity", "global", "NYMEX", "USD", "Energy"),
  entry("ZC=F", "Corn futures", "commodity", "global", "CBOT", "USD", "Agriculture"),
  entry("ZW=F", "Wheat futures", "commodity", "global", "CBOT", "USD", "Agriculture"),
  entry("ZS=F", "Soybean futures", "commodity", "global", "CBOT", "USD", "Agriculture"),
  entry("KC=F", "Coffee futures", "commodity", "global", "ICE", "USD", "Agriculture"),
  entry("SB=F", "Sugar futures", "commodity", "global", "ICE", "USD", "Agriculture"),
  entry("CC=F", "Cocoa futures", "commodity", "global", "ICE", "USD", "Agriculture"),
  entry("CT=F", "Cotton futures", "commodity", "global", "ICE", "USD", "Agriculture"),
];

// -------------------------------------------------------------------- Crypto
const CRYPTO: UniverseEntry[] = [
  entry("BTC-USD", "Bitcoin", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("ETH-USD", "Ethereum", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("BNB-USD", "BNB", "crypto", "global", "CCC", "USD", "Exchange"),
  entry("SOL-USD", "Solana", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("XRP-USD", "XRP", "crypto", "global", "CCC", "USD", "Payments"),
  entry("ADA-USD", "Cardano", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("AVAX-USD", "Avalanche", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("DOGE-USD", "Dogecoin", "crypto", "global", "CCC", "USD", "Meme"),
  entry("TRX-USD", "TRON", "crypto", "global", "CCC", "USD", "Layer 1"),
  entry("DOT-USD", "Polkadot", "crypto", "global", "CCC", "USD", "Interoperability"),
  entry("MATIC-USD", "Polygon", "crypto", "global", "CCC", "USD", "Layer 2"),
  entry("LINK-USD", "Chainlink", "crypto", "global", "CCC", "USD", "Oracle"),
  entry("LTC-USD", "Litecoin", "crypto", "global", "CCC", "USD", "Payments"),
  entry("BCH-USD", "Bitcoin Cash", "crypto", "global", "CCC", "USD", "Payments"),
  entry("UNI-USD", "Uniswap", "crypto", "global", "CCC", "USD", "DeFi"),
  entry("ATOM-USD", "Cosmos", "crypto", "global", "CCC", "USD", "Interoperability"),
];

// -------------------------------------------------------------- Rates / bonds
const BONDS: UniverseEntry[] = [
  entry("^IRX", "US 13-week Treasury bill yield", "bond", "us", "CBOE", "USD", "Short rate"),
  entry("^FVX", "US 5-year Treasury yield", "bond", "us", "CBOE", "USD", "Belly"),
  entry("^TNX", "US 10-year Treasury yield", "bond", "us", "CBOE", "USD", "Long rate"),
  entry("^TYX", "US 30-year Treasury yield", "bond", "us", "CBOE", "USD", "Long rate"),
  entry("ZN=F", "10-year T-Note futures", "bond", "us", "CBOT", "USD", "Futures"),
  entry("ZB=F", "30-year T-Bond futures", "bond", "us", "CBOT", "USD", "Futures"),
];

// ---------------------------------------------------------------------- ETFs
const ETFS: UniverseEntry[] = [
  entry("SPY", "SPDR S&P 500 ETF", "etf", "us", "NYSE Arca", "USD", "US large cap"),
  entry("QQQ", "Invesco QQQ Trust", "etf", "us", "NASDAQ", "USD", "US growth"),
  entry("IWM", "iShares Russell 2000 ETF", "etf", "us", "NYSE Arca", "USD", "US small cap"),
  entry("DIA", "SPDR Dow Jones Industrial Average ETF", "etf", "us", "NYSE Arca", "USD", "US large cap"),
  entry("VTI", "Vanguard Total Stock Market ETF", "etf", "us", "NYSE Arca", "USD", "US total market"),
  entry("VEA", "Vanguard FTSE Developed Markets ETF", "etf", "global", "NYSE Arca", "USD", "Developed ex-US"),
  entry("VWO", "Vanguard FTSE Emerging Markets ETF", "etf", "global", "NYSE Arca", "USD", "Emerging markets"),
  entry("EEM", "iShares MSCI Emerging Markets ETF", "etf", "global", "NYSE Arca", "USD", "Emerging markets"),
  entry("EIDO", "iShares MSCI Indonesia ETF", "etf", "indonesia", "NYSE Arca", "USD", "Indonesia"),
  entry("EWJ", "iShares MSCI Japan ETF", "etf", "japan", "NYSE Arca", "USD", "Japan"),
  entry("FXI", "iShares China Large-Cap ETF", "etf", "greater-china", "NYSE Arca", "USD", "China"),
  entry("INDA", "iShares MSCI India ETF", "etf", "india", "NASDAQ", "USD", "India"),
  entry("EZU", "iShares MSCI Eurozone ETF", "etf", "europe", "NYSE Arca", "USD", "Eurozone"),
  entry("AGG", "iShares Core US Aggregate Bond ETF", "etf", "us", "NYSE Arca", "USD", "Bonds"),
  entry("TLT", "iShares 20+ Year Treasury Bond ETF", "etf", "us", "NASDAQ", "USD", "Long bonds"),
  entry("HYG", "iShares iBoxx High Yield Corporate Bond ETF", "etf", "us", "NYSE Arca", "USD", "High yield"),
  entry("LQD", "iShares iBoxx Investment Grade Corporate Bond ETF", "etf", "us", "NYSE Arca", "USD", "Investment grade"),
  entry("GLD", "SPDR Gold Shares", "etf", "global", "NYSE Arca", "USD", "Gold"),
  entry("SLV", "iShares Silver Trust", "etf", "global", "NYSE Arca", "USD", "Silver"),
  entry("USO", "United States Oil Fund", "etf", "global", "NYSE Arca", "USD", "Oil"),
  entry("XLE", "Energy Select Sector SPDR", "etf", "us", "NYSE Arca", "USD", "Energy sector"),
  entry("XLF", "Financial Select Sector SPDR", "etf", "us", "NYSE Arca", "USD", "Financials sector"),
  entry("XLK", "Technology Select Sector SPDR", "etf", "us", "NYSE Arca", "USD", "Technology sector"),
  entry("XLV", "Health Care Select Sector SPDR", "etf", "us", "NYSE Arca", "USD", "Health care sector"),
  entry("ARKK", "ARK Innovation ETF", "etf", "us", "NYSE Arca", "USD", "Thematic growth"),
];

/** The full universe, de-duplicated by symbol (^JKSE appears in two groups). */
export const UNIVERSE: UniverseEntry[] = Array.from(
  new Map(
    [...INDONESIA, ...US_EQUITY, ...INDICES, ...REGIONAL_EQUITY, ...FX, ...COMMODITIES, ...CRYPTO, ...BONDS, ...ETFS].map(
      item => [item.symbol, item],
    ),
  ).values(),
);

export const UNIVERSE_BY_SYMBOL = new Map(UNIVERSE.map(item => [item.symbol, item]));

export const ASSET_CLASSES: AssetClass[] = ["equity", "index", "fx", "commodity", "crypto", "bond", "etf"];

export const REGIONS: Region[] = [
  "indonesia",
  "us",
  "europe",
  "japan",
  "greater-china",
  "asia-pacific",
  "india",
  "latam",
  "global",
];

export const SECTORS = Array.from(new Set(UNIVERSE.map(item => item.sector))).sort();

export const universeFor = (filter: { assetClass?: AssetClass; region?: Region }) =>
  UNIVERSE.filter(
    item =>
      (!filter.assetClass || item.assetClass === filter.assetClass) && (!filter.region || item.region === filter.region),
  );
