// =====================================================================
// Sahabat-AI Chatbot Tester — logika halaman
// Login (Supabase Auth) → chat (Edge Function "chat" → API Sahabat-AI)
// =====================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
import { marked } from "https://cdn.jsdelivr.net/npm/marked@18.4.1/+esm";
import DOMPurify from "https://cdn.jsdelivr.net/npm/dompurify@3.5.1/+esm";

const CFG = window.APP_CONFIG || {};
const CHAT_ENDPOINT = `${CFG.SUPABASE_URL}/functions/v1/chat`;

const supabase = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: "sahabat-chat-tester-auth", persistSession: true, autoRefreshToken: true },
});

// ---------- elemen ----------
const $ = (id) => document.getElementById(id);
const loginView = $("login-view"), chatView = $("chat-view");
const loginForm = $("login-form"), loginBtn = $("login-btn"), loginError = $("login-error");
const messagesEl = $("messages"), composer = $("composer"), queryEl = $("query"), sendBtn = $("send-btn");

document.title = CFG.APP_TITLE || document.title;
document.querySelectorAll("[data-app-title]").forEach((el) => (el.textContent = CFG.APP_TITLE || el.textContent));
document.querySelectorAll("[data-app-subtitle]").forEach((el) => (el.textContent = CFG.APP_SUBTITLE || ""));

let conversationKey = crypto.randomUUID();
let busy = false;
let lastTurn = null; // { query, botEl } untuk tombol "Ulangi"

// ---------- util ----------
const md = (text) => DOMPurify.sanitize(marked.parse(text || "", { breaks: true }), { ADD_ATTR: ["target"] });

function logAccess(event) {
  supabase.from("access_log").insert({ event, user_agent: navigator.userAgent.slice(0, 300) })
    .then(({ error }) => error && console.warn("access_log:", error.message));
}

function show(view) {
  loginView.hidden = view !== "login";
  chatView.hidden = view !== "chat";
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addMessage(role, text = "") {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  const content = document.createElement("div");
  content.className = "content";
  if (role === "user") content.textContent = text;
  else content.innerHTML = md(text);
  el.appendChild(content);
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

function resetConversation() {
  conversationKey = crypto.randomUUID();
  lastTurn = null;
  messagesEl.innerHTML = "";
  if (CFG.WELCOME_MESSAGE) addMessage("bot", CFG.WELCOME_MESSAGE);
}

// ---------- auth ----------
async function enterChat(session, isFreshLogin) {
  $("user-email").textContent = session.user.email;
  show("chat");
  if (!messagesEl.childElementCount) resetConversation();
  logAccess(isFreshLogin ? "login" : "open");
  queryEl.focus();
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;
  const domain = (CFG.ALLOWED_EMAIL_DOMAIN || "").toLowerCase();
  if (domain && !email.endsWith("@" + domain)) {
    loginError.textContent = `Gunakan email @${domain}.`;
    loginError.hidden = false;
    return;
  }
  loginBtn.disabled = true;
  loginBtn.textContent = "Memproses…";
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  loginBtn.disabled = false;
  loginBtn.textContent = "Masuk";
  if (error) {
    loginError.textContent = error.message.includes("Invalid login") ? "Email atau password salah." : error.message;
    loginError.hidden = false;
    return;
  }
  $("password").value = "";
  enterChat(data.session, true);
});

$("logout-btn").addEventListener("click", async () => {
  await supabase.from("access_log").insert({ event: "logout", user_agent: navigator.userAgent.slice(0, 300) });
  await supabase.auth.signOut();
  messagesEl.innerHTML = "";
  show("login");
});

$("new-chat-btn").addEventListener("click", () => { if (!busy) resetConversation(); });

supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") show("login");
});

// ---------- chat ----------
queryEl.addEventListener("input", () => {
  queryEl.style.height = "auto";
  queryEl.style.height = Math.min(queryEl.scrollHeight, 200) + "px";
});
queryEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    composer.requestSubmit();
  }
});

composer.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = queryEl.value.trim();
  if (!q || busy) return;
  queryEl.value = "";
  queryEl.dispatchEvent(new Event("input"));
  ask(q, "conversation");
});

