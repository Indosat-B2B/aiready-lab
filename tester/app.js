// =====================================================================
// B2B ICT Chatbot — web app tester
// MODE "demo": jawaban contoh lokal, tanpa login.
// MODE "live": login Supabase → Edge Function "chat" → API Sahabat-AI (SSE).
// =====================================================================
import { marked } from "https://cdn.jsdelivr.net/npm/marked@18.4.1/+esm";
import DOMPurify from "https://cdn.jsdelivr.net/npm/dompurify@3.5.1/+esm";

const CFG = window.APP_CONFIG || {};
const LIVE = String(CFG.MODE || "demo").toLowerCase() === "live";
const CHAT_ENDPOINT = `${CFG.SUPABASE_URL}/functions/v1/chat`;

let supabase = null; // dibuat hanya di mode live

// ---------- elemen ----------
const $ = (id) => document.getElementById(id);
const app = $("app"), thread = $("thread"), stage = $("stage");
const composer = $("composer"), queryEl = $("query"), sendBtn = $("send-btn");
const loginView = $("login-view"), loginForm = $("login-form"), loginBtn = $("login-btn"), loginError = $("login-error");

// ---------- state ----------
let user = null;           // { email }
let convs = [];            // [{ id, title, updatedAt, messages: [...] }]
let current = null;        // percakapan aktif
let busy = false;

// ---------- util ----------
const md = (t) => DOMPurify.sanitize(marked.parse(t || "", { breaks: true }));
const icon = (name) => `<svg><use href="#i-${name}"/></svg>`;
const storeKey = () => `b2b-chat:${user?.email || "anon"}`;
const uuid = () => crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 1800);
}

function save() {
  try { localStorage.setItem(storeKey(), JSON.stringify(convs.slice(0, 50))); } catch { /* storage penuh/terblokir */ }
}
function load() {
  try { convs = JSON.parse(localStorage.getItem(storeKey()) || "[]"); } catch { convs = []; }
}

function scrollToBottom() { stage.scrollTop = stage.scrollHeight; }

// ---------- tampilan statis dari config ----------
function applyConfig() {
  const name = CFG.CHATBOT_NAME || "Chatbot";
  document.title = `${name} · Tester`;
  document.querySelectorAll("[data-bot-name]").forEach((el) => (el.textContent = name));
  $("greeting").textContent = CFG.GREETING || "Ada yang bisa dibantu?";
  queryEl.placeholder = CFG.PLACEHOLDER || "Tulis pertanyaan…";
  $("footer-note").textContent = CFG.FOOTER || "";
  const badge = $("mode-badge");
  badge.textContent = LIVE ? "Tester" : "Mode Demo";
  badge.classList.toggle("demo", !LIVE);

  const chips = $("chips");
  chips.innerHTML = "";
  for (const s of CFG.SUGGESTIONS || []) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = `${s.icon ? s.icon + " " : ""}${s.text}`;
    b.onclick = () => submit(s.text);
    chips.appendChild(b);
  }
}

// ---------- sidebar ----------
function renderHistory() {
  const ul = $("history");
  ul.innerHTML = "";
  const list = convs.filter((c) => c.messages.length).sort((a, b) => b.updatedAt - a.updatedAt);
  $("history-empty").hidden = list.length > 0;
  for (const c of list) {
    const li = document.createElement("li");
    if (current && c.id === current.id) li.classList.add("active");
    li.innerHTML = `${icon("chat")}<span class="h-title"></span><button class="icon-btn h-del" type="button" title="Hapus">${icon("trash")}</button>`;
    li.querySelector(".h-title").textContent = c.title;
    li.onclick = () => { if (!busy) openConv(c.id); };
    li.querySelector(".h-del").onclick = (e) => {
      e.stopPropagation();
      if (busy) return;
      convs = convs.filter((x) => x.id !== c.id);
      save();
      if (current?.id === c.id) newChat(); else renderHistory();
    };
    ul.appendChild(li);
  }
}

function closeSidebarOnMobile() {
  app.classList.remove("sidebar-open");
  $("scrim").hidden = true;
}

