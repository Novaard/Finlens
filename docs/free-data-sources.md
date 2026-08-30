# FinLens Free Data Sources

Seluruh data FinLens berasal dari sumber gratis, dan setiap jalur utama kini **keyless-first**: harga, fundamental, makro, FX, berita, order book kripto, on-chain, sentimen, dan rotasi narasi semuanya punya sumber tanpa kunci di depan. Aplikasi berjalan penuh dengan `.env` kosong; kunci API hanya menambah kedalaman, bukan menjadi syarat.

## Sumber aktif

| Sumber | Kunci | Cakupan | Peran dalam FinLens |
| --- | --- | --- | --- |
| **Yahoo Finance** | tidak perlu | Harga, OHLCV, rentang 52 minggu, volume, pencarian instrumen, screener bawaan, laporan keuangan lintas pasar | Kutipan, grafik, indikator teknikal, screener, watchboard global, dan fundamental untuk emiten non-AS |
| **SEC EDGAR** | tidak perlu | Laporan resmi 10-K/10-Q dari direktori ±10 ribu emiten AS | **Sumber utama fundamental AS**: pendapatan, laba, arus kas, neraca, EPS — 5 periode tahunan + 8 kuartalan |
| **World Bank** | tidak perlu | Indikator makro tahunan untuk seluruh negara | Makro lintas negara dengan Indonesia di urutan pertama: pertumbuhan PDB, inflasi, pengangguran, PDB per kapita, neraca berjalan, suku bunga riil |
| **Frankfurter (ECB)** | tidak perlu | Kurs referensi ECB (~30 mata uang) | Sumber FX utama |
| **open.er-api.com** | tidak perlu | ~160 mata uang, diperbarui harian | Penambal FX untuk mata uang di luar cakupan ECB, digabung ke hasil Frankfurter |
| **84 feed RSS penerbit dan lembaga** | tidak perlu | Berita pasar, bank sentral, badan statistik, dan per kelas aset | Dasar seluruh permukaan berita — lihat komposisinya di bawah |
| **Indodax** | tidak perlu | Kedalaman level-2 (150 level per sisi) dan ticker untuk enam pasangan IDR | Order book kripto sungguhan dan pembanding premi harga Indonesia |
| **Blockchain.com** | tidak perlu | Statistik jaringan Bitcoin dan mempool transaksi belum terkonfirmasi | Hash rate, kesulitan, volume 24 jam, dan transfer skala whale |
| **CoinGecko** | opsional `COINGECKO_API_KEY` | Kategori tema, pencarian yang sedang tren, agregat pasar global, harga spot | Rotasi narasi, dominasi BTC/ETH, harga referensi untuk arbitrase. Kunci hanya menaikkan rate limit |
| **Alternative.me** | tidak perlu | Indeks Fear & Greed kripto beserta riwayatnya | Indeks pihak ketiga, dilaporkan apa adanya bersama metodologinya |
| **Alpha Vantage** | `ALPHA_VANTAGE_API_KEY` | Quote, time series harian, OVERVIEW, EARNINGS, EARNINGS_CALENDAR | Cadangan terakhir untuk fundamental dan kalender earnings. Free tier hanya 25 permintaan/hari, karena itu SEC EDGAR dan Yahoo dipakai lebih dulu |
| **FRED** | `FRED_API_KEY` | CPI, pengangguran, Fed funds, yield Treasury, tanggal rilis | Snapshot makro bulanan AS, rezim risiko, kalender rilis ekonomi |
| **ExchangeRate-API** | `EXCHANGERATE_API_KEY` | Kurs spot | Cadangan FX terakhir; jarang perlu diset karena dua sumber keyless sudah menutupi 160+ mata uang |
| **NewsAPI** | `NEWS_API_KEY` | Headline tambahan berbahasa Inggris | Pelengkap opsional; mengembalikan daftar kosong bila kunci tidak ada |

## Rantai FX yang digabung

Urutannya Frankfurter → open.er-api → ExchangeRate-API, dan provider berkunci sengaja ditaruh paling belakang supaya FinLens tetap jalan dengan `.env` kosong. Yang tidak terlihat dari urutan itu: ketika Frankfurter yang menang, FinLens melakukan **panggilan kedua** ke open.er-api lalu menggabungkan keduanya. ECB hanya menerbitkan sekitar tiga puluh mata uang, sehingga sendirian ia meninggalkan pembaca di Riyadh, Ho Chi Minh City, atau Buenos Aires tanpa kurs sama sekali. Penggabungan mempertahankan angka ECB di mana pun ia ada dan **hanya mengisi lubangnya** dari sumber yang lebih luas, jadi tidak ada kurs yang diam-diam ditukar dengan yang kurang otoritatif. Bila penggabungan benar-benar mengisi sesuatu, string sumber menyebut jumlahnya secara eksplisit.

