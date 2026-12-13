// =====================================================================
// Supabase Edge Function: "tester-api"
// Backend untuk AI Ready in Minutes · Testing
//
//   action "login"    : cek email ke tabel allowed_emails → beri token sesi
//   action "open"     : catat user membuka halaman tester
//   action "chat"     : teruskan pertanyaan ke API Sahabat-AI (stream SSE)
//   action "retry"    : minta jawaban ulang
//   action "feedback" : simpan 👍/👎 untuk jawaban milik user sendiri
//   action "logout"   : catat logout
//
// Yang disimpan di sini, TIDAK pernah dikirim ke browser:
//   - API key Sahabat-AI
//   - Daftar email yang diizinkan (tabel allowed_emails)
//   - Secret key Supabase dan secret penanda tangan token
//
// Secrets (Edge Functions → Secrets):
//   SAHABAT_API_KEY      API key tipe "API" dari portal (Create Keys)
//   SAHABAT_CUSTOMER_ID  email akun portal Sahabat-AI (Manage Account)
//   SB_ADMIN_KEY         Supabase secret key (sb_secret_...) — Project Settings → API Keys
//   SESSION_SECRET       teks acak panjang (min. 32 karakter) untuk menandatangani token
//   ALLOWED_ORIGINS      https://indosat-b2b.github.io
// Opsional:
//   DAILY_LIMIT          maks pertanyaan per user per hari (WIB), default 30
//   SESSION_HOURS        lama sesi login dalam jam, default 12
//   SAHABAT_BASE_URL     default URL produksi dari API Docs
//
// Deploy dengan "Verify JWT" DIMATIKAN (function ini memakai token sendiri).
// Tanpa dependency: cukup copy-paste ke editor Supabase Dashboard.
// =====================================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ADMIN_KEY = Deno.env.get("SB_ADMIN_KEY") ?? "";
const SESSION_SECRET = Deno.env.get("SESSION_SECRET") ?? "";
const SAHABAT_BASE_URL = (Deno.env.get("SAHABAT_BASE_URL") ??
  "https://api-sahabat-ai.ioh.co.id/digitalpartnership/sahabat-chat").replace(/\/+$/, "");
const SAHABAT_API_KEY = Deno.env.get("SAHABAT_API_KEY") ?? "";
const SAHABAT_CUSTOMER_ID = Deno.env.get("SAHABAT_CUSTOMER_ID") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
const DAILY_LIMIT = Number(Deno.env.get("DAILY_LIMIT") ?? "30");
const SESSION_HOURS = Number(Deno.env.get("SESSION_HOURS") ?? "12");
const MAX_QUERY_CHARS = 4000;

// deno-lint-ignore no-explicit-any
const waitUntil = (p: Promise<unknown>) => (globalThis as any).EdgeRuntime?.waitUntil?.(p) ?? p;

// ---------------------------------------------------------------- util HTTP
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
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ---------------------------------------------------------------- database (REST, secret key)
const db = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ADMIN_KEY, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });

async function dbInsert(table: string, row: Record<string, unknown>) {
  try {
    const r = await db(table, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) });
    if (!r.ok) console.error(`insert ${table} gagal:`, r.status, await r.text());
  } catch (e) {
    console.error(`insert ${table} gagal:`, e);
  }
}

