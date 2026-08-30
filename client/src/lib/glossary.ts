/**
 * FinLens term glossary.
 *
 * Every metric surfaced in the UI should have an entry here so it can be
 * explained in place. Each term carries a plain-language `beginner` reading and
 * a precise `expert` one, in both Indonesian and English — the same
 * progressive-disclosure contract the Beginner/Expert insight level uses.
 *
 * `formula` is shown to expert readers only, and must describe what FinLens
 * actually computes, not a textbook ideal.
 */

export type GlossaryEntry = {
  term: { id: string; en: string };
  beginner: { id: string; en: string };
  expert: { id: string; en: string };
  formula?: string;
  /** Where the underlying number comes from, shown as provenance. */
  source?: string;
};

/*
 * Declared `as const` for literal key types, then re-exported through the
 * `GlossaryEntry` record so consumers see `formula` and `source` as optional
 * fields rather than as properties absent from entries that omit them.
 */
const GLOSSARY_DATA = {
  // ---------------------------------------------------------------- technical
  rsi: {
    term: { id: "RSI (14)", en: "RSI (14)" },
    beginner: {
      id: "Mengukur seberapa 'ramai' pembelian dibanding penjualan belakangan ini. Di atas 70 sering disebut sudah terlalu banyak dibeli, di bawah 30 terlalu banyak dijual.",
      en: "Measures how heavily buying has outweighed selling recently. Above 70 is often called overbought, below 30 oversold.",
    },
    expert: {
      id: "Relative Strength Index periode 14 atas harga penutupan. Nilai ekstrem menandakan momentum yang meregang, bukan sinyal pembalikan otomatis; divergensi terhadap harga lebih informatif daripada level absolut.",
      en: "14-period Relative Strength Index over closing prices. Extremes indicate stretched momentum rather than an automatic reversal; divergence against price is more informative than the absolute level.",
    },
    formula: "100 − 100 / (1 + average gain / average loss), 14 periods",
  },
  macd: {
    term: { id: "MACD", en: "MACD" },
    beginner: {
      id: "Membandingkan tren harga jangka pendek dengan jangka menengah. Nilai positif berarti tren pendek sedang lebih kuat.",
      en: "Compares a short-term price trend against a medium-term one. A positive value means the short trend is currently stronger.",
    },
    expert: {
      id: "Selisih EMA 12 dan EMA 26 beserta signal line EMA 9. Persilangan garis dan perubahan histogram digunakan sebagai konteks momentum, bukan sinyal berdiri sendiri.",
      en: "EMA(12) minus EMA(26) with a 9-period signal line. Line crossovers and histogram shifts are momentum context, not standalone signals.",
    },
    formula: "EMA(12) − EMA(26); signal = EMA(9) of that difference",
  },
  bollinger: {
    term: { id: "Bollinger Bands", en: "Bollinger Bands" },
    beginner: {
      id: "Pita di atas dan di bawah harga rata-rata. Pita yang melebar berarti harga sedang bergerak liar; menyempit berarti tenang.",
      en: "Bands above and below the average price. Wide bands mean price is moving violently; narrow bands mean it is calm.",
    },
    expert: {
      id: "SMA 20 ± 2 standar deviasi harga penutupan. Lebar pita adalah proksi volatilitas terealisasi; penyempitan ekstrem sering mendahului ekspansi volatilitas tanpa menentukan arahnya.",
      en: "20-period SMA ± 2 standard deviations of closing price. Band width proxies realised volatility; extreme contraction often precedes a volatility expansion without implying its direction.",
    },
    formula: "SMA(20) ± 2 × σ(close, 20)",
  },
  stochastic: {
    term: { id: "Stochastic", en: "Stochastic" },
    beginner: {
      id: "Menunjukkan posisi harga penutupan terhadap rentang tertinggi dan terendah dua minggu terakhir, dalam skala 0–100.",
      en: "Shows where the closing price sits inside the last two weeks' high-low range, on a 0–100 scale.",
    },
    expert: {
      id: "%K periode 14. Berbeda dari RSI, indikator ini mengukur posisi relatif dalam rentang, bukan besaran perubahan, sehingga lebih responsif pada pasar sideways.",
      en: "14-period %K. Unlike RSI it measures position within a range rather than the magnitude of change, making it more responsive in sideways markets.",
    },
    formula: "(close − lowest low 14) / (highest high 14 − lowest low 14) × 100",
  },
  atr: {
    term: { id: "ATR (14)", en: "ATR (14)" },
    beginner: {
      id: "Rata-rata jarak naik-turun harga dalam satu hari. Angka besar berarti pergerakan harian biasanya lebar.",
      en: "The average distance price travels within a day. A large number means daily swings are typically wide.",
    },
    expert: {
      id: "Average True Range 14 periode dalam satuan harga instrumen. Dipakai untuk menormalkan ukuran posisi dan jarak stop; bukan indikator arah.",
      en: "14-period Average True Range in the instrument's own price units. Used to normalise position sizing and stop distance; carries no directional information.",
    },
    formula: "mean of max(high−low, |high−prev close|, |low−prev close|), 14 periods",
  },
  obv: {
    term: { id: "OBV", en: "OBV" },
    beginner: {
      id: "Menjumlahkan volume perdagangan pada hari naik dan menguranginya pada hari turun, untuk melihat ke arah mana uang mengalir.",
      en: "Adds trading volume on up days and subtracts it on down days, to show which way money is flowing.",
    },
    expert: {
      id: "On-Balance Volume kumulatif. Yang bermakna adalah arah dan divergensinya terhadap harga; level absolutnya bergantung titik awal seri sehingga tidak dapat dibandingkan antar-instrumen.",
      en: "Cumulative On-Balance Volume. Only its direction and divergence against price are meaningful; the absolute level depends on the series start and is not comparable across instruments.",
    },
    formula: "running sum of ±volume by close-to-close direction",
  },
  ichimoku: {
    term: { id: "Ichimoku", en: "Ichimoku" },
    beginner: {
      id: "Menampilkan dua garis rata-rata rentang harga: satu cepat (9 hari) dan satu lambat (26 hari), untuk membaca arah tren.",
      en: "Shows two mid-range average lines — one fast (9 days), one slow (26 days) — to read trend direction.",
    },
    expert: {
      id: "Tenkan-sen dan Kijun-sen sebagai titik tengah rentang 9 dan 26 periode. FinLens menampilkan kedua garis konversi/basis; awan (kumo) dan proyeksi Senkou tidak dihitung.",
      en: "Tenkan-sen and Kijun-sen as the midpoints of the 9- and 26-period ranges. FinLens surfaces the conversion and base lines only; the kumo cloud and Senkou projections are not computed.",
    },
    formula: "(highest high + lowest low) / 2, over 9 and 26 periods",
  },
  sma: {
    term: { id: "SMA", en: "SMA" },
    beginner: {
      id: "Harga rata-rata selama sejumlah hari terakhir, dipakai untuk memuluskan naik-turun harian.",
      en: "The average price over a number of recent days, used to smooth out daily noise.",
    },
    expert: {
      id: "Simple Moving Average dengan bobot seragam. Tertinggal terhadap harga sebesar sekitar setengah periodenya.",
      en: "Simple Moving Average with uniform weighting. Lags price by roughly half its period.",
    },
  },
  ema: {
    term: { id: "EMA", en: "EMA" },
    beginner: {
      id: "Seperti harga rata-rata, tetapi hari-hari terbaru diberi bobot lebih besar sehingga lebih cepat bereaksi.",
      en: "Like an average price, but recent days count for more, so it reacts faster.",
    },
    expert: {
      id: "Exponential Moving Average dengan faktor pemulusan 2/(n+1). Lebih responsif dari SMA dengan periode sama, dengan konsekuensi lebih banyak sinyal palsu.",
      en: "Exponential Moving Average with a 2/(n+1) smoothing factor. More responsive than an equal-period SMA, at the cost of more false signals.",
    },
  },
  consolidatedSignal: {
    term: { id: "Sinyal teknikal", en: "Technical signal" },
    beginner: {
      id: "Ringkasan Buy / Neutral / Sell dari beberapa indikator sekaligus. Ini rangkuman kondisi saat ini, bukan ramalan dan bukan saran investasi.",
      en: "A Buy / Neutral / Sell summary across several indicators at once. It describes current conditions — it is not a forecast and not investment advice.",
    },
    expert: {
      id: "Agregasi berbobot dari kontribusi bullish/netral/bearish tiap indikator, dipetakan ke tiga label dengan alasan per indikator yang dapat diperiksa. Heuristik transparan, bukan model prediktif.",
      en: "A weighted aggregation of each indicator's bullish/neutral/bearish contribution, mapped to three labels with inspectable per-indicator reasons. A transparent heuristic, not a predictive model.",
    },
  },

  // -------------------------------------------------------------- price/market
  changePercent: {
    term: { id: "Perubahan harian", en: "Daily change" },
    beginner: {
      id: "Selisih harga sekarang dibanding harga penutupan perdagangan sebelumnya, dalam persen.",
      en: "How far the current price sits from the previous session's close, in percent.",
    },
    expert: {
      id: "(harga − penutupan sebelumnya) / penutupan sebelumnya. Penutupan sebelumnya diambil dari seri candle harian provider, bukan dari kutipan real-time.",
      en: "(price − previous close) / previous close. The previous close comes from the provider's daily candle series rather than a real-time quote.",
    },
  },
  fiftyTwoWeekRange: {
    term: { id: "Rentang 52 minggu", en: "52-week range" },
    beginner: {
      id: "Harga tertinggi dan terendah selama setahun terakhir. Posisi harga sekarang di dalam rentang itu menunjukkan seberapa mahal atau murah relatif terhadap tahun ini.",
      en: "The highest and lowest price over the past year. Where today's price sits inside that range shows how expensive or cheap it is relative to the year.",
    },
    expert: {
      id: "Persentil posisi = (harga − terendah 52w) / (tertinggi 52w − terendah 52w). Konteks rentang, bukan ukuran valuasi.",
      en: "Range percentile = (price − 52w low) / (52w high − 52w low). Range context, not a valuation measure.",
    },
  },
  volume: {
    term: { id: "Volume", en: "Volume" },
    beginner: {
      id: "Jumlah unit yang diperdagangkan pada sesi berjalan. Volume tinggi berarti banyak pihak bertransaksi.",
      en: "How many units traded in the current session. High volume means many participants are transacting.",
    },
    expert: {
      id: "Volume sesi reguler dari provider. Perbandingan antar-bursa perlu hati-hati karena konvensi pelaporan dan jam sesi berbeda.",
      en: "Regular-session volume from the provider. Cross-exchange comparison needs care because reporting conventions and session hours differ.",
    },
  },
  marketState: {
    term: { id: "Status sesi", en: "Session state" },
    beginner: {
      id: "Apakah pasar untuk instrumen ini sedang buka, tutup, atau dalam sesi pra/pasca perdagangan.",
      en: "Whether this instrument's market is open, closed, or in a pre/post-trading session.",
    },
    expert: {
      id: "Status yang dilaporkan provider. Saat tutup, harga terakhir adalah penutupan resmi dan perubahan harian berhenti bergerak.",
      en: "The provider-reported state. When closed, the last price is the official close and the daily change stops moving.",
    },
  },

  // ------------------------------------------------------------- fundamentals
  marketCap: {
    term: { id: "Kapitalisasi pasar", en: "Market capitalisation" },
    beginner: {
      id: "Nilai total seluruh saham perusahaan: harga per saham dikali jumlah saham beredar.",
      en: "The total value of all of a company's shares: share price times shares outstanding.",
    },
    expert: {
      id: "Kapitalisasi ekuitas saja — tidak termasuk utang bersih, sehingga bukan nilai perusahaan (enterprise value).",
      en: "Equity capitalisation only — it excludes net debt, so it is not enterprise value.",
    },
  },
  peRatio: {
    term: { id: "Rasio P/E", en: "P/E ratio" },
    beginner: {
      id: "Berapa kali laba setahun yang dibayar pasar untuk satu saham. Semakin tinggi, semakin besar ekspektasi pertumbuhan yang sudah dihargai.",
      en: "How many years of earnings the market pays for one share. Higher means more growth expectation is already priced in.",
    },
    expert: {
      id: "Harga dibagi laba per saham. Tidak bermakna saat laba negatif, dan tidak dapat dibandingkan lintas sektor tanpa penyesuaian struktur modal serta siklus.",
      en: "Price divided by earnings per share. Meaningless when earnings are negative, and not comparable across sectors without adjusting for capital structure and cycle.",
    },
  },
  eps: {
    term: { id: "EPS", en: "EPS" },
    beginner: {
      id: "Laba bersih yang menjadi hak setiap satu lembar saham.",
      en: "The net profit attributable to each single share.",
    },
    expert: {
      id: "Laba per saham. Perhatikan apakah angka yang dilaporkan basic atau diluted, dan apakah trailing atau forward.",
      en: "Earnings per share. Check whether the reported figure is basic or diluted, and trailing or forward.",
    },
  },
  profitMargin: {
    term: { id: "Margin laba", en: "Profit margin" },
    beginner: {
      id: "Dari setiap 100 rupiah penjualan, berapa yang tersisa menjadi laba bersih.",
      en: "Out of every 100 in sales, how much is left as net profit.",
    },
    expert: {
      id: "Laba bersih dibagi pendapatan. Tingkat normalnya sangat berbeda antar sektor, sehingga perbandingan hanya sahih dalam industri sejenis.",
      en: "Net income divided by revenue. Normal levels differ sharply by sector, so comparison is only valid within an industry.",
    },
  },
  returnOnEquity: {
    term: { id: "ROE", en: "Return on equity" },
    beginner: {
      id: "Seberapa efisien perusahaan mengubah modal pemegang saham menjadi laba.",
      en: "How efficiently a company turns shareholder capital into profit.",
    },
    expert: {
      id: "Laba bersih dibagi ekuitas rata-rata. ROE tinggi dapat berasal dari leverage tinggi, jadi baca bersama rasio utang.",
      en: "Net income divided by average equity. A high ROE can come from high leverage, so read it alongside debt ratios.",
    },
  },
  beta: {
    term: { id: "Beta", en: "Beta" },
    beginner: {
      id: "Seberapa besar harga saham ini biasanya ikut bergerak saat pasar bergerak. Di atas 1 berarti biasanya lebih liar dari pasar.",
      en: "How much this share typically moves when the market moves. Above 1 means it usually swings wider than the market.",
    },
    expert: {
      id: "Sensitivitas terhadap benchmark dari regresi imbal hasil historis. Bergantung pada pilihan benchmark dan jendela estimasi provider.",
      en: "Sensitivity to a benchmark from a regression of historical returns. Depends on the provider's benchmark choice and estimation window.",
    },
  },
  dividendYield: {
    term: { id: "Dividend yield", en: "Dividend yield" },
    beginner: {
      id: "Dividen setahun dibandingkan harga saham saat ini, dalam persen.",
      en: "A year of dividends compared to the current share price, in percent.",
    },
    expert: {
      id: "Dividen per saham dibagi harga. Yield yang melonjak sering merupakan akibat harga jatuh, bukan kenaikan dividen.",
      en: "Dividend per share divided by price. A spiking yield is often the result of a falling price, not a rising dividend.",
    },
  },

  // --------------------------------------------------------------------- macro
  cpi: {
    term: { id: "CPI / Inflasi", en: "CPI / Inflation" },
    beginner: {
      id: "Ukuran kenaikan harga barang dan jasa sehari-hari. Inflasi tinggi berarti uang yang sama membeli lebih sedikit.",
      en: "A measure of how much everyday prices are rising. High inflation means the same money buys less.",
    },
    expert: {
      id: "Consumer Price Index. FinLens menampilkan perubahan tahunan sebagai persentase; perhatikan revisi dan perbedaan antara headline dan inti.",
      en: "Consumer Price Index. FinLens shows the year-over-year change as a percentage; watch for revisions and the headline versus core distinction.",
    },
    source: "FRED",
  },
  fedFunds: {
    term: { id: "Fed funds rate", en: "Fed funds rate" },
    beginner: {
      id: "Suku bunga acuan bank sentral Amerika Serikat. Bunga naik biasanya membuat pinjaman lebih mahal dan menekan aset berisiko.",
      en: "The US central bank's policy interest rate. Higher rates usually make borrowing costlier and pressure risk assets.",
    },
    expert: {
      id: "Effective federal funds rate. Menjadi jangkar biaya modal jangka pendek dan titik acuan diskonto lintas kelas aset.",
      en: "The effective federal funds rate. It anchors short-term funding costs and the discounting reference across asset classes.",
    },
    source: "FRED",
  },
  treasury10y: {
    term: { id: "Yield Treasury 10 tahun", en: "10-year Treasury yield" },
    beginner: {
      id: "Imbal hasil obligasi pemerintah AS bertenor 10 tahun — sering dipakai sebagai patokan bunga jangka panjang dunia.",
      en: "The return on 10-year US government bonds — widely used as the world's long-term interest rate benchmark.",
    },
    expert: {
      id: "Yield konstan-maturitas 10 tahun. Naiknya yield menaikkan tingkat diskonto dan cenderung menekan valuasi aset berdurasi panjang.",
      en: "The 10-year constant-maturity yield. Rising yields raise discount rates and tend to compress long-duration asset valuations.",
    },
    source: "FRED",
  },
  yieldCurve: {
    term: { id: "Spread 10Y–2Y", en: "10Y–2Y spread" },
    beginner: {
      id: "Selisih bunga obligasi 10 tahun dan 2 tahun. Nilai negatif (kurva terbalik) secara historis sering mendahului perlambatan ekonomi.",
      en: "The gap between 10-year and 2-year bond yields. A negative value (an inverted curve) has historically often preceded economic slowdowns.",
    },
    expert: {
      id: "Kemiringan kurva imbal hasil. Inversi adalah sinyal historis dengan lead time panjang dan variabel — konteks, bukan pemicu.",
      en: "The slope of the yield curve. Inversion is a historical signal with a long and variable lead time — context, not a trigger.",
    },
    source: "FRED",
  },
  unemployment: {
    term: { id: "Tingkat pengangguran", en: "Unemployment rate" },
    beginner: {
      id: "Persentase angkatan kerja yang sedang mencari pekerjaan. Kenaikan tajam menandakan ekonomi melemah.",
      en: "The share of the labour force looking for work. A sharp rise signals a weakening economy.",
    },
    expert: {
      id: "Tingkat pengangguran headline (U-3). Baca bersama tingkat partisipasi, karena penurunan partisipasi dapat menekan angka ini tanpa perbaikan riil.",
      en: "The headline (U-3) unemployment rate. Read alongside the participation rate, since falling participation can suppress this figure without real improvement.",
    },
    source: "FRED",
  },
  riskRegime: {
    term: { id: "Rezim risiko", en: "Risk regime" },
    beginner: {
      id: "Ringkasan suasana pasar secara umum: tenang, perlu diwaspadai, atau tertekan.",
      en: "A summary of the overall market mood: calm, worth watching, or stressed.",
    },
    expert: {
      id: "Label heuristik dari ambang pada indikator makro yang terlihat di layar. Sepenuhnya dapat ditelusuri dan sengaja sederhana — bukan model risiko.",
      en: "A heuristic label from thresholds over the macro indicators visible on screen. Fully traceable and deliberately simple — not a risk model.",
    },
  },

  // ------------------------------------------------------------------------ fx
  baseCurrency: {
    term: { id: "Mata uang dasar", en: "Base currency" },
    beginner: {
      id: "Mata uang pembanding. Semua kurs pada tabel menunjukkan berapa unit mata uang lain yang setara dengan 1 unit mata uang dasar.",
      en: "The reference currency. Every rate in the table shows how many units of another currency equal 1 unit of the base.",
    },
    expert: {
      id: "Kurs referensi, bukan kurs transaksi. Tidak memuat spread bid/ask maupun biaya konversi bank.",
      en: "Reference rates, not dealable rates. They carry no bid/ask spread and no bank conversion cost.",
    },
  },
  crossRate: {
    term: { id: "Cross rate", en: "Cross rate" },
    beginner: {
      id: "Kurs antara dua mata uang yang dihitung lewat mata uang ketiga sebagai perantara.",
      en: "The rate between two currencies, derived through a third currency as an intermediary.",
    },
    expert: {
      id: "Diturunkan dari kurs terhadap basis yang sama. Selisih triangular kecil dapat muncul karena waktu pengambilan tiap kurs berbeda.",
      en: "Derived from rates against a shared base. Small triangular discrepancies can appear because each rate is captured at a slightly different time.",
    },
  },
  correlation: {
    term: { id: "Korelasi", en: "Correlation" },
    beginner: {
      id: "Seberapa mirip dua aset bergerak. +1 berarti hampir selalu searah, −1 berlawanan arah, 0 tidak berhubungan.",
      en: "How similarly two assets move. +1 means almost always in the same direction, −1 opposite, 0 unrelated.",
    },
    expert: {
      id: "Korelasi Pearson atas imbal hasil harian yang tumpang tindih pada jendela yang ditampilkan. Tidak stabil sepanjang waktu dan meningkat tajam saat pasar tertekan.",
      en: "Pearson correlation over overlapping daily returns across the displayed window. It is unstable through time and rises sharply during market stress.",
    },
    formula: "Pearson r over aligned daily returns",
  },

  // ----------------------------------------------------------------- portfolio
  costBasis: {
    term: { id: "Harga perolehan", en: "Cost basis" },
    beginner: {
      id: "Harga rata-rata saat kamu membeli posisi ini — dasar untuk menghitung untung atau rugi.",
      en: "The average price you paid for this position — the baseline for profit or loss.",
    },
    expert: {
      id: "Basis yang dimasukkan pengguna. FinLens tidak menyesuaikannya untuk aksi korporasi, biaya, atau pajak.",
      en: "The user-entered basis. FinLens does not adjust it for corporate actions, fees, or tax.",
    },
  },
  unrealizedPnl: {
    term: { id: "P&L belum terealisasi", en: "Unrealised P&L" },
    beginner: {
      id: "Untung atau rugi di atas kertas jika posisi dijual pada harga sekarang. Belum menjadi uang sungguhan sampai dijual.",
      en: "Paper profit or loss if the position were sold at the current price. It is not real money until sold.",
    },
    expert: {
      id: "(harga pasar − basis) × kuantitas, dalam mata uang instrumen. Tidak dikonversi ke mata uang pelaporan tunggal dan tidak memuat biaya transaksi.",
      en: "(market price − basis) × quantity, in the instrument's own currency. It is not converted to a single reporting currency and excludes transaction costs.",
    },
  },

  // --------------------------------------------------------------------- news
  sentiment: {
    term: { id: "Sentimen berita", en: "News sentiment" },
    beginner: {
      id: "Perkiraan apakah nada sebuah berita positif, negatif, atau netral.",
      en: "An estimate of whether an article's tone is positive, negative, or neutral.",
    },
    expert: {
      id: "Skor berbasis leksikon atas judul dan deskripsi — pencocokan kata kunci, bukan model bahasa. Sarkasme, negasi, dan konteks tidak tertangkap.",
      en: "A lexicon-based score over headline and description — keyword matching, not a language model. Sarcasm, negation, and context are not captured.",
    },
  },
  relevance: {
    term: { id: "Relevansi", en: "Relevance" },
    beginner: {
      id: "Perkiraan seberapa erat berita ini terkait dengan instrumen yang sedang kamu lihat.",
      en: "An estimate of how closely this article relates to the instrument you are viewing.",
    },
    expert: {
      id: "Skor heuristik dari jumlah simbol yang terdeteksi dan kategori berita. Peringkat kasar untuk pengurutan, bukan ukuran kalibrasi.",
      en: "A heuristic score from the number of detected symbols and the article category. A rough ranking aid for sorting, not a calibrated measure.",
    },
  },

  // -------------------------------------------------------------- data quality
  asOf: {
    term: { id: "Waktu data", en: "As of" },
    beginner: {
      id: "Kapan angka ini terakhir diperbarui dari sumbernya. Data pasar gratis sering tertunda beberapa menit.",
      en: "When this figure was last refreshed from its source. Free market data is often delayed by several minutes.",
    },
    expert: {
      id: "Stempel waktu provider bila tersedia, jika tidak waktu pengambilan FinLens. Cakupan intraday mengikuti batas free tier tiap provider.",
      en: "The provider's own timestamp where available, otherwise FinLens's fetch time. Intraday coverage follows each provider's free-tier limits.",
    },
  },
  cacheAge: {
    term: { id: "Usia cache", en: "Cache age" },
    beginner: {
      id: "Berapa lama data ini disimpan sebelum diambil ulang, agar batas pemakaian sumber gratis tidak terlampaui.",
      en: "How long this data is held before being refetched, so free-source usage limits are not exceeded.",
    },
    expert: {
      id: "TTL per kelas aset pada tabel provider_cache. Tanpa DATABASE_URL cache nonaktif dan setiap permintaan langsung memanggil provider.",
      en: "A per-asset-class TTL in the provider_cache table. Without DATABASE_URL the cache is disabled and every request calls the provider directly.",
    },
  },

  // --------------------------------------------------------- quantitative
  hurst: {
    term: { id: "Eksponen Hurst", en: "Hurst exponent" },
    beginner: {
      id: "Mengukur apakah harga instrumen ini di masa lalu cenderung melanjutkan arahnya atau berbalik. Di atas 0,5 cenderung melanjutkan, di bawah 0,5 cenderung berbalik.",
      en: "Measures whether this instrument's price has historically tended to keep going in one direction or to turn back. Above 0.5 leans toward continuing, below 0.5 toward reverting.",
    },
    expert: {
      id: "Estimasi rescaled-range atas imbal hasil harian. Nilai 0,5 setara dengan random walk. Estimasinya sensitif terhadap panjang sampel dan perubahan rezim, jadi bacalah sebagai deskripsi periode yang diukur, bukan sebagai properti permanen instrumen.",
      en: "A rescaled-range estimate over daily returns. A value of 0.5 corresponds to a random walk. The estimate is sensitive to sample length and regime change, so read it as a description of the measured period rather than a permanent property of the instrument.",
    },
    formula: "log(R/S) / log(n), fitted across nested windows",
  },
  meanReversionHalfLife: {
    term: { id: "Half-life mean reversion", en: "Mean-reversion half-life" },
    beginner: {
      id: "Perkiraan berapa hari yang dibutuhkan harga untuk menutup separuh jaraknya dari rata-rata, berdasarkan perilaku masa lalu.",
      en: "An estimate of how many days the price has taken to close half the gap back to its average, based on past behaviour.",
    },
    expert: {
      id: "Diturunkan dari regresi Ornstein-Uhlenbeck atas perubahan harga terhadap level harga. Hanya bermakna bila koefisien regresinya negatif; seri yang tren membuat estimasi ini tidak stabil dan FinLens menolak menampilkannya.",
      en: "Derived from an Ornstein-Uhlenbeck regression of price change on price level. Only meaningful when the regression coefficient is negative; a trending series makes the estimate unstable, and FinLens declines to show it in that case.",
    },
    formula: "-ln(2) / lambda, from d(price) = lambda * price + c",
  },
  valueAtRisk: {
    term: { id: "Value at Risk (95%)", en: "Value at Risk (95%)" },
    beginner: {
      id: "Kerugian harian yang terlampaui pada 5% hari terburuk dalam periode yang diukur. Bukan kerugian maksimum.",
      en: "The daily loss exceeded on the worst 5% of days in the measured period. It is not the maximum possible loss.",
    },
    expert: {
      id: "Kuantil ke-5 empiris dari distribusi imbal hasil harian pada periode sampel, tanpa asumsi normalitas. VaR tidak mengatakan apa pun tentang seberapa buruk 5% ekor itu; untuk itu gunakan CVaR.",
      en: "The empirical 5th percentile of the daily return distribution over the sample period, with no normality assumption. VaR says nothing about how bad that 5% tail gets; CVaR answers that.",
    },
  },
  piotroski: {
    term: { id: "Piotroski F-Score", en: "Piotroski F-Score" },
    beginner: {
      id: "Sembilan pemeriksaan sederhana atas laporan keuangan: profitabilitas, utang, dan efisiensi. Semakin tinggi skornya, semakin banyak pemeriksaan yang lolos.",
      en: "Nine simple checks over the financial statements: profitability, leverage, and efficiency. The higher the score, the more checks the company passed.",
    },
    expert: {
      id: "Skor 0-9 dari kriteria Piotroski (2000). FinLens juga menampilkan berapa kriteria yang benar-benar bisa dievaluasi, karena kriteria yang datanya tidak dilaporkan dilewati, bukan dihitung gagal.",
      en: "A 0-9 score from the Piotroski (2000) criteria. FinLens also reports how many criteria could actually be evaluated, because a criterion whose inputs are unreported is skipped rather than counted as a failure.",
    },
  },
  altmanZ: {
    term: { id: "Altman Z''-Score", en: "Altman Z''-Score" },
    beginner: {
      id: "Ukuran ringkas tekanan keuangan dari neraca dan laba. Nilai rendah berarti struktur keuangannya lebih rapuh menurut model ini.",
      en: "A compact measure of financial stress from the balance sheet and earnings. A low value means the financial structure is more fragile according to this model.",
    },
    expert: {
      id: "Varian Z'' untuk perusahaan non-manufaktur dan pasar berkembang. Model ini dikalibrasi pada perusahaan industri AS; penerapannya pada bank dan perusahaan asuransi tidak valid karena struktur neracanya berbeda secara mendasar.",
      en: "The Z'' variant for non-manufacturers and emerging markets. The model was calibrated on US industrial companies; applying it to banks and insurers is not valid, because their balance sheets are structurally different.",
    },
  },
  volumeProfile: {
    term: { id: "Profil volume", en: "Volume profile" },
    beginner: {
      id: "Menunjukkan pada rentang harga mana volume perdagangan terbanyak terjadi. Titik tersibuk disebut Point of Control.",
      en: "Shows which price range saw the most trading volume. The busiest level is called the Point of Control.",
    },
    expert: {
      id: "Dibangun dari volume candle harian yang dialokasikan ke bin harga, bukan dari data tick. Value area mencakup 70% volume di sekitar POC. Karena berbasis candle harian, profil ini tidak bisa memisahkan sisi beli dan sisi jual.",
      en: "Built by allocating daily candle volume into price bins, not from tick data. The value area covers 70% of volume around the POC. Being candle-based, the profile cannot separate the buy side from the sell side.",
    },
  },
  metricOrigin: {
    term: { id: "Asal metrik", en: "Metric origin" },
    beginner: {
      id: "Menandai apakah suatu angka dilaporkan langsung oleh penyedia data atau dihitung sendiri oleh FinLens dari baris laporan keuangan.",
      en: "Marks whether a figure was reported directly by the data provider or computed by FinLens from reported statement lines.",
    },
    expert: {
      id: "FinLens tidak pernah mengisi metrik yang salah satu inputnya tidak tersedia. Metrik tanpa nilai berarti input yang dibutuhkan tidak dipublikasikan, bukan bernilai nol, dan tidak pernah diganti angka perkiraan.",
      en: "FinLens never fills in a metric when one of its inputs is unavailable. A metric with no value means a required input is unpublished, not that it is zero, and it is never substituted with an estimate.",
    },
  },
  fearGreed: {
    term: { id: "Indeks Fear & Greed", en: "Fear & Greed Index" },
    beginner: {
      id: "Ukuran suasana pasar dari 0 (sangat takut) sampai 100 (sangat serakah), disusun dari beberapa indikator sekaligus.",
      en: "A market-mood measure from 0 (extreme fear) to 100 (extreme greed), assembled from several indicators at once.",
    },
    expert: {
      id: "Untuk kripto, FinLens menampilkan indeks Alternative.me apa adanya. Untuk saham, FinLens menghitung ukurannya sendiri dari lebar pasar, momentum, dan volatilitas -- itu bukan indeks CNN dan tidak boleh dibandingkan angkanya secara langsung.",
      en: "For crypto, FinLens shows the Alternative.me index as published. For equities, FinLens computes its own measure from breadth, momentum, and volatility -- that is not CNN's index and its number should not be compared to it directly.",
    },
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY_DATA;

export const GLOSSARY: Record<GlossaryKey, GlossaryEntry> = GLOSSARY_DATA;

export const glossaryKeys = Object.keys(GLOSSARY_DATA) as GlossaryKey[];
