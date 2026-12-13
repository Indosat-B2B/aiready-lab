// =====================================================================
// Konfigurasi AI Ready in Minutes · Testing
// Dipakai oleh halaman login (../index.html) dan halaman tester.
// Nilai di sini PUBLIK. JANGAN taruh API key, secret, atau daftar email di sini.
// Daftar email yang diizinkan ada di Supabase (tabel allowed_emails).
// =====================================================================
window.APP_CONFIG = {
  // "demo" : tanpa backend — email @ioh.co.id apa pun bisa masuk, jawaban hanya contoh.
  // "live" : email dicek ke allowlist di server, jawaban dari chatbot Sahabat-AI.
  MODE: "demo",

  // Wajib untuk MODE "live": URL Edge Function "tester-api"
  // (Supabase → Edge Functions → tester-api → salin URL-nya)
  API_URL: "https://YOUR-PROJECT-REF.supabase.co/functions/v1/tester-api",

  // Tampilan
  APP_NAME: "AI Ready in Minutes",
  CHATBOT_NAME: "B2B ICT Chatbot",
  GREETING: "Ada yang bisa dibantu hari ini?",
  PLACEHOLDER: "Tanya apa saja tentang layanan B2B ICT…",
  SUGGESTIONS: [
    { icon: "💼", text: "Apa saja layanan B2B ICT yang tersedia?" },
    { icon: "☁️", text: "Jelaskan solusi cloud untuk perusahaan" },
    { icon: "🔒", text: "Bagaimana solusi keamanan siber untuk bisnis?" },
    { icon: "📞", text: "Bagaimana cara menghubungi tim sales?" },
  ],
  FOOTER: "Versi pengujian internal · Pertanyaan & jawaban dicatat untuk evaluasi chatbot.",

  // Hanya untuk validasi cepat di form login (pengecekan sebenarnya di server)
  ALLOWED_EMAIL_DOMAIN: "ioh.co.id",
};
