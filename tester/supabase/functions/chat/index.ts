// =====================================================================
// Supabase Edge Function: "chat"
// Proxy aman antara web tester (GitHub Pages) dan API Sahabat-AI.
//
// - API key Sahabat-AI hanya disimpan di sini (Supabase Secrets), tidak di browser.
// - Hanya user yang login (akun dibuat admin, domain email diizinkan) yang bisa chat.
// - Setiap pertanyaan + jawaban dicatat ke tabel public.chat_log.
//
// Secrets yang wajib di-set (Edge Functions → Secrets):
//   SAHABAT_API_KEY      : API key tipe "API" dari tab Create Keys
//   SAHABAT_CUSTOMER_ID  : email akun portal Sahabat-AI (yang ada di Manage Account)
//   ALLOWED_ORIGINS      : mis. https://username.github.io,http://localhost:8000
// Opsional:
//   ALLOWED_EMAIL_DOMAIN : default "ioh.co.id"
//   DAILY_LIMIT          : maks pertanyaan per user per hari (WIB), default 200
//   SAHABAT_BASE_URL     : default URL produksi dari API Docs
//
// PENTING: matikan "Verify JWT" untuk function ini. Verifikasi login dilakukan
// manual di bawah supaya preflight CORS (OPTIONS) bisa lewat.
// Tanpa dependency: cukup copy-paste file ini ke editor Supabase Dashboard.
// =====================================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SAHABAT_BASE_URL = (Deno.env.get("SAHABAT_BASE_URL") ??
  "https://api-sahabat-ai.ioh.co.id/digitalpartnership/sahabat-chat").replace(/\/+$/, "");
const SAHABAT_API_KEY = Deno.env.get("SAHABAT_API_KEY") ?? "";
const SAHABAT_CUSTOMER_ID = Deno.env.get("SAHABAT_CUSTOMER_ID") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
const ALLOWED_EMAIL_DOMAIN = (Deno.env.get("ALLOWED_EMAIL_DOMAIN") ?? "ioh.co.id").trim().toLowerCase();
const DAILY_LIMIT = Number(Deno.env.get("DAILY_LIMIT") ?? "200");
const MAX_QUERY_CHARS = 4000;

