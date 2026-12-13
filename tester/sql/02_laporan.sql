-- =====================================================================
-- Query laporan untuk admin — jalankan di Supabase SQL Editor
-- (blok satu query lalu Run). Semua waktu ditampilkan dalam WIB.
-- =====================================================================

-- A) Siapa saja yang sudah mencoba, terakhir kapan, dan seberapa aktif
select
  a.email,
  a.full_name,
  a.active,
  (select max(l.created_at) from public.access_log l where l.email = a.email and l.event = 'login') at time zone 'Asia/Jakarta' as terakhir_login_wib,
  (select count(*) from public.chat_log c where c.email = a.email)                     as jumlah_pertanyaan,
  (select count(*) from public.chat_log c where c.email = a.email and c.feedback =  1) as jempol_atas,
  (select count(*) from public.chat_log c where c.email = a.email and c.feedback = -1) as jempol_bawah
from public.allowed_emails a
order by terakhir_login_wib desc nulls last;

-- B) Riwayat akses terbaru (termasuk percobaan login yang ditolak)
select created_at at time zone 'Asia/Jakarta' as waktu_wib, email, event, ip, user_agent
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

-- F) Pemakaian per hari (untuk memantau kuota token)
select (created_at at time zone 'Asia/Jakarta')::date as tanggal, count(*) as pertanyaan, count(distinct email) as user_aktif
from public.chat_log
group by 1
order by 1 desc;