async function findAllowed(email: string): Promise<{ email: string; full_name: string | null } | null> {
  const r = await db(`allowed_emails?select=email,full_name&active=is.true&email=eq.${encodeURIComponent(email)}`);
  if (!r.ok) throw new Error(`Allowlist tidak bisa dibaca (HTTP ${r.status}). Cek SB_ADMIN_KEY & tabel allowed_emails.`);
  const rows = await r.json();
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- token sesi (HMAC-SHA256)
const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

let keyPromise: Promise<CryptoKey> | null = null;
const hmacKey = () =>
  keyPromise ??= crypto.subtle.importKey("raw", enc.encode(SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function signToken(payload: Record<string, unknown>) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

async function verifyToken(token: string): Promise<{ email: string; name: string; exp: number } | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (typeof p.email !== "string" || typeof p.exp !== "number" || p.exp * 1000 < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

function startOfTodayWIB(): string {
  const nowWib = new Date(Date.now() + 7 * 3600_000);
  return new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), nowWib.getUTCDate()) - 7 * 3600_000).toISOString();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------- handler
Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, cors);
  if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "Origin tidak diizinkan." }, 403, cors);
  }
  if (!ADMIN_KEY || SESSION_SECRET.length < 32) {
    return json({ error: "Server belum dikonfigurasi (SB_ADMIN_KEY / SESSION_SECRET)." }, 500, cors);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body harus JSON." }, 400, cors);
  }
  const action = String(body.action ?? "");
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 300);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null;

  // ------------------------------------------------ LOGIN (email saja)
  if (action === "login") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: "Format email tidak valid." }, 400, cors);
    let allowed;
    try {
      allowed = await findAllowed(email);
    } catch (e) {
      console.error(e);
      return json({ error: "Server sedang bermasalah. Coba lagi sebentar." }, 500, cors);
    }
    if (!allowed) {
      waitUntil(dbInsert("access_log", { email, event: "denied", user_agent: userAgent, ip }));
      return json({ error: "Email ini belum terdaftar untuk uji coba. Hubungi admin." }, 403, cors);
    }
    const exp = Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600;
    const name = allowed.full_name || email.split("@")[0];
    const token = await signToken({ email, name, exp });
    waitUntil(dbInsert("access_log", { email, event: "login", user_agent: userAgent, ip }));
    return json({ token, email, name, expires_at: exp }, 200, cors);
  }

  // ------------------------------------------------ semua action lain butuh sesi
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const session = await verifyToken(token);
  if (!session) return json({ error: "Sesi tidak valid atau sudah habis. Silakan masuk lagi." }, 401, cors);
  // cek ulang allowlist, supaya menonaktifkan email langsung berlaku
  try {
    if (!(await findAllowed(session.email))) {
      return json({ error: "Akses untuk email ini sudah dinonaktifkan. Hubungi admin." }, 401, cors);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Server sedang bermasalah. Coba lagi sebentar." }, 500, cors);
  }
  const email = session.email;

  if (action === "open" || action === "logout") {
    await dbInsert("access_log", { email, event: action, user_agent: userAgent, ip });
    return json({ ok: true }, 200, cors);
  }

  if (action === "feedback") {
    const messageId = String(body.message_id ?? "");
    const value = Number(body.value);
    const note = body.note == null ? null : String(body.note).slice(0, 1000);
    if (!/^msg-[a-f0-9-]{36}$/i.test(messageId) || ![1, -1].includes(value)) {
      return json({ error: "Feedback tidak valid." }, 400, cors);
    }
    // hanya bisa memberi feedback pada jawaban miliknya sendiri
    const r = await db(`chat_log?message_id=eq.${messageId}&email=eq.${encodeURIComponent(email)}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ feedback: value, feedback_note: note }),
    });
    const rows = r.ok ? await r.json() : [];
    if (!rows.length) return json({ error: "Jawaban belum tercatat. Coba lagi sebentar.", retry: true }, 409, cors);
    return json({ ok: true }, 200, cors);
  }

  if (action !== "chat" && action !== "retry") return json({ error: "Action tidak dikenal." }, 400, cors);

  // ------------------------------------------------ CHAT / RETRY
  if (!SAHABAT_API_KEY || !SAHABAT_CUSTOMER_ID) {
    return json({ error: "Server belum dikonfigurasi (SAHABAT_API_KEY / SAHABAT_CUSTOMER_ID)." }, 500, cors);
  }
  const query = String(body.query ?? "").trim();
  const convKey = String(body.conversation_key ?? "");
  if (!query) return json({ error: "Pertanyaan kosong." }, 400, cors);
  if (query.length > MAX_QUERY_CHARS) return json({ error: `Pertanyaan maksimal ${MAX_QUERY_CHARS} karakter.` }, 400, cors);
  if (!/^[a-f0-9-]{36}$/i.test(convKey)) return json({ error: "conversation_key tidak valid." }, 400, cors);

  const userTag = email.split("@")[0].replace(/[^a-z0-9._-]/g, "").slice(0, 30) || "user";
  const conversationId = `${userTag}--${convKey}`;
  const messageId = `msg-${crypto.randomUUID()}`;

  if (DAILY_LIMIT > 0) {
    const r = await db(
      `chat_log?select=id&email=eq.${encodeURIComponent(email)}&created_at=gte.${encodeURIComponent(startOfTodayWIB())}`,
      { method: "HEAD", headers: { Prefer: "count=exact" } },
    );
    const used = Number((r.headers.get("content-range") ?? "*/0").split("/")[1] ?? 0);
    if (used >= DAILY_LIMIT) {
      return json({ error: `Batas ${DAILY_LIMIT} pertanyaan per hari sudah tercapai. Coba lagi besok.` }, 429, cors);
    }
  }

  const upstreamAction = action === "retry" ? "retry" : "conversation";
  const started = Date.now();
  const logRow = (fields: Record<string, unknown>) =>
    dbInsert("chat_log", {
      email, conversation_id: conversationId, message_id: messageId, action: upstreamAction, query,
      latency_ms: Date.now() - started, ...fields,
    });

  let upstream: Response;
  try {
    upstream = await fetch(`${SAHABAT_BASE_URL}/chat/${upstreamAction}`, {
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

  // Docs: key invalid bisa dibalas HTTP 200 + JSON (bukan SSE). Tangani keduanya.
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !contentType.includes("text/event-stream") || !upstream.body) {
    const raw = (await upstream.text()).slice(0, 2000);
    const detail = `HTTP ${upstream.status}: ${raw}`;
    waitUntil(logRow({ status: "upstream_error", error_detail: detail }));
    const friendly: Record<number, string> = {
      401: "API key Sahabat-AI tidak valid.",
      403: "API key Sahabat-AI tidak aktif / akun dinonaktifkan.",
      422: "Header ke API Sahabat-AI tidak lengkap.",
      429: "Kuota token Sahabat-AI habis. Hubungi admin.",
    };
    return json({ error: friendly[upstream.status] ?? "Chatbot sedang tidak bisa menjawab. Coba lagi sebentar.", detail }, 502, cors);
  }

  const [toClient, toLog] = upstream.body.tee();
  waitUntil((async () => {
    const reader = toLog.getReader();
    const decoder = new TextDecoder();
    let buffer = "", eventName = "", answer = "";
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
