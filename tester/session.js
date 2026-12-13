// =====================================================================
// Sesi login bersama untuk halaman login (../index.html) dan tester.
// Token ditandatangani server; browser hanya menyimpannya.
// =====================================================================
(function () {
  const KEY = "airm-session";
  const CFG = window.APP_CONFIG || {};
  const live = String(CFG.MODE || "demo").toLowerCase() === "live";

  const Session = {
    live,
    apiUrl: CFG.API_URL || "",
    apiReady: live && !!CFG.API_URL && !CFG.API_URL.includes("YOUR-PROJECT-REF"),

    get() {
      try {
        const s = JSON.parse(localStorage.getItem(KEY) || "null");
        if (!s || !s.email || !s.exp || s.exp * 1000 < Date.now()) return null;
        if (s.mode !== (live ? "live" : "demo")) return null; // mode berubah → login ulang
        if (live && !s.token) return null;
        return s;
      } catch {
        return null;
      }
    },
    set(s) {
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage terblokir */ }
    },
    clear() {
      try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    },

    /** Panggil backend "tester-api". Mengembalikan Response apa adanya. */
    async api(action, payload = {}, token) {
      const res = await fetch(Session.apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action, ...payload }),
      });
      return res;
    },
  };
  window.AirmSession = Session;
})();
