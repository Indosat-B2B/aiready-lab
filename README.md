# AI Ready Lab

A lab for testing chatbots deployed on the **AI Ready Platform (Sahabat-AI as a Service)** with business users. It has two parts:

1. **B2B Product Portfolio**: an Indosat Business product knowledge site. It is the website registered in the Sahabat-AI portal, and the chatbot's knowledge base is scraped from it.
2. **AI Assistant Tester**: a chat web app where invited business users test the chatbot and rate its answers.

| | URL |
|---|---|
| Product portfolio (registered website) | https://indosat-b2b.github.io/aiready-lab/ |
| AI Assistant tester | https://indosat-b2b.github.io/aiready-lab/tester/ |

Both are static pages hosted on **GitHub Pages**. Every push to `main` redeploys the site within 1–2 minutes.

---

## How it works

```
                        ┌─────────────────────────────── GitHub Pages ───────────────────────────────┐
                        │                                                                            │
 Sahabat-AI portal ───► │  /            Product portfolio (index.html)                               │
 (scrapes content,      │               • product knowledge for the chatbot                          │
  checks script)        │               • Sahabat-AI script in <head>                                │
                        │                                                                            │
 Business users ──────► │  /tester/     Chat web app (login, chat, 👍/👎 feedback)                    │
                        └──────────────────────────────┬─────────────────────────────────────────────┘
                                                       │ login + chat (MODE "live")
                                                       ▼
                        ┌────────────────────────── Supabase (free tier) ─────────────────────────────┐
                        │  Auth          email + password, accounts created by admin only            │
                        │  Edge Function "chat"   holds the Sahabat-AI API key, checks login,        │
                        │                         streams answers, logs every Q&A                    │
                        │  Database      access_log (who logged in), chat_log (questions, answers,   │
                        │                feedback)                                                   │
                        └──────────────────────────────┬─────────────────────────────────────────────┘
                                                       │ x-api-key (server-side only)
                                                       ▼
                                   Sahabat-AI API  /chat/conversation  (SSE stream)
```

The Sahabat-AI **API key is never in this repository or in the browser**. It is stored only as a Supabase secret.

---

## Repository structure

```
.
├── index.html            Product portfolio page (registered in the Sahabat-AI portal)
├── site.css              Styles for the portfolio page
├── assets/
│   ├── ioh-logo.png          IOH logo for light backgrounds
│   └── ioh-logo-white.png    IOH logo for dark backgrounds
└── tester/               AI Assistant tester web app
    ├── index.html, app.js, style.css
    ├── config.js         ← the only file to edit when going live
    ├── README.md         Detailed setup guide (Bahasa Indonesia)
    ├── sql/
    │   ├── 01_setup.sql      Creates log tables and security rules (run once)
    │   └── 02_laporan.sql    Report queries: logins, questions, feedback, errors
    └── supabase/
        ├── config.toml
        └── functions/chat/index.ts   Secure proxy to the Sahabat-AI API
```

---

## Tester modes

The tester runs in one of two modes, set in `tester/config.js`:

| Mode | Login | Answers | When to use |
|---|---|---|---|
| `MODE: "demo"` | none | sample answers generated in the browser | UI preview, before the chatbot is live |
| `MODE: "live"` | email + password | real answers from the Sahabat-AI chatbot | testing with business users |

---

## Going live: checklist

Full step-by-step instructions are in [`tester/README.md`](tester/README.md).

**Sahabat-AI portal**
- [ ] Website registered: `https://indosat-b2b.github.io/aiready-lab/`
- [ ] Portal script present in the `<head>` of `index.html`, and approved by admin
- [ ] Knowledge base filled (website scrape and/or the **Documents** tab)
- [ ] API key of type **API** (not SCRIPT) created in **Create Keys**
- [ ] Key tested with `curl` (see `tester/README.md`, step 1)

