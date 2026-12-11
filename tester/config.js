// =====================================================================
// Konfigurasi web tester — SATU-SATUNYA file yang perlu Anda isi.
// Nilai di sini AMAN untuk publik (publishable key memang didesain
// untuk dipakai di browser). JANGAN taruh API key Sahabat-AI di sini.
// =====================================================================
window.APP_CONFIG = {
  // Supabase → Project Settings → API Keys / Data API
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xxxxxxxxxxxxxxxxxxxxxxxx",

  // Tampilan
  APP_TITLE: "Sahabat-AI Chatbot Tester",
  APP_SUBTITLE: "Uji coba chatbot untuk business user",
  WELCOME_MESSAGE: "Halo! Silakan ajukan pertanyaan untuk menguji chatbot. Beri 👍 atau 👎 di setiap jawaban supaya tim bisa memperbaiki knowledge base.",

  // Hanya untuk validasi di form login (pengamanan sesungguhnya ada di server)
  ALLOWED_EMAIL_DOMAIN: "ioh.co.id",
};