// deno-lint-ignore no-explicit-any
const waitUntil = (p: Promise<unknown>) => (globalThis as any).EdgeRuntime?.waitUntil?.(p) ?? p;

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : (ALLOWED_ORIGINS[0] ?? "");
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers": "x-conversation-id, x-message-id",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** Awal hari ini dalam WIB (UTC+7), dalam format ISO UTC. */
function startOfTodayWIB(): string {
  const nowWib = new Date(Date.now() + 7 * 3600_000);
  const midnightWibAsUtc = Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), nowWib.getUTCDate()) - 7 * 3600_000;
  return new Date(midnightWibAsUtc).toISOString();
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, cors);
  if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "Origin tidak diizinkan." }, 403, cors);
  }
  if (!SAHABAT_API_KEY || !SAHABAT_CUSTOMER_ID) {
    return json({ error: "Server belum dikonfigurasi (SAHABAT_API_KEY / SAHABAT_CUSTOMER_ID kosong)." }, 500, cors);
  }

  // ---- 1. Verifikasi user login ------------------------------------------------
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const apikey = req.headers.get("apikey") ?? ""; // publishable key Supabase (memang publik)
  if (!jwt || !apikey) return json({ error: "Silakan login dulu." }, 401, cors);

  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${jwt}`, apikey },
  });
  if (!userRes.ok) return json({ error: "Sesi tidak valid atau sudah habis. Silakan login ulang." }, 401, cors);
  const user = await userRes.json();
  const email = String(user?.email ?? "").toLowerCase();
  if (!email.endsWith("@" + ALLOWED_EMAIL_DOMAIN)) {
    return json({ error: `Hanya email @${ALLOWED_EMAIL_DOMAIN} yang diizinkan.` }, 403, cors);
  }

  const dbHeaders = {
    apikey,
    Authorization: `Bearer ${jwt}`,
    "Content-Type": "application/json",
  };

  // ---- 2. Validasi input ---------------------------------------------------------
  let body: { query?: string; conversation_key?: string; action?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body harus JSON." }, 400, cors);
  }
  const action = body.action === "retry" ? "retry" : "conversation";
  const query = String(body.query ?? "").trim();
  const convKey = String(body.conversation_key ?? "");
  if (!query) return json({ error: "Pertanyaan kosong." }, 400, cors);
  if (query.length > MAX_QUERY_CHARS) return json({ error: `Pertanyaan maksimal ${MAX_QUERY_CHARS} karakter.` }, 400, cors);
  if (!/^[a-f0-9-]{36}$/i.test(convKey)) return json({ error: "conversation_key tidak valid." }, 400, cors);

  // conversation_id diberi prefix nama user, supaya mudah dilacak juga di
  // tab "Conversation History" portal Sahabat-AI.
  const userTag = email.split("@")[0].replace(/[^a-z0-9._-]/g, "").slice(0, 30) || "user";
  const conversationId = `${userTag}--${convKey}`;
  const messageId = `msg-${crypto.randomUUID()}`;

  // ---- 3. Batas harian per user ----------------------------------------------------
  if (DAILY_LIMIT > 0) {
    const countRes = await fetch(
      `${SUPABASE_URL}/rest/v1/chat_log?select=id&user_id=eq.${user.id}&created_at=gte.${encodeURIComponent(startOfTodayWIB())}`,
      { method: "HEAD", headers: { ...dbHeaders, Prefer: "count=exact" } },
    );
    const used = Number((countRes.headers.get("content-range") ?? "*/0").split("/")[1] ?? 0);
    if (used >= DAILY_LIMIT) {
      return json({ error: `Batas ${DAILY_LIMIT} pertanyaan per hari sudah tercapai. Coba lagi besok.` }, 429, cors);
    }
  }

  // ---- 4. Panggil API Sahabat-AI ---------------------------------------------------
  const started = Date.now();
  const logRow = (fields: Record<string, unknown>) =>
    fetch(`${SUPABASE_URL}/rest/v1/chat_log`, {
      method: "POST",
      headers: { ...dbHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        conversation_id: conversationId,
        message_id: messageId,
        action,
        query,
        latency_ms: Date.now() - started,
        ...fields,
      }),
    }).then(async (r) => {
      if (!r.ok) console.error("Gagal menulis chat_log:", r.status, await r.text());
    }).catch((e) => console.error("Gagal menulis chat_log:", e));

  let upstream: Response;
  try {
    upstream = await fetch(`${SAHABAT_BASE_URL}/chat/${action}`, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "x-source": "API",
        "x-api-key": SAHABAT_API_KEY,
      },
      body: JSON.stringify({
        customer_id: SAHABAT_CUSTOMER_ID,
        conversation_id: conversationId,
        message_id: messageId,
        query,
        files: [],
      }),
    });
  } catch (e) {
    const detail = `Tidak bisa menghubungi API Sahabat-AI: ${e instanceof Error ? e.message : e}`;
    waitUntil(logRow({ status: "upstream_error", error_detail: detail }));
    return json({ error: detail }, 502, cors);
  }

  // Docs: key yang invalid bisa dibalas HTTP 200 + JSON (bukan SSE). Tangani keduanya.
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !contentType.includes("text/event-stream") || !upstream.body) {
    const raw = (await upstream.text()).slice(0, 2000);
    const detail = `HTTP ${upstream.status}: ${raw}`;
    waitUntil(logRow({ status: "upstream_error", error_detail: detail }));
    const friendly: Record<number, string> = {
      401: "API key Sahabat-AI tidak valid.",
      403: "API key Sahabat-AI tidak aktif / akun dinonaktifkan.",
      422: "Header ke API Sahabat-AI tidak lengkap.",
      429: "Kuota token Sahabat-AI habis. Silakan top up di Buy Packages.",
    };
    return json({ error: friendly[upstream.status] ?? "API Sahabat-AI mengembalikan error.", detail }, 502, cors);
  }

  // ---- 5. Stream ke browser, sambil merekam jawaban untuk log ------------------------
  const [toClient, toLog] = upstream.body.tee();

  waitUntil((async () => {
    const reader = toLog.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let eventName = "";
    let answer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("event:")) { eventName = line.slice(6).trim(); continue; }
          if (!line.startsWith("data:") || eventName !== "content_block_delta") continue;
          try { answer += JSON.parse(line.slice(5).trim())?.delta?.text ?? ""; } catch { /* abaikan */ }
        }
      }
      await logRow({ answer, status: "ok" });
    } catch (e) {
      await logRow({ answer, status: "stream_error", error_detail: String(e) });
    }
  })());

  return new Response(toClient, {
    headers: {
      ...cors,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "x-conversation-id": conversationId,
      "x-message-id": messageId,
    },
  });
});