Frankfurter tidak mencantumkan mata uang basis di peta kursnya sendiri, jadi FinLens menyisipkan kurs identitas agar konsumen tidak perlu menangani kasus khusus. Setiap hasil membawa waktu as-of milik provider — tanggal ECB, atau `time_last_update_utc` — bukan waktu FinLens mengambilnya.

## Komposisi 84 feed berita

| Ukuran | Nilai |
| --- | --- |
| Total feed terdaftar | 84 |
| Bahasa | 65 Inggris, 19 dalam 10 bahasa lain (6 Indonesia, 3 Spanyol, 2 Portugis, 2 Italia, masing-masing 1 Jerman, Prancis, Belanda, Swedia, Norwegia, Polandia) |
| Feed global (tanpa tag pasar) | 17 |
| Pasar dengan feed lokal khusus | 34 |
| Pasar tanpa feed lokal gratis | 2 — Korea Selatan dan Taiwan |

Feed dikelompokkan menurut peran: kawat pasar global (CNBC, Yahoo Finance, MarketWatch, Nasdaq, Seeking Alpha, FT, The Economist, Investing.com), bank sentral dan lembaga publik (Fed, ECB, BoE, BoJ, RBA, BoC, SNB, Riksbank, SEC, BLS, BEA, EIA), Indonesia (Kontan, CNBC Indonesia, detikFinance, Antara, Tempo, Katadata), Asia-Pasifik, Eropa, Amerika, Timur Tengah dan Afrika, lalu feed per kelas aset (kripto, komoditas, FX).

Beberapa hal yang menentukan kualitas panel berita:

- **Setiap URL diuji sebelum didaftarkan.** Feed yang menjawab 403/404 atau tidak mengembalikan item dibuang, bukan dikirim sebagai entri mati.
- **Urutan pemilihan feed penting.** Ketika pembaca menyebut pasarnya, urutannya lokal → global → regional, lalu dipotong pada batas 26 feed. Karena itu, saat batas menggigit, yang terbuang selalu liputan asing, tidak pernah pasar asal pembaca. Feed yang menyebut maksimal tiga pasar dihitung sebagai pers lokal pasar itu; yang menyebut lebih banyak dihitung liputan regional.
- **Yang dilaporkan adalah feed yang menjawab, bukan yang dipilih.** Panel menampilkan berapa feed benar-benar mengembalikan artikel; melaporkan jumlah yang *dipilih* membuat angkanya tidak pernah bergerak justru ketika semua sumber sedang mati.
- **Deduplikasi berjalan atas URL kanonik dan judul ternormalisasi**, setelah diurutkan terbaru dulu, sehingga salinan yang bertahan adalah yang paling baru stempelnya. URL kanonik membuang hash, query string, awalan `www.`, dan garis miring penutup — satu pengumuman tender Tempo pernah muncul tujuh kali dalam feed dua puluh item karena parameter kampanye yang berbeda-beda.
- **Korea Selatan dan Taiwan diumumkan, bukan dibiarkan kosong.** Keduanya ada di `MARKETS_WITHOUT_LOCAL_FEED` dan disurfacekan pada payload cakupan berita, sehingga UI dapat mengatakan alasannya alih-alih membiarkan pembaca melihat panel tipis tanpa penjelasan.

> **Aturan CDATA di parser RSS.** `unwrapCdata` **wajib** berjalan sebelum penghapusan tag. `<![CDATA[Judul berita]]>` tidak mengandung `>` di dalamnya, sehingga seluruhnya cocok dengan pola tag `<[^>]*>`; menghapus tag lebih dulu ikut menghapus judulnya, menyisakan judul kosong, dan `parseFeed` lalu membuang entri itu. Menurut catatan di kode, kekeliruan urutan ini pernah diam-diam mengosongkan 23 dari 84 feed terdaftar, termasuk seluruh sumber Indonesia. Penghapusan tag juga dijalankan **dua kali** dengan pendekodean entitas di antaranya, karena feed yang meng-escape HTML-nya (`&lt;p&gt;`) baru memperlihatkan tag itu setelah entitasnya didekode. Aturan-aturan ini dikunci oleh `server/providers/rss.test.ts`.

## Endpoint Yahoo Finance yang dipakai

