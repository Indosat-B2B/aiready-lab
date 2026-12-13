# AI Ready in Minutes · Testing — panduan setup

Web untuk business user menguji chatbot Sahabat-AI as a Service.

- **Halaman login** (`../index.html`): user cukup memasukkan email kantor, tanpa password.
- **Halaman tester** (`tester/`): chat dengan chatbot, beri 👍/👎, dan lihat riwayat chat **miliknya sendiri**.
- **Allowlist email** disimpan di database Supabase (tabel `allowed_emails`). Tidak ada di GitHub, tidak terkirim ke browser.
- **Admin** (Anda) melihat siapa yang login, apa yang ditanyakan, jawaban, dan feedback di Supabase.

```
Browser tester                     Supabase (gratis)                              Sahabat-AI
┌───────────────────┐  email   ┌────────────────────────────────────────┐
│ index.html (login)│ ───────► │ Edge Function "tester-api"             │
│                   │ ◄─token─ │  • cek email ke tabel allowed_emails   │
│ tester/ (chat)    │  chat    │  • simpan API key Sahabat-AI           │  x-api-key
│                   │ ───────► │  • teruskan pertanyaan ────────────────┼──────────► /chat/conversation
│                   │ ◄─stream─│  • catat ke access_log & chat_log      │ ◄── SSE ──
└───────────────────┘          └────────────────────────────────────────┘
```

> **Tentang keamanan login tanpa password:** siapa pun yang tahu email yang terdaftar bisa masuk atas nama email itu.
> Ini cukup untuk uji coba internal yang singkat, tapi jangan dipakai untuk data rahasia atau periode panjang.
> Untuk memperkecil risiko: aktifkan email hanya selama periode uji, dan nonaktifkan setelah selesai (lihat bagian Allowlist).

---

## Mode demo → live

Pengaturan `MODE` ada di `tester/config.js`:

| Mode | Login | Jawaban |
|---|---|---|
| `"demo"` (bawaan) | email `@ioh.co.id` apa pun diterima, tanpa cek server | contoh, dibuat di browser |
| `"live"` | email dicek ke allowlist di server | dari chatbot Sahabat-AI |

---

## Langkah 1 — API key Sahabat-AI

1. Di portal Sahabat-AI, buka **Create Keys** dan buat key bertipe **API** (bukan SCRIPT).
2. Di **Manage Account**, catat email akun portal. Email ini menjadi `SAHABAT_CUSTOMER_ID`.
3. Tes key dari Terminal:
   ```bash
   curl -L -X POST https://api-sahabat-ai.ioh.co.id/digitalpartnership/sahabat-chat/chat/conversation \
     -H "Content-Type: application/json" -H "x-source: API" -H "x-api-key: API_KEY_ANDA" --no-buffer \
     -d '{"customer_id":"EMAIL_AKUN_PORTAL","conversation_id":"tes-1","message_id":"msg-1","query":"Halo","files":[]}'
   ```
   Kalau muncul baris `event: content_block_delta`, key Anda berfungsi.

## Langkah 2 — Project Supabase

1. Di **supabase.com**, buat **New project** dengan region **Southeast Asia (Singapore)**.
2. Buka **Project Settings → API Keys** dan salin **Secret key** (`sb_secret_...`). Key ini **rahasia**, hanya untuk Secrets di Langkah 5, jangan ditaruh di GitHub.

## Langkah 3 — Tabel database

Buka **SQL Editor → New query**, paste isi `tester/sql/01_setup.sql`, lalu **Run**. Perintah ini membuat 3 tabel: `allowed_emails`, `access_log`, dan `chat_log`. Ketiganya terkunci dari akses publik.

## Langkah 4 — Isi allowlist email

Ada dua cara, pilih salah satu:
- **SQL Editor**: jalankan perintah `insert` berisi daftar email Anda. Contohnya ada di bagian bawah `01_setup.sql`.
- **Table Editor → `allowed_emails` → Insert row**: isi `email` (huruf kecil semua) dan `full_name`.

⚠️ **Jangan simpan daftar email di file repo ini.** Repo-nya publik.

## Langkah 5 — Deploy Edge Function `tester-api`

1. Buka **Edge Functions → Deploy a new function → Via Editor**.
2. Beri nama **`tester-api`** (harus persis).
3. Paste seluruh isi `tester/supabase/functions/tester-api/index.ts`, lalu klik **Deploy**.
4. Di pengaturan function, **matikan "Verify JWT"**. Function ini memakai token login sendiri.
5. Buka **Edge Functions → Secrets** dan tambahkan:

   | Name | Value |
   |---|---|
   | `SAHABAT_API_KEY` | API key dari Langkah 1 |
   | `SAHABAT_CUSTOMER_ID` | email akun portal dari Langkah 1 |
   | `SB_ADMIN_KEY` | Secret key `sb_secret_...` dari Langkah 2 |
   | `SESSION_SECRET` | teks acak minimal 32 karakter. Buat di Terminal: `openssl rand -hex 32` |
   | `ALLOWED_ORIGINS` | `https://indosat-b2b.github.io` |
   | `DAILY_LIMIT` | `30` *(opsional: batas pertanyaan per user per hari)* |
   | `SESSION_HOURS` | `12` *(opsional: berapa jam login berlaku)* |