async function ask(query, action) {
  busy = true;
  sendBtn.disabled = true;

  if (action === "conversation") addMessage("user", query);
  const botEl = addMessage("bot");
  const contentEl = botEl.querySelector(".content");
  contentEl.innerHTML = `<span class="status">Menghubungi chatbot…</span>`;
  lastTurn = { query, botEl };

  const started = performance.now();
  let answer = "";
  let sources = [];
  let messageId = null;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { show("login"); throw new Error("Sesi habis, silakan login ulang."); }

    const res = await fetch(CHAT_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        apikey: CFG.SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ query, conversation_key: conversationKey, action }),
    });

    messageId = res.headers.get("x-message-id");
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !type.includes("text/event-stream")) {
      let msg = `Error ${res.status}`;
      try { const j = await res.json(); msg = j.error || msg; if (j.detail) console.warn(j.detail); } catch { /* ignore */ }
      throw new Error(msg);
    }

    // Baca stream SSE
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", eventName = "", renderQueued = false;
    const render = () => {
      if (renderQueued) return;
      renderQueued = true;
      requestAnimationFrame(() => { renderQueued = false; contentEl.innerHTML = md(answer); scrollToBottom(); });
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.startsWith("event:")) { eventName = line.slice(6).trim(); continue; }
        if (!line.startsWith("data:")) continue;
        let data;
        try { data = JSON.parse(line.slice(5).trim()); } catch { continue; }

        if (eventName === "content_block_delta") {
          answer += data?.delta?.text ?? "";
          render();
        } else if (eventName === "step_status" && !answer) {
          contentEl.innerHTML = `<span class="status"></span>`;
          contentEl.firstChild.textContent = data?.label || "Memproses…";
        } else if (eventName === "sources") {
          sources = Array.isArray(data) ? data : (data?.sources || data?.data || []);
        }
      }
    }

    if (!answer.trim()) answer = "_(Chatbot tidak mengembalikan jawaban.)_";
    contentEl.innerHTML = md(answer);
    renderSources(botEl, sources);
    renderActions(botEl, messageId, Math.round(performance.now() - started));
  } catch (err) {
    botEl.classList.add("error-msg");
    contentEl.textContent = `⚠️ ${err.message || err}`;
    renderActions(botEl, null, null);
  } finally {
    busy = false;
    sendBtn.disabled = false;
    scrollToBottom();
    queryEl.focus();
  }
}

function renderSources(botEl, sources) {
  const items = (sources || [])
    .map((s) => (typeof s === "string" ? { url: s } : s || {}))
    .map((s) => ({ url: s.url || s.source || s.link || s.metadata?.source || "", title: s.title || s.name || s.metadata?.title || "" }))
    .filter((s) => s.url || s.title);
  if (!items.length) return;
  const box = document.createElement("div");
  box.className = "sources";
  box.innerHTML = "<strong>Sumber:</strong><ol></ol>";
  const ol = box.querySelector("ol");
  for (const s of items.slice(0, 8)) {
    const li = document.createElement("li");
    if (/^https?:\/\//.test(s.url)) {
      const a = document.createElement("a");
      a.href = s.url; a.target = "_blank"; a.rel = "noopener";
      a.textContent = s.title || s.url;
      li.appendChild(a);
    } else {
      li.textContent = s.title || s.url;
    }
    ol.appendChild(li);
  }
  botEl.appendChild(box);
}

function renderActions(botEl, messageId, latencyMs) {
  // Hanya jawaban terakhir yang punya tombol "Ulangi"
  messagesEl.querySelectorAll(".retry-btn").forEach((b) => b.remove());

  const bar = document.createElement("div");
  bar.className = "actions";

  if (messageId) {
    const up = button("👍", "Jawaban bagus");
    const down = button("👎", "Jawaban kurang tepat");
    up.onclick = () => sendFeedback(messageId, 1, null, up, down);
    down.onclick = () => {
      const note = prompt("Apa yang kurang tepat? (opsional)") ?? null;
      sendFeedback(messageId, -1, note, down, up);
    };
    bar.append(up, down);
  }

  const retry = button("↻ Ulangi", "Minta chatbot menjawab ulang");
  retry.classList.add("retry-btn");
  retry.onclick = () => { if (!busy && lastTurn) ask(lastTurn.query, "retry"); };
  bar.append(retry);

  if (latencyMs != null) {
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${(latencyMs / 1000).toFixed(1)} dtk`;
    bar.append(meta);
  }
  botEl.appendChild(bar);
}

function button(label, title) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.title = title;
  return b;
}

async function sendFeedback(messageId, value, note, activeBtn, otherBtn, attempt = 1) {
  const { data, error } = await supabase
    .from("chat_log")
    .update({ feedback: value, feedback_note: note })
    .eq("message_id", messageId)
    .select("id");
  // Log ditulis server sesaat setelah jawaban selesai; kalau belum ada, coba lagi sebentar.
  if (!error && (!data || !data.length) && attempt < 4) {
    return setTimeout(() => sendFeedback(messageId, value, note, activeBtn, otherBtn, attempt + 1), 1200);
  }
  if (error) { alert("Gagal menyimpan feedback: " + error.message); return; }
  activeBtn.classList.add("active");
  otherBtn.classList.remove("active");
}

// ---------- mulai ----------
(async () => {
  if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("YOUR-PROJECT-REF")) {
    show("login");
    loginError.textContent = "config.js belum diisi (SUPABASE_URL & SUPABASE_PUBLISHABLE_KEY).";
    loginError.hidden = false;
    loginBtn.disabled = true;
    return;
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (session) enterChat(session, false);
  else show("login");
})();