**Supabase**
- [ ] Project created (region: Singapore)
- [ ] `tester/sql/01_setup.sql` run in SQL Editor
- [ ] *Allow new users to sign up* turned **off**
- [ ] Tester accounts created (Authentication → Users → *Create new user*, *Auto Confirm*)
- [ ] Edge Function `chat` deployed from `tester/supabase/functions/chat/index.ts`, with **Verify JWT off**
- [ ] Secrets set:

  | Secret | Value |
  |---|---|
  | `SAHABAT_API_KEY` | API key from the portal |
  | `SAHABAT_CUSTOMER_ID` | Email of the portal account (Manage Account) |
  | `ALLOWED_ORIGINS` | `https://indosat-b2b.github.io` |
  | `ALLOWED_EMAIL_DOMAIN` | `ioh.co.id` *(optional, default)* |
  | `DAILY_LIMIT` | `200` *(optional: max questions per user per day)* |

**This repo**
- [ ] `tester/config.js`: set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `MODE: "live"`
- [ ] Log in at `/tester/`, ask a question, and confirm it appears in Supabase `chat_log`

---

## Monitoring the test

| What | Where |
|---|---|
| Who has access and when they last logged in | Supabase → Authentication → Users |
| Every login, page open and logout | Table `access_log` |
| Every question, answer, latency, error and 👍/👎 | Table `chat_log` |
| Summaries (per-user activity, 👎 answers, errors) | Run queries from `tester/sql/02_laporan.sql` in SQL Editor; export to CSV |
| Conversations on the Sahabat-AI side | Portal → **Conversation History**. Conversation IDs are prefixed with the tester's name, e.g. `budi.santoso--3f2a…` |

Each tester only sees their own chat history. Admins see everything through Supabase.

---

## Customising

**Portfolio page** (`index.html`, `site.css`)
- Colours: CSS variables at the top of `site.css` (`--magenta`, `--teal`, `--yellow`, …).
- Products: each product is an `<article class="card">` inside its pillar section in `index.html`. To add, remove or rename products, edit the cards directly, and keep the `data-search` text in lowercase so search keeps working.
- **Do not remove** the Sahabat-AI `<script … data-airim-code="…">` line in the `<head>`. The portal uses it to verify the website.

**Tester** (`tester/`)
- Chatbot name, greeting, placeholder, suggested questions and footer note: `tester/config.js`.
- Colours: CSS variables at the top of `tester/style.css`.
- Logo: the `<symbol id="i-logo">` SVG in `tester/index.html`.

**Test locally before pushing**
```bash
python3 -m http.server 8000
# portfolio: http://localhost:8000/      tester: http://localhost:8000/tester/
```
For live mode locally, add `http://localhost:8000` to the `ALLOWED_ORIGINS` secret (comma-separated).

After pushing, wait for the green ✅ in the **Actions** tab, then hard-refresh (Cmd+Shift+R).

---

## Security notes

- **Never commit the Sahabat-AI API key.** Keep it only in Supabase → Edge Functions → Secrets.
- The Supabase **publishable key** (`sb_publishable_…`) in `tester/config.js` is designed to be public and is safe to commit. Never put the **secret key** (`sb_secret_…`) in this repo.
- This repository and the GitHub Pages site are **public**. The portfolio page contains summary product messages only. Pricing, buyer personas and customer pain points are intentionally left out. Put the full catalogue in the portal's **Documents** tab, which is private, not on this site.
- Tester access is limited to accounts created by an admin, and the proxy additionally rejects emails outside `@ioh.co.id`.
- Testers are told in the UI that questions and answers are logged for evaluation.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Changes not visible | Check **Actions** for a green ✅, then hard-refresh. Make sure the files are in the right folder (root vs `tester/`). |
| Tester shows "MODE live butuh SUPABASE_URL…" | Fill in `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `tester/config.js`. |
| CORS error / *Failed to fetch* in the browser console | `ALLOWED_ORIGINS` must be exactly `https://indosat-b2b.github.io` (no path, no trailing slash), and **Verify JWT** must be off. |
| "API key Sahabat-AI tidak valid" | Wrong key, or a SCRIPT key instead of an API key. |
| "Kuota token Sahabat-AI habis" | Top up in the portal under **Buy Packages**. |
| "Tidak bisa menghubungi API Sahabat-AI" | The API may restrict non-whitelisted networks. Ask the Sahabat-AI team about IP whitelisting. |
| Supabase project paused | Free projects pause after about a week of inactivity. Click **Restore** in the dashboard. |

More detail: [`tester/README.md`](tester/README.md) and Supabase → Edge Functions → `chat` → **Logs**.

---

## Maintainer

Indosat Business · B2B: *add the owner's name and contact here.*