$("collapse-btn").onclick = () => {
  if (window.matchMedia("(max-width: 860px)").matches) closeSidebarOnMobile();
  else app.classList.add("collapsed");
};
$("menu-btn").onclick = () => {
  if (window.matchMedia("(max-width: 860px)").matches) {
    app.classList.add("sidebar-open");
    $("scrim").hidden = false;
  } else app.classList.remove("collapsed");
};
$("scrim").onclick = closeSidebarOnMobile;
$("new-chat-btn").onclick = () => { if (!busy) { newChat(); closeSidebarOnMobile(); } };

// ---------- percakapan ----------
function newChat() {
  current = { id: uuid(), title: "Percakapan baru", updatedAt: Date.now(), messages: [] };
  renderThread();
  renderHistory();
  queryEl.focus();
}

function openConv(id) {
  current = convs.find((c) => c.id === id) || current;
  renderThread();
  renderHistory();
  closeSidebarOnMobile();
}

function renderThread() {
  thread.innerHTML = "";
  app.classList.toggle("empty", !current.messages.length);
  current.messages.forEach((m, i) => {
    if (m.role === "user") addUserEl(m.text);
    else finalizeBotEl(addBotEl(), m, i === current.messages.length - 1);
  });
  scrollToBottom();
}

function addUserEl(text) {
  const el = document.createElement("div");
  el.className = "msg-user";
  el.textContent = text;
  thread.appendChild(el);
  return el;
}

function addBotEl() {
  const el = document.createElement("div");
  el.className = "msg-bot";
  el.innerHTML = `<svg class="logo"><use href="#i-logo"/></svg><div class="body"><div class="content"></div></div>`;
  thread.appendChild(el);
  return el;
}

function setStatus(botEl, label) {
  botEl.querySelector(".content").innerHTML =
    `<span class="status"><span class="dots"><i></i><i></i><i></i></span><span class="s-label"></span></span>`;
  botEl.querySelector(".s-label").textContent = label || "Sedang berpikir…";
}

