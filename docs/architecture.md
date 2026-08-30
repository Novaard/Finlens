# FinLens Architecture Decisions

FinLens memakai React 19 pada klien, tRPC sebagai kontrak antarmuka, Express sebagai server aplikasi, dan Drizzle di atas **SQLite, PostgreSQL, atau MySQL** — driver dipilih dari skema `DATABASE_URL`, dan SQLite adalah default yang membuat file, direktori, serta skemanya sendiri saat pertama dijalankan. Basis data hanya menyimpan cache respons provider dan data personal (akun, watchlist, portofolio, alert); tidak ada satu pun angka pasar yang lahir di sana.

Empat aturan keras di [`CLAUDE.md`](../CLAUDE.md) membentuk seluruh keputusan di bawah: tidak ada data pasar sintetis, hanya sumber gratis, tidak ada kode fitur di `server/_core/`, dan tidak ada nasihat investasi. Setiap angka di antarmuka berasal dari respons provider atau hasil hitung deterministik atas respons tersebut dan membawa waktu as-of yang terlihat. Ketika sebuah provider gagal, yang dirender adalah status tidak tersedia yang eksplisit — bukan angka pengganti, dan bukan nol.

## Sumber per domain

Kolom TTL menyebut umur cache yang dideklarasikan di setiap call site `cached()`; tidak ada TTL terpusat.

| Domain | Sumber yang diizinkan | Peran dalam aplikasi | TTL cache |
|---|---|---|---|
| Harga, candle, screener | Yahoo Finance (`chart`, `spark`, `screener/predefined/saved`, `search`); Alpha Vantage sebagai cadangan berkunci | Kutipan, OHLCV, watchboard global, profil pasar, universe dan screen bawaan, autocomplete instrumen | 60 dtk kutipan tunggal · 3 mnt watchboard/profil pasar/universe · 5 mnt candle dan screen bawaan · 30 mnt pencarian |
| Fundamental emiten | SEC EDGAR → Yahoo `quoteSummary` + `fundamentals-timeseries` → Alpha Vantage | Pendapatan, laba, arus kas, neraca, EPS, rasio turunan, profil emiten, earnings | 12 jam data mentah · 6 jam skor fundamental turunan |
| Makro | FRED (bulanan, AS, perlu kunci) dan World Bank (tahunan, lintas negara, keyless) | Snapshot makro, rezim risiko, kalender rilis, perbandingan antarnegara termasuk Indonesia | 6 jam FRED · 24 jam World Bank · 12 jam kalender |
| Nilai tukar | Frankfurter (kurs referensi ECB) digabung open.er-api; ExchangeRate-API opsional | Kurs basis, konversi tampilan, cross-rate, matriks korelasi FX | 60 mnt kurs · 15 mnt korelasi |
| Berita | 84 feed RSS keyless; NewsAPI sebagai leg tambahan bila kuncinya ada | Headline, penerbit, waktu terbit, URL, tautan instrumen, sentimen leksikon | 15 mnt, dengan deduplikasi URL kanonik dan judul |
| Mikrostruktur kripto | Indodax (`depth`, `ticker`) | Order book level-2, premi harga Indonesia terhadap referensi global | 30 dtk kedalaman · 60 dtk arbitrase |
| On-chain Bitcoin | Blockchain.com (statistik jaringan, mempool) | Hash rate, kesulitan, volume 24 jam, transfer skala whale | 5 mnt |
| Sentimen | Alternative.me Fear & Greed (kripto) dan gauge ekuitas hitungan FinLens sendiri | Indeks pihak ketiga apa adanya, plus komposit keluasan pasar dan volatilitas yang dapat diperiksa | 60 mnt kripto · 15 mnt ekuitas |
| Rotasi narasi | CoinGecko (`categories`, `search/trending`, `global`, `simple/price`) | Tema kripto yang menguat dan meredup, dominasi BTC/ETH, harga spot untuk pembanding arbitrase | **tanpa cache** — router `narrative` memanggil provider langsung |

Kripto adalah satu-satunya pasar dengan taksonomi tema gratis yang terstruktur, karena itu rotasi narasi hanya ada di sana. Rotasi sektor untuk ekuitas dihitung terpisah dari kinerja ETF sektor di `server/analytics`.

## Keputusan