| Endpoint | Status | Kegunaan |
| --- | --- | --- |
| `/v8/finance/chart/{symbol}` | berfungsi | Candle OHLCV **dan** blok `meta` berisi harga, rentang harian, rentang 52 minggu, volume, mata uang, bursa |
| `/v7/finance/spark?symbols=…` | berfungsi, maks. **20 simbol** per permintaan | Kutipan batch untuk screener dan watchboard; daftar simbol dipotong per 20 lalu dikirim paralel |
| `/v1/finance/search` | berfungsi | Autocomplete instrumen |
| `/v1/finance/screener/predefined/saved` | berfungsi, maks. 250 baris | Delapan screen bawaan, dengan field yang tidak dibawa `spark`: kapitalisasi pasar, P/E trailing dan forward, price-to-book, EPS, rata-rata 50/200 hari, volume rata-rata 3 bulan |
| `/ws/fundamentals-timeseries/v1/finance/timeseries/{symbol}` | berfungsi, **tanpa kunci dan tanpa crumb** | 24 seri laporan keuangan tahunan/kuartalan — inilah sumber neraca dan arus kas yang sebenarnya |
| `/v10/finance/quoteSummary/{symbol}` | perlu cookie + crumb | Sembilan modul: profil, statistik kunci, data finansial, tren earnings, dan laporan laba rugi |
| `/v7/finance/quote` | **401 Unauthorized** | Tidak dipakai; digantikan `spark` dan blok `meta` dari `chart` |

> **Modul laporan `quoteSummary` separuh mati.** `incomeStatementHistory` masih menjawab, tetapi `balanceSheetHistory` dan `cashflowStatementHistory` mengembalikan array kosong untuk setiap simbol yang diuji — itulah sebabnya emiten seperti BBCA.JK sempat menampilkan kapitalisasi pasar dan P/E tanpa aset, tanpa arus kas, dan karenanya tanpa metrik leverage, likuiditas, maupun konversi kas. Endpoint `fundamentals-timeseries` adalah penggantinya. FinLens **menggabungkan** keduanya per tanggal akhir periode: `quoteSummary` menang di mana ia punya angka (itu angka yang sama dengan yang tampil di situs Yahoo), dan timeseries mengisi sisanya — yang dalam praktiknya berarti seluruh neraca dan laporan arus kas. Seri yang benar-benar kosong bermakna, bukan kegagalan: bank tidak menyusun neraca terklasifikasi, jadi `annualCurrentAssets` memang tidak ada untuk BBCA.JK.

> **Wajib untuk Yahoo:** setiap permintaan harus menyertakan `User-Agent` peramban. Tanpa header tersebut seluruh endpoint menjawab `429 Edge: Too Many Requests` sejak permintaan pertama — bukan karena kuota. Semua permintaan keluar dari `server/providers/` melewati `server/providers/http.ts` yang sudah menyetel header ini. Akses `quoteSummary` memerlukan jabat tangan dua langkah: ambil cookie sesi dari `fc.yahoo.com` (yang mengirim `Set-Cookie` bahkan pada 404), tukarkan dengan crumb di `/v1/test/getcrumb`, lalu kirim keduanya. Sesi disimpan satu jam dan dibangun ulang otomatis sekali ketika Yahoo menjawab 401 atau 403.

> **Wajib untuk SEC:** setiap permintaan ke `sec.gov` dan `data.sec.gov` harus menyertakan `User-Agent` deskriptif berisi alamat kontak, sesuai kebijakan SEC; tanpa itu jawabannya `403`. SEC juga meminta tidak lebih dari 10 permintaan per detik. Dua hal lain yang ditangani FinLens saat membaca XBRL: (1) emiten berpindah tag antar tahun — NVIDIA memakai `RevenueFromContractWithCustomerExcludingAssessedTax` sampai FY2022 lalu `Revenues` sesudahnya, sehingga seluruh tag alias digabung (hanya yang satuannya sama, agar angka per-saham tidak pernah tercampur ke deret moneter) dan tiap periode diambil dari pengajuan terbaru; (2) satu ticker dapat berpindah ke entitas CIK baru setelah reorganisasi — `XOM` kini menunjuk holding yang belum memiliki 10-K, sehingga FinLens memakai periode kuartalan terbaru sebagai gantinya dan menandainya alih-alih menampilkan panel kosong.

## Batasan lisensi dan cakupan yang perlu diperhatikan