function finalizeBotEl(botEl, m, isLast) {
  const body = botEl.querySelector(".body");
  const content = botEl.querySelector(".content");
  botEl.classList.toggle("error", !!m.error);
  if (m.error) content.textContent = `⚠️ ${m.error}`;
  else content.innerHTML = md(m.text || "_(Chatbot tidak mengembalikan jawaban.)_");

  body.querySelectorAll(".sources, .actions").forEach((x) => x.remove());

  // Sumber (format fleksibel — tergantung isi event "sources" dari API)
  const items = (m.sources || [])
    .map((s) => (typeof s === "string" ? { url: s } : s || {}))
    .map((s) => ({ url: s.url || s.source || s.link || s.metadata?.source || "", title: s.title || s.name || s.metadata?.title || "" }))
    .filter((s) => s.url || s.title)
    .slice(0, 6);
  if (items.length) {
    const box = document.createElement("div");
    box.className = "sources";
    for (const s of items) {
      const isUrl = /^https?:\/\//.test(s.url);
      const a = document.createElement(isUrl ? "a" : "span");
      if (isUrl) { a.href = s.url; a.target = "_blank"; a.rel = "noopener"; }
      a.textContent = s.title || s.url.replace(/^https?:\/\//, "");
      box.appendChild(a);
    }
    body.appendChild(box);
  }

  // Tombol aksi
  const bar = document.createElement("div");
  bar.className = "actions";
  if (!m.error) {
    const copy = actionBtn("copy", "Salin");
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(m.text || ""); toast("Jawaban disalin"); } catch { toast("Gagal menyalin"); }
    };
    const up = actionBtn("up", "Jawaban bagus");
    const down = actionBtn("down", "Jawaban kurang tepat");
    if (m.feedback === 1) up.classList.add("active");
    if (m.feedback === -1) down.classList.add("active");
    up.onclick = () => giveFeedback(m, 1, null, up, down);
    down.onclick = () => {
      const note = prompt("Apa yang kurang tepat dari jawaban ini? (opsional)");
      if (note === null) return;
      giveFeedback(m, -1, note, down, up);
    };
    bar.append(copy, up, down);
  }
  if (isLast) {
    const retry = actionBtn("retry", "Jawab ulang");
    retry.onclick = () => { if (!busy) regenerate(); };
    bar.append(retry);
  }
  if (m.latency != null) {
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${(m.latency / 1000).toFixed(1)} dtk`;
    bar.append(meta);
  }
  body.appendChild(bar);
}

function actionBtn(name, title) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "icon-btn";
  b.title = title;
  b.innerHTML = icon(name);
  return b;
}

// ---------- kirim ----------
queryEl.addEventListener("input", () => {
  queryEl.style.height = "auto";
  queryEl.style.height = Math.min(queryEl.scrollHeight, 200) + "px";
  sendBtn.disabled = busy || !queryEl.value.trim();
  const n = queryEl.value.length;
  $("char-hint").textContent = n > 3500 ? `${n}/4000` : "";
});
queryEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    composer.requestSubmit();
  }
});
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  submit(queryEl.value);
});

function submit(text) {
  const q = String(text || "").trim();
  if (!q || busy) return;
  queryEl.value = "";
  queryEl.dispatchEvent(new Event("input"));
  current.messages.push({ role: "user", text: q });
  if (current.messages.length === 1) current.title = q.length > 48 ? q.slice(0, 48) + "…" : q;
  if (!convs.includes(current)) convs.unshift(current);
  app.classList.remove("empty");
  addUserEl(q);
  run(q, "conversation");
}

function regenerate() {
  const lastUser = [...current.messages].reverse().find((m) => m.role === "user");
  if (!lastUser) return;
  if (current.messages.at(-1)?.role === "bot") {
    current.messages.pop();
    thread.lastElementChild?.remove();
  }
  run(lastUser.text, "retry");
}

async function run(query, action) {
  busy = true;
  sendBtn.disabled = true;
  renderHistory();
  // hanya pesan bot terakhir yang punya tombol "Jawab ulang"
  thread.querySelectorAll(".msg-bot .actions .icon-btn[title='Jawab ulang']").forEach((b) => b.remove());

  const botEl = addBotEl();
  setStatus(botEl, "Sedang berpikir…");
  scrollToBottom();

  const msg = { role: "bot", text: "", sources: [], messageId: null };
  const contentEl = botEl.querySelector(".content");
  const started = performance.now();
  let raf = 0;
  const handlers = {
    status: (label) => { if (!msg.text) setStatus(botEl, label); },
    delta: (t) => {
      msg.text += t;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; contentEl.innerHTML = md(msg.text); scrollToBottom(); });
    },
    sources: (s) => { msg.sources = s; },
    messageId: (id) => { msg.messageId = id; },
  };

  try {
    if (LIVE) await streamLive(query, action, handlers);
    else await streamDemo(query, handlers);
  } catch (err) {
    msg.error = err?.message || String(err);
  }
  cancelAnimationFrame(raf);
  msg.latency = Math.round(performance.now() - started);

  current.messages.push(msg);
  current.updatedAt = Date.now();
  save();

  finalizeBotEl(botEl, msg, true);

  busy = false;
  sendBtn.disabled = !queryEl.value.trim();
  renderHistory();
  scrollToBottom();
  queryEl.focus();
}

// ---------- backend: LIVE (Supabase Edge Function → Sahabat-AI) ----------
async function streamLive(query, action, h) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { showLogin(); throw new Error("Sesi habis, silakan login ulang."); }

  const res = await fetch(CHAT_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      apikey: CFG.SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ query, conversation_key: current.id, action }),
  });
  h.messageId(res.headers.get("x-message-id"));

  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/event-stream")) {
    let m = `Error ${res.status}`;
    try { const j = await res.json(); m = j.error || m; if (j.detail) console.warn(j.detail); } catch { /* ignore */ }
    throw new Error(m);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", ev = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("event:")) { ev = line.slice(6).trim(); continue; }
      if (!line.startsWith("data:")) continue;
      let d;
      try { d = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (ev === "content_block_delta") h.delta(d?.delta?.text ?? "");
      else if (ev === "step_status") h.status(d?.label);
      else if (ev === "sources") h.sources(Array.isArray(d) ? d : (d?.sources || d?.data || []));
    }
  }
}

// ---------- backend: DEMO (jawaban contoh, tanpa server) ----------
async function streamDemo(query, h) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  h.status("Memahami pertanyaan Anda…");
  await wait(700);
  h.status("Mencari di knowledge base…");
  await wait(800);
  const answer =
    `Ini **jawaban contoh** dari mode demo. Pertanyaan Anda:\n\n> ${query.replace(/\n/g, " ")}\n\n` +
    `Setelah chatbot Anda live, jawaban di sini akan datang langsung dari **Sahabat-AI**. Yang perlu dilakukan:\n\n` +
    `1. Siapkan Supabase & Edge Function \`chat\` (lihat README).\n` +
    `2. Isi \`SUPABASE_URL\` dan \`SUPABASE_PUBLISHABLE_KEY\` di \`config.js\`.\n` +
    `3. Ubah \`MODE\` menjadi \`"live"\`.\n\n` +
    `Tombol 👍 👎 di bawah jawaban dipakai business user untuk menilai kualitas jawaban.`;
  h.sources([{ title: "Contoh sumber: halaman layanan", url: location.origin + "/" }]);
  h.messageId("demo-" + uuid());
  for (const tok of answer.match(/\S+\s*/g) || []) {
    h.delta(tok);
    await wait(18);
  }
}