| Keputusan | Implementasi |
|---|---|
| Sinyal teknikal | Semua indikator dihitung dari candle terstandardisasi. Tiap indikator menyumbang satu skor; rata-ratanya dipetakan ke **Buy** (≥ 30), **Sell** (≤ −30), atau **Neutral**, disertai daftar alasan dan tingkat keyakinan yang mengikuti banyaknya pembacaan yang tersedia. Semuanya heuristik yang dapat diperiksa, bukan rekomendasi. |
| Normalisasi satuan | Persentase dinormalisasi menjadi satuan persen **di parser provider**, bukan ditebak dari besarannya di hilir. Menebak di hilir pernah mengubah return on equity Apple sebesar 165% menjadi "1,65%". |
| Nilai yang tidak dapat dihitung | Korelasi mengembalikan `null` — bukan 0 — ketika overlap kurang dari tiga sesi atau variansnya nol, karena 0,000 di matriks korelasi terbaca sebagai "benar-benar tidak berkorelasi". Rata-rata regional dan komponen sentimen mengikuti aturan yang sama: komponen tanpa data dikecualikan, bukan dianggap netral. |
| Keterhubungan konteks | Artikel menyimpan simbol/mata uang hasil ekstraksi dengan aturan eksplisit, kategori, sentimen berbasis leksikon, dan skor relevansi. Widget pasar, FX, dan berita memakai kunci instrumen kanonik yang sama (`server/instrumentIdentity.ts`). |
| Degradasi per panel | Agregasi lintas provider memakai `settledValues`, yang membuang leg yang gagal alih-alih menggagalkan batch. Satu sumber mati menurunkan panelnya sendiri, tidak pernah mengosongkan halaman. Snapshot dasbor membawa blok `unavailable` per domain (quotes, fx, news) yang ikut dilaporkan endpoint refresh. |
| Pembaruan otomatis | Endpoint callback terjadwal `POST /api/scheduled/refresh-market-cache` menghangatkan cache, mengevaluasi setiap alert aktif, lalu memangkas baris cache kedaluwarsa. Tidak ada timer proses. Endpoint dijaga `CRON_SECRET` (via `Authorization: Bearer` atau `X-Cron-Secret`, dibandingkan konstan-waktu setelah di-hash); tanpa secret, endpoint dimatikan, bukan dibiarkan terbuka. Aman dijalankan berulang — satu-satunya tulisan non-cache adalah stempel waktu alert, sehingga alert yang masih melewati ambangnya akan distempel ulang tiap jalan. |
| Batas permintaan API | Mount `/api/trpc` dibatasi 300 permintaan per IP per 60 detik (429 + `Retry-After`) dan maksimum 20 prosedur per permintaan batch (413). Batas batch ada karena klien memakai `httpBatchLink` sementara tRPC 11 tidak punya batas bawaan: satu POST ke `…/auth.login,auth.login,…?batch=1` akan menjalankan sebanyak itu derivasi scrypt bersamaan. Body dibatasi 1 MB; tidak ada unggahan berkas di FinLens. |
| Sesi | Akun bersifat lokal: kata sandi di-hash scrypt dan sesi ditandatangani JWT pada cookie `app_session_id` dengan `httpOnly`, `path=/`, `SameSite=Lax`, dan `Secure` di produksi. `Lax`, bukan `None`, karena peramban membuang cookie `SameSite=None` yang tidak `Secure` — yang membuat setiap login di dev seolah berhasil lalu langsung keluar — dan karena tidak ada token CSRF, pemeriksaan Origin, maupun allowlist CORS di server untuk mengimbangi `None`. FinLens single-origin, jadi `Lax` tidak berbiaya. |
| Pengalaman pengguna | Lima tema (tiga gelap, dua terang) yang mengikuti preferensi sistem secara default, sidebar responsif, state loading/error/empty di tiap modul, dan animasi yang seluruhnya opt-in lewat `prefers-reduced-motion`. Penjelasan metrik bersifat tanpa syarat — mode audiens Pemula/Ahli sudah dihapus, dan ada tes yang menjaga agar tidak kembali. |

## Catatan sumber data

> **Semuanya berjalan tanpa kunci.** Yahoo Finance, SEC EDGAR, World Bank, Frankfurter, open.er-api, Blockchain.com, Indodax, CoinGecko, Alternative.me, dan 84 feed berita semuanya keyless, dan SQLite tidak memerlukan server. `ALPHA_VANTAGE_API_KEY`, `FRED_API_KEY`, `EXCHANGERATE_API_KEY`, `NEWS_API_KEY`, dan `COINGECKO_API_KEY` hanya menambah kedalaman. Rinciannya di [`docs/free-data-sources.md`](free-data-sources.md).

> **Batas deployment NewsAPI:** paket Developer hanya untuk pengembangan dan pengujian — 100 permintaan per hari dengan keterlambatan artikel 24 jam — dan ketentuan penyedia melarang pemakaian staging maupun produksi. Karena itu NewsAPI kini menjadi leg opsional yang mengembalikan daftar kosong bila kuncinya tidak ada, sementara 84 feed sindikasi keyless menjadi dasar yang dapat diandalkan. [3]

> **Karakteristik cache yang perlu diketahui:** tidak ada negative caching, backoff, maupun circuit breaker. Provider yang sedang mati akan dicoba ulang pada setiap permintaan yang meleset dari cache. Untuk provider berkuota harian keras — Alpha Vantage di 25 permintaan/hari — rentetan kegagalan menghabiskan kuota tanpa rem. Cache mendeduplikasi permintaan identik yang sedang berjalan, tetapi peta itu bersifat per-proses, bukan lintas restart. [1]

> **Batas Yahoo Finance:** endpoint yang dipakai bersifat publik dan tidak resmi, sehingga cakupan maupun ketersediaannya dapat berubah tanpa pemberitahuan. Setiap permintaan wajib membawa `User-Agent` peramban; tanpa itu Yahoo menjawab `429 Edge: Too Many Requests` sejak permintaan pertama.

## References

[1]: https://www.alphavantage.co/documentation/ "Alpha Vantage API Documentation"
[2]: https://www.exchangerate-api.com/docs/overview "ExchangeRate-API Documentation"
[3]: https://newsapi.org/pricing "NewsAPI Pricing"
[4]: https://www.sec.gov/os/webmaster-faq#developers "SEC EDGAR developer guidance"
