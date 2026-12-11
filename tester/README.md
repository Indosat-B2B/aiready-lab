# Sahabat-AI Chatbot Tester

Web sederhana untuk business user menguji chatbot yang dibangun di **Sahabat-AI as a Service**.

- UI di-host gratis di **GitHub Pages**. Setiap `git push` langsung ter-deploy.
- Login pakai **email + password** (bukan SSO). Hanya akun yang Anda buat yang bisa masuk.
- **API key Sahabat-AI tidak pernah sampai ke browser.** Key disimpan di server proxy (Supabase Edge Function).
- Tercatat **siapa yang masuk**, **apa yang ditanyakan**, **jawabannya**, dan **feedback 👍/👎**.

```
 Browser business user                      Supabase (gratis)                        Sahabat-AI
┌──────────────────────┐  login   ┌──────────────────────────────┐
│ GitHub Pages         │ ───────► │ Auth (email+password)        │
│ index.html / app.js  │          │                              │  x-api-key (rahasia)
│                      │  chat    │ Edge Function "chat" ────────┼────────────────────► /chat/conversation
│                      │ ───────► │  • cek login & domain email  │ ◄──── SSE stream ────
│                      │ ◄─stream─│  • catat ke chat_log         │
└──────────────────────┘          │ Database: access_log,chat_log│
                                  └──────────────────────────────┘
```

> **Kenapa butuh Supabase, tidak cukup GitHub Pages saja?** GitHub Pages hanya menyajikan file statis.
> Semua yang ada di repo/HTML bisa dilihat siapa pun lewat *View Source*. Kalau API key ditaruh di HTML,
> siapa pun bisa memakainya dan menghabiskan token wallet Anda. Login di sisi browser juga bisa
> di-bypass. Karena itu key dan pengecekan login harus ada di server, dan Supabase menyediakan
> keduanya secara gratis.

---

## Mode demo → live

`config.js` punya pengaturan `MODE`:

- **`"demo"`** (bawaan): web bisa langsung dibuka tanpa login, dan jawabannya hanya contoh. Pakai mode ini untuk mencoba dan menyesuaikan tampilan selagi chatbot belum live.
- **`"live"`**: wajib login, dan jawaban datang dari chatbot Sahabat-AI. Ganti ke mode ini setelah Langkah 1–5 di bawah selesai.

Untuk pindah ke live, cukup ubah satu baris di `config.js` menjadi `MODE: "live",` lalu commit.

---

## Isi repo

| File | Fungsi |
|---|---|
| `index.html`, `style.css`, `app.js` | Web app chat: login, sidebar riwayat, streaming jawaban, 👍/👎, salin, jawab ulang |
| `config.js` | **Satu-satunya file yang perlu Anda isi** di sisi web |
| `supabase/functions/chat/index.ts` | Proxy aman ke API Sahabat-AI |
| `sql/01_setup.sql` | Membuat tabel log + aturan keamanan (jalankan sekali) |
| `sql/02_laporan.sql` | Query laporan: siapa masuk, pertanyaan, feedback, error |
| `.nojekyll` | Supaya GitHub Pages menyajikan file apa adanya |

---

## Langkah 1 — Siapkan API key Sahabat-AI

1. Di portal **caas.sahabat-ai.com → Create Keys**, buat key bertipe **API** (bukan SCRIPT).
2. Buka **Manage Account** dan catat email akun Anda. Email ini dipakai sebagai `customer_id` (contoh: `nur.fadiyah@ioh.co.id`).
3. Pastikan knowledge base sudah terisi. Kalau scraping website belum disetujui, unggah file di tab **Documents**.
4. **Tes key dulu dari Terminal di Mac** (ganti 2 nilai):

   ```bash
   curl -L -X POST https://api-sahabat-ai.ioh.co.id/digitalpartnership/sahabat-chat/chat/conversation \
     -H "Content-Type: application/json" -H "x-source: API" \
     -H "x-api-key: API_KEY_ANDA" --no-buffer \
     -d '{"customer_id":"EMAIL_AKUN_PORTAL","conversation_id":"tes-1","message_id":"msg-1","query":"Halo","files":[]}'
   ```

   Kalau muncul baris-baris `event: content_block_delta`, key Anda berfungsi.

## Langkah 2 — Buat project Supabase