// ---------- feedback ----------
async function giveFeedback(m, value, note, activeBtn, otherBtn) {
  m.feedback = value;
  m.feedbackNote = note || null;
  save();
  activeBtn.classList.add("active");
  otherBtn.classList.remove("active");
  if (!LIVE || !m.messageId) { toast("Terima kasih atas feedback-nya"); return; }

  for (let attempt = 1; attempt <= 4; attempt++) {
    const { data, error } = await supabase.from("chat_log")
      .update({ feedback: value, feedback_note: note || null })
      .eq("message_id", m.messageId).select("id");
    if (error) { toast("Gagal menyimpan feedback"); console.warn(error); return; }
    if (data?.length) { toast("Terima kasih atas feedback-nya"); return; }
    await new Promise((r) => setTimeout(r, 1200)); // log server mungkin belum selesai ditulis
  }
  toast("Feedback belum tersimpan, coba lagi sebentar");
}

// ---------- auth ----------
function showLogin() {
  app.hidden = true;
  loginView.hidden = false;
}

function enterApp(email, event) {
  user = { email };
  const name = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  $("user-name").textContent = name.split(" ")[0] || "user";
  $("user-email").textContent = LIVE ? email : "Mode demo · tanpa login";
  $("avatar").textContent = (name[0] || "?").toUpperCase();
  $("logout-btn").hidden = !LIVE;
  loginView.hidden = true;
  app.hidden = false;
  load();
  newChat();
  if (LIVE && event) logAccess(event);
}

function logAccess(event) {
  supabase.from("access_log").insert({ event, user_agent: navigator.userAgent.slice(0, 300) })
    .then(({ error }) => error && console.warn("access_log:", error.message));
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  const email = $("email").value.trim().toLowerCase();
  const domain = (CFG.ALLOWED_EMAIL_DOMAIN || "").toLowerCase();
  if (domain && !email.endsWith("@" + domain)) {
    loginError.textContent = `Gunakan email @${domain}.`;
    loginError.hidden = false;
    return;
  }
  loginBtn.disabled = true;
  loginBtn.textContent = "Memproses…";
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: $("password").value });
  loginBtn.disabled = false;
  loginBtn.textContent = "Masuk";
  if (error) {
    loginError.textContent = /invalid login/i.test(error.message) ? "Email atau password salah." : error.message;
    loginError.hidden = false;
    return;
  }
  $("password").value = "";
  enterApp(data.session.user.email, "login");
});

$("logout-btn").onclick = async () => {
  if (!LIVE) return;
  await supabase.from("access_log").insert({ event: "logout", user_agent: navigator.userAgent.slice(0, 300) });
  await supabase.auth.signOut();
  showLogin();
};

// ---------- mulai ----------
(async () => {
  applyConfig();
  if (!LIVE) { enterApp("demo@" + (CFG.ALLOWED_EMAIL_DOMAIN || "example.com"), null); return; }

  if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("YOUR-PROJECT-REF")) {
    showLogin();
    loginError.textContent = 'MODE "live" butuh SUPABASE_URL & SUPABASE_PUBLISHABLE_KEY di config.js.';
    loginError.hidden = false;
    loginBtn.disabled = true;
    return;
  }
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
  supabase = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_PUBLISHABLE_KEY, {
    auth: { storageKey: "b2b-chat-tester-auth", persistSession: true, autoRefreshToken: true },
  });
  supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") showLogin(); });

  const { data: { session } } = await supabase.auth.getSession();
  if (session) enterApp(session.user.email, "open");
  else showLogin();
})();
