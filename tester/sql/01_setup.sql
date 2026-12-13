-- =====================================================================
-- AI Ready in Minutes · Testing — setup database
-- Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run
--
-- Ketiga tabel di bawah TIDAK bisa dibaca dari browser/publik.
-- Hanya Edge Function "tester-api" (pakai secret key) dan Anda di
-- Supabase Dashboard yang bisa mengakses isinya.
-- =====================================================================

-- 1) Allowlist: email yang boleh login. Kelola lewat Table Editor.
--    JANGAN tulis daftar email di file repo (repo-nya publik).
create table if not exists public.allowed_emails (
  email       text primary key check (email = lower(email)),
  full_name   text,
  active      boolean     not null default true,
  note        text,
  created_at  timestamptz not null default now()
);

-- 2) Log akses: login, buka halaman, logout, dan percobaan login yang ditolak
create table if not exists public.access_log (
  id          bigint generated always as identity primary key,
  email       text        not null,
  event       text        not null check (event in ('login', 'open', 'logout', 'denied')),
  user_agent  text,
  ip          text,
  created_at  timestamptz not null default now()
);

-- 3) Log setiap pertanyaan + jawaban chatbot
create table if not exists public.chat_log (
  id               bigint generated always as identity primary key,
  email            text        not null,
  conversation_id  text        not null,
  message_id       text        not null unique,
  action           text        not null default 'conversation',
  query            text        not null,
  answer           text,
  status           text        not null default 'ok',   -- ok | upstream_error | stream_error
  error_detail     text,
  latency_ms       integer,
  feedback         smallint    check (feedback in (-1, 1)),  -- 👍 = 1, 👎 = -1
  feedback_note    text,
  created_at       timestamptz not null default now()
);

create index if not exists chat_log_email_created_idx on public.chat_log (email, created_at desc);
create index if not exists access_log_created_idx     on public.access_log (created_at desc);

-- 4) Kunci rapat: RLS aktif TANPA policy = tidak ada akses lewat API publik.
alter table public.allowed_emails enable row level security;
alter table public.access_log     enable row level security;
alter table public.chat_log       enable row level security;

revoke all on public.allowed_emails from anon, authenticated;
revoke all on public.access_log     from anon, authenticated;
revoke all on public.chat_log       from anon, authenticated;

-- 5) Contoh menambah email (ganti dengan email asli, jalankan di SQL Editor):
-- insert into public.allowed_emails (email, full_name) values
--   ('nama.satu@ioh.co.id', 'Nama Satu'),
--   ('nama.dua@ioh.co.id',  'Nama Dua')
-- on conflict (email) do update set active = true;
--
-- Menonaktifkan akses seseorang (langsung berlaku, sesi aktifnya ikut ditolak):
-- update public.allowed_emails set active = false where email = 'nama.satu@ioh.co.id';
