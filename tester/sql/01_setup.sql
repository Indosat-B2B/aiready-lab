-- =====================================================================
-- Sahabat-AI Chatbot Tester — setup database
-- Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run
-- =====================================================================

-- 1) Log siapa yang masuk / membuka web
create table if not exists public.access_log (
  id          bigint generated always as identity primary key,
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  email       text        not null default (auth.jwt() ->> 'email'),
  event       text        not null check (event in ('login', 'open', 'logout')),
  user_agent  text,
  created_at  timestamptz not null default now()
);

-- 2) Log setiap pertanyaan + jawaban chatbot (ditulis oleh Edge Function)
create table if not exists public.chat_log (
  id               bigint generated always as identity primary key,
  user_id          uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  email            text        not null default (auth.jwt() ->> 'email'),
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

create index if not exists chat_log_user_created_idx on public.chat_log (user_id, created_at desc);
create index if not exists access_log_created_idx   on public.access_log (created_at desc);

-- 3) Row Level Security: user hanya bisa menulis/membaca baris miliknya sendiri.
--    Anda (admin) tetap bisa melihat SEMUA data lewat Table Editor / SQL Editor.
alter table public.access_log enable row level security;
alter table public.chat_log   enable row level security;

drop policy if exists "insert own access" on public.access_log;
create policy "insert own access" on public.access_log
  for insert to authenticated
  with check (user_id = auth.uid() and email = (auth.jwt() ->> 'email'));

drop policy if exists "insert own chat" on public.chat_log;
create policy "insert own chat" on public.chat_log
  for insert to authenticated
  with check (user_id = auth.uid() and email = (auth.jwt() ->> 'email'));

drop policy if exists "read own chat" on public.chat_log;
create policy "read own chat" on public.chat_log
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "feedback own chat" on public.chat_log;
create policy "feedback own chat" on public.chat_log
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- User hanya boleh mengubah kolom feedback, bukan isi chat.
revoke update on public.chat_log from authenticated;
grant  update (feedback, feedback_note) on public.chat_log to authenticated;

-- Pengunjung yang belum login tidak boleh menyentuh tabel ini sama sekali.
revoke all on public.access_log from anon;
revoke all on public.chat_log   from anon;
