-- =====================================================================
-- Query laporan untuk admin — jalankan di Supabase SQL Editor
-- (jalankan satu per satu: blok/select query-nya lalu Run)
-- Semua waktu ditampilkan dalam WIB.
-- =====================================================================

-- A) Siapa saja yang masuk, terakhir kapan, dan seberapa aktif
select
  u.email,
  u.last_sign_in_at at time zone 'Asia/Jakarta'                     as terakhir_login_wib,
  (select count(*) from public.access_log a where a.user_id = u.id)  as jumlah_kunjungan,
  (select count(*) from public.chat_log  c where c.user_id = u.id)   as jumlah_pertanyaan,
  (select count(*) from public.chat_log  c where c.user_id = u.id and c.feedback =  1) as jempol_atas,
  (select count(*) from public.chat_log  c where c.user_id = u.id and c.feedback = -1) as jempol_bawah
from auth.users u
order by u.last_sign_in_at desc nulls last;

-- B) Riwayat akses terbaru (login / buka halaman / logout)
select created_at at time zone 'Asia/Jakarta' as waktu_wib, email, event, user_agent
from public.access_log
order by created_at desc
limit 200;

-- C) Pertanyaan & jawaban terbaru
select created_at at time zone 'Asia/Jakarta' as waktu_wib,
       email, conversation_id, query, left(answer, 300) as jawaban_awal,
       status, latency_ms, feedback, feedback_note
from public.chat_log
order by created_at desc
limit 200;

-- D) Jawaban yang diberi 👎 (bahan perbaikan knowledge base)
select created_at at time zone 'Asia/Jakarta' as waktu_wib, email, query, answer, feedback_note
from public.chat_log
where feedback = -1
order by created_at desc;

-- E) Error dari API Sahabat-AI
select created_at at time zone 'Asia/Jakarta' as waktu_wib, email, query, status, error_detail
from public.chat_log
where status <> 'ok'
order by created_at desc;