1. Daftar/masuk di **supabase.com**, lalu buat **New project**. Pilih region **Southeast Asia (Singapore)** dan simpan database password-nya.
2. Setelah project jadi, buka **Project Settings → API Keys** (atau tombol **Connect**) dan catat:
   - **Project URL**, contoh `https://abcdxyz.supabase.co`
   - **Publishable key**, contoh `sb_publishable_...`. Key ini memang boleh publik.
   - ⚠️ **Secret key** (`sb_secret_...`) **jangan** dipakai di web ini.

## Langkah 3 — Buat tabel log

**SQL Editor → New query**, paste seluruh isi `sql/01_setup.sql`, lalu klik **Run**. Harus muncul *Success*.

## Langkah 4 — Kunci login supaya hanya akun buatan Anda yang bisa masuk

1. **Authentication → Sign In / Providers**:
   - Matikan **Allow new users to sign up**. Dengan begitu, orang lain tidak bisa mendaftar sendiri.
   - Pastikan provider **Email** aktif.
2. **Authentication → Users → Add user → Create new user**, lalu untuk setiap business user:
   - Isi email `xxx@ioh.co.id` dan password awal.
   - Centang **Auto Confirm User**.
3. Kirim email + password ke masing-masing user lewat jalur pribadi (jangan di grup).

> Untuk reset password atau mencabut akses: buka **Authentication → Users**, klik user, lalu pilih *Reset password* atau *Delete user*.

## Langkah 5 — Deploy proxy (Edge Function) lewat Dashboard

Tidak perlu install apa pun.

