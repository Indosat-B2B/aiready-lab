// =====================================================================
// Konfigurasi web chat — file yang perlu Anda sesuaikan.
// Nilai di sini AMAN untuk publik. JANGAN taruh API key Sahabat-AI di sini.
// =====================================================================
window.APP_CONFIG = {
  // "demo" : jawaban contoh, tanpa login — untuk melihat & menyesuaikan tampilan.
  // "live" : login Supabase + jawaban dari chatbot Sahabat-AI (lewat Edge Function "chat").
  MODE: "demo",

  // Wajib diisi untuk MODE "live" (Supabase → Project Settings → API Keys)
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xxxxxxxxxxxxxxxxxxxxxxxx",

  // Tampilan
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

  // Validasi di form login (pengamanan sesungguhnya ada di server)
  ALLOWED_EMAIL_DOMAIN: "ioh.co.id",
};