6. Salin **URL function**-nya, contoh `https://abcdxyz.supabase.co/functions/v1/tester-api`.

<details>
<summary>Alternatif: deploy lewat Supabase CLI</summary>

```bash
supabase link --project-ref PROJECT_REF_ANDA
supabase secrets set SAHABAT_API_KEY=... SAHABAT_CUSTOMER_ID=... SB_ADMIN_KEY=... SESSION_SECRET=$(openssl rand -hex 32) ALLOWED_ORIGINS=https://indosat-b2b.github.io
supabase functions deploy tester-api --no-verify-jwt
```
</details>

## Langkah 6 — Nyalakan mode live

Di GitHub, edit **`tester/config.js`**:
```js
MODE: "live",
API_URL: "https://abcdxyz.supabase.co/functions/v1/tester-api",
```
Commit, tunggu tab **Actions** menunjukkan ✅, lalu buka `https://indosat-b2b.github.io/aiready-lab/` dan masuk dengan email Anda.
Cek **Table Editor → `access_log`**: login Anda harus tercatat.

---

## Allowlist: menambah, menonaktifkan, menghapus

Kelola lewat **Table Editor → `allowed_emails`**:

| Mau apa | Caranya | Berlaku |
|---|---|---|
| Tambah tester | Insert row: `email` (huruf kecil), `full_name` | langsung |
| Cabut akses | Ubah `active` jadi `false` | langsung, sesi yang sedang berjalan ikut ditolak |
| Aktifkan lagi | Ubah `active` jadi `true` | langsung |

Email yang ditolak saat mencoba login tercatat di `access_log` dengan event `denied`.

## Melihat siapa yang menguji

- **`access_log`** mencatat `login`, `open` (membuka tester), `logout`, dan `denied` beserta waktu, IP, dan browser.
- **`chat_log`** mencatat pertanyaan, jawaban, latensi, error, dan 👍/👎 beserta catatannya, per email.
- **`tester/sql/02_laporan.sql`** berisi ringkasan per user, jawaban 👎, error, dan pemakaian per hari untuk memantau kuota. Semua waktu dalam WIB.

**Privasi antar tester:** server tidak pernah mengirim chat orang lain ke browser. Riwayat chat di sidebar disimpan di browser masing-masing tester dan terpisah per email.

## Mengubah tampilan

- Nama aplikasi, nama chatbot, sapaan, contoh pertanyaan: `tester/config.js`.
- Warna tester: variabel di bagian atas `tester/style.css`.
- Halaman login: `index.html` di root. Gaya halamannya ada di dalam file itu sendiri.
- **Jangan hapus** baris `<script ... data-airim-code="...">` di `<head>` `index.html`. Portal Sahabat-AI memakainya untuk verifikasi website.

## Troubleshooting

| Gejala | Solusi |
|---|---|
| "Email ini belum terdaftar…" | Email belum ada di `allowed_emails`, salah ketik, ada huruf besar, atau `active = false`. |
| "Server sedang bermasalah" saat login | `SB_ADMIN_KEY` salah, atau tabel belum dibuat (Langkah 3). Cek **Edge Functions → tester-api → Logs**. |
| "Server belum dikonfigurasi…" | Ada secret yang belum diisi, atau `SESSION_SECRET` kurang dari 32 karakter. |
| Error **CORS** / *Failed to fetch* | `ALLOWED_ORIGINS` harus persis `https://indosat-b2b.github.io` (tanpa path), dan **Verify JWT** harus mati. |
| "API key Sahabat-AI tidak valid." | Key salah, atau memakai key SCRIPT, bukan API. |
| "Kuota token Sahabat-AI habis." | Ajukan top up kuota. |
| "Tidak bisa menghubungi API Sahabat-AI" | API mungkin membatasi jaringan tertentu. Tanyakan whitelist IP ke tim Sahabat-AI. |
| Setelah ganti `MODE`, tester terus kembali ke halaman login | Itu normal: sesi lama tidak berlaku setelah mode berubah. Masuk lagi saja. |

## Catatan

- Project Supabase gratis bisa otomatis di-pause kalau tidak aktif sekitar seminggu. Klik **Restore** di dashboard.
- Setiap pertanyaan memakai token dari wallet Sahabat-AI. Atur `DAILY_LIMIT` sesuai kuota.
- Tester sudah diberi tahu di UI bahwa pertanyaan dan jawaban dicatat untuk evaluasi.