- **NewsAPI Developer plan** hanya untuk pengembangan dan pengujian (100 permintaan/hari, artikel tertunda 24 jam). Ketentuan penyedia melarang penggunaan staging maupun produksi. Karena 84 feed sindikasi sudah keyless, NewsAPI kini murni opsional. [6]
- **Google News RSS sengaja tidak dipakai.** Ketentuan feed-nya membatasi penggunaan pada pembaca feed pribadi, bukan aplikasi.
- **Yahoo Finance** memakai endpoint publik tidak resmi. Cakupan dan ketersediaannya dapat berubah tanpa pemberitahuan.
- **Tidak ada order book ekuitas.** Tidak ada feed gratis yang menyediakannya — bursa menjualnya sebagai produk. FinLens tidak mengirim tampilan DOM ekuitas sama sekali, ketimbang mengarangnya.
- **On-chain hanya Bitcoin, dan tanpa atribusi pemilik.** Rantai lain memerlukan kunci API (Etherscan dan sejenisnya), sedangkan memetakan dompet ke entitas bernama adalah produk komersial (Arkham, Nansen, Chainalysis). FinLens melaporkan *apa* yang bergerak, tidak pernah *siapa* yang menggerakkan. Feed whale juga merupakan sampel mempool langsung — berubah tiap panggilan dan tidak ekshaustif.
- **Gauge sentimen ekuitas adalah milik FinLens sendiri**, bukan Indeks Fear & Greed CNN, yang memblokir akses otomatis. Ia diberi label demikian supaya tidak dikira indeks terbitan yang mungkin pernah dibaca pengguna di tempat lain.
- **Premi arbitrase bukan peluang yang bisa dieksekusi.** Angkanya belum memperhitungkan biaya transaksi, penarikan dan jaringan, selisih bid/ask, serta waktu pemindahan dana antar-bursa — gabungannya biasanya melebihi premi itu sendiri, dan kedua harga diambil terpaut beberapa detik.

## Sumber gratis terverifikasi yang belum diintegrasikan

Diuji dan berfungsi dari lingkungan ini, siap menjadi penambahan berikutnya:

| Sumber | Kunci | Potensi kegunaan |
| --- | --- | --- |
| **US Treasury FiscalData** | tidak perlu | Suku bunga rata-rata dan kurva imbal hasil AS |
| **ECB Data Portal** | tidak perlu | Deret waktu resmi zona euro (berbeda dari feed RSS ECB yang sudah dipakai untuk berita) |
| **Eurostat** | tidak perlu | HICP dan statistik Eropa |
| **Wikidata** | tidak perlu | Metadata dan identitas perusahaan |

Terblokir pada jaringan mesin ini (bukan masalah kode): `api.binance.com`, `api.coinbase.com`, `api.kraken.com`, `api.gdeltproject.org`.

## Prinsip penyajian

Setiap angka ditampilkan bersama waktu pembaruan atau tanggal as-of dari penyedianya, dan waktu itu diambil dari provider bila ia menerbitkannya — tanggal ECB untuk FX, tanggal pengajuan terbaru untuk SEC — bukan waktu FinLens mengambil datanya. Label seperti **rezim risiko** dan sinyal teknikal terkonsolidasi adalah heuristik transparan atas indikator yang terlihat di layar. Panel order book, arbitrase, whale on-chain, rotasi narasi, dan sentimen masing-masing membawa string metode dan peringatannya sendiri dalam bahasa Indonesia dan Inggris, langsung dari provider layer. Semuanya bukan prediksi harga dan bukan rekomendasi investasi personal.

Ketika sebuah penyedia gagal, FinLens menampilkan status tidak tersedia secara eksplisit dan tidak pernah menggantinya dengan angka lain. Nilai yang tidak dapat dihitung dikembalikan sebagai `null`, bukan 0 — korelasi tanpa cukup overlap, rata-rata regional tanpa anggota, komponen sentimen tanpa data. Penjelasannya di [`docs/architecture.md`](architecture.md); rincian teknis tiap provider beserta lapisan cache-nya ada di [`docs/providers.md`](providers.md).

## Referensi

[1]: https://fred.stlouisfed.org/docs/api/fred/ "FRED API Documentation"
[2]: https://www.alphavantage.co/documentation/ "Alpha Vantage API Documentation"
[3]: https://frankfurter.dev/ "Frankfurter — ECB reference rates"
[4]: https://www.exchangerate-api.com/docs/overview "ExchangeRate-API Documentation"
[5]: https://www.sec.gov/os/webmaster-faq#developers "SEC EDGAR developer guidance"
[6]: https://newsapi.org/pricing "NewsAPI Pricing"
[7]: https://data.worldbank.org/ "World Bank Open Data"
[8]: https://docs.coingecko.com/reference/introduction "CoinGecko API Documentation"