1. Buka **Edge Functions → Deploy a new function → Via Editor**.
2. Beri nama function **`chat`** (harus persis begini).
3. Hapus contoh kode, paste seluruh isi `supabase/functions/chat/index.ts`, lalu klik **Deploy**.
4. Buka pengaturan function `chat` (tab *Details*/*Settings*) dan **matikan "Verify JWT" / "Enforce JWT verification"**, lalu simpan.
   Login tetap dicek di dalam kode. Toggle ini perlu dimatikan supaya browser bisa melakukan preflight CORS.
5. Buka **Edge Functions → Secrets** dan tambahkan:

   | Name | Value |
   |---|---|
   | `SAHABAT_API_KEY` | API key tipe API dari Langkah 1 |
   | `SAHABAT_CUSTOMER_ID` | Email akun portal Sahabat-AI |
   | `ALLOWED_ORIGINS` | `https://USERNAME-GITHUB.github.io` (diisi lagi di Langkah 6) |
   | `ALLOWED_EMAIL_DOMAIN` | `ioh.co.id` *(opsional, default sudah ini)* |
   | `DAILY_LIMIT` | `200` *(opsional, batas pertanyaan per user per hari)* |

<details>
<summary>Alternatif: deploy lewat Supabase CLI</summary>

```bash
brew install supabase/tap/supabase
supabase login
supabase link --project-ref PROJECT_REF_ANDA
supabase secrets set SAHABAT_API_KEY=... SAHABAT_CUSTOMER_ID=... ALLOWED_ORIGINS=https://USERNAME.github.io
supabase functions deploy chat --no-verify-jwt
```
</details>

## Langkah 6 — Publikasikan web di GitHub Pages

> Kalau Anda sudah membuat repo `USERNAME.github.io` untuk mendaftarkan website di portal, **pakai repo yang sama**: upload folder `tester/` ini ke dalamnya, lalu lewati poin 1 dan 4 di bawah.

1. Di GitHub, buka **New repository**, misalnya `sahabat-chat-tester`.
   - **Public** kalau memakai akun GitHub gratis. Tidak masalah karena repo ini tidak berisi rahasia.
   - **Private** bisa dipakai kalau Anda punya GitHub Pro/Team/Enterprise.
2. Upload semua file repo ini, termasuk `.nojekyll`. Bisa lewat *Add file → Upload files*, atau:
   ```bash
   git init && git add . && git commit -m "Initial tester"
   git branch -M main
   git remote add origin https://github.com/USERNAME/sahabat-chat-tester.git
   git push -u origin main
   ```
3. Edit **`config.js`**: isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` dari Langkah 2, ubah `MODE` menjadi `"live"`, lalu commit.
4. Buka **Settings → Pages**, pilih *Source*: **Deploy from a branch**, lalu branch **main** dan folder **/ (root)**, kemudian **Save**.
5. Tunggu ±1 menit. Web tersedia di `https://USERNAME.github.io/tester/` (kalau pakai repo `USERNAME.github.io`) atau `https://USERNAME.github.io/NAMA-REPO/tester/`.
6. Kembali ke Supabase Secrets dan pastikan `ALLOWED_ORIGINS` = `https://USERNAME.github.io`, **tanpa** `/tester` dan tanpa `/` di akhir.
7. *(Opsional)* Buka **Supabase → Authentication → URL Configuration** dan isi **Site URL** dengan alamat GitHub Pages Anda.

## Langkah 7 — Tes, lalu bagikan

1. Buka URL GitHub Pages dan login dengan salah satu akun.
2. Kirim pertanyaan. Jawaban akan muncul mengalir (streaming), lalu ada tombol 👍 👎 ↻.
3. Cek **Table Editor → `chat_log`**. Pertanyaan Anda harus tercatat.
4. Bagikan URL + kredensial ke business users.

---

## Melihat siapa yang masuk & hasil pengujian

- **Authentication → Users** menampilkan daftar akun dan kolom *Last sign in*.
- **Table Editor → `access_log`** mencatat setiap login, buka halaman, dan logout (email, waktu, browser).
- **Table Editor → `chat_log`** mencatat setiap pertanyaan, jawaban, latensi, status error, dan feedback.
- **SQL Editor** dengan query di `sql/02_laporan.sql` menyediakan ringkasan per user, daftar jawaban 👎, dan daftar error. Semua waktu dalam WIB. Hasilnya bisa di-*Export → CSV*.
- Di portal Sahabat-AI, tab **Conversation History** juga menampilkan percakapannya. `conversation_id` diberi awalan nama user (contoh `budi.santoso--3f2a...`), jadi mudah dicocokkan.

Admin melihat **semua** data. Setiap business user hanya bisa menulis datanya sendiri, dan tidak bisa membaca data user lain.

## Mengubah tampilan (custom UI)

- **Warna, font, radius**: ubah variabel di bagian atas `style.css` (`--accent`, `--bg`, dll).
- **Nama chatbot, sapaan, placeholder, tombol saran pertanyaan, catatan kaki**: ubah di `config.js` (`CHATBOT_NAME`, `GREETING`, `PLACEHOLDER`, `SUGGESTIONS`, `FOOTER`).
- **Logo**: ikon gradasi di `index.html` (`<symbol id="i-logo">`). Bisa diganti SVG lain.
- **Layout**: ubah `index.html`. Logika chat ada di `app.js`.
- Commit dan push, lalu GitHub Pages otomatis ter-update dalam ±1 menit. Lakukan *hard refresh* (Cmd+Shift+R) kalau perubahan belum terlihat.

**Tes lokal sebelum push:**
```bash
cd tester && python3 -m http.server 8000
# buka http://localhost:8000
# lalu tambahkan origin lokal ke secret: ALLOWED_ORIGINS=https://USERNAME.github.io,http://localhost:8000
```

## Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| Halaman login menampilkan "config.js belum diisi" | Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di `config.js` |
| "Email atau password salah" | Cek user di Authentication → Users. Pastikan sudah *Auto Confirm* |
| Di console browser muncul error **CORS** / *Failed to fetch* | `ALLOWED_ORIGINS` belum cocok (harus `https://USERNAME.github.io` persis), **atau** Verify JWT belum dimatikan |
| "Origin tidak diizinkan." | Sama seperti di atas: cek `ALLOWED_ORIGINS` |
| "API key Sahabat-AI tidak valid." | Key salah atau bukan tipe **API**. Cek `SAHABAT_API_KEY` |
| "...tidak aktif / akun dinonaktifkan" | Key kedaluwarsa atau dinonaktifkan. Buat key baru di Create Keys |
| "Kuota token Sahabat-AI habis." | Top up di **Buy Packages** |
| "Tidak bisa menghubungi API Sahabat-AI" | Server API mungkin membatasi akses dari luar jaringan tertentu. Kalau `curl` dari laptop berhasil tapi dari Supabase gagal, tanyakan ke tim Sahabat-AI apakah ada whitelist IP |
| Detail error lain | **Edge Functions → chat → Logs**, dan kolom `error_detail` di `chat_log` |

## Catatan

- **Project Supabase gratis bisa otomatis di-pause** kalau tidak ada aktivitas sekitar seminggu. Klik *Restore* di dashboard untuk mengaktifkannya lagi.
- Setiap pertanyaan memakai token dari wallet Sahabat-AI Anda. Atur `DAILY_LIMIT` sesuai kebutuhan.
- Beri tahu tester bahwa pertanyaan dan jawaban mereka dicatat untuk evaluasi (sudah tertulis di footer UI).
- `<meta name="robots" content="noindex">` sudah dipasang supaya web tidak muncul di Google.
