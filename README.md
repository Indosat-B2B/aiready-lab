# AI Ready in Minutes · Testing

A lab for testing chatbots deployed on the **AI Ready Platform (Sahabat-AI as a Service)** with a small group of internal business users.

- **Login page** (`index.html`): testers sign in with their work email, without a password. Only emails on a private allowlist can get in.
- **Tester** (`tester/`): a chat web app where testers ask the chatbot questions, rate answers with 👍/👎, and see only their own chats.
- **Admin view**: Supabase shows who logged in, what they asked, the chatbot's answers and their feedback.

| | URL |
|---|---|
| Login (also the website registered in the Sahabat-AI portal) | https://indosat-b2b.github.io/aiready-lab/ |
| Tester | https://indosat-b2b.github.io/aiready-lab/tester/ |

The chatbot's knowledge comes from documents uploaded to the AI agent in the Sahabat-AI portal, not from this website. This is an internal testing environment, **not an official Indosat website**.

---

## How it works

```
 Tester's browser                         Supabase (free tier)                              Sahabat-AI
┌────────────────────┐   email    ┌──────────────────────────────────────────┐
│ index.html (login) │ ─────────► │ Edge Function "tester-api"               │
│                    │ ◄─ token ─ │  • checks email against allowed_emails   │
│ tester/ (chat)     │   chat     │  • holds the Sahabat-AI API key          │  x-api-key
│                    │ ─────────► │  • forwards questions ───────────────────┼────────────► /chat/conversation
│                    │ ◄─ stream ─│  • logs to access_log and chat_log       │ ◄─── SSE ───
└────────────────────┘            └──────────────────────────────────────────┘
```

Things that **never** appear in this repository or in the browser: the Sahabat-AI API key, the Supabase secret key, the session signing secret, and the email allowlist. They live only in Supabase (Secrets and a locked database table).

---

## Repository structure

```
.
├── index.html                 Login page (keep the Sahabat-AI portal <script> in <head>)
└── tester/
    ├── index.html, app.js, style.css   Chat web app
    ├── session.js             Shared login session helper (login page + tester)
    ├── config.js              ← MODE and API_URL; the only file to edit when going live
    ├── README.md              Step-by-step setup guide (Bahasa Indonesia)
    ├── sql/
    │   ├── 01_setup.sql           Tables: allowed_emails, access_log, chat_log (run once)
    │   └── 02_laporan.sql         Admin reports: who tested, questions, 👎 answers, errors, daily usage
    └── supabase/
        ├── config.toml
        └── functions/tester-api/index.ts   Backend: login, chat, feedback, logout
```

---

## Modes

Set `MODE` in `tester/config.js`:

| Mode | Login | Answers |
|---|---|---|
| `"demo"` | any `@ioh.co.id` email, no server check | sample answers generated in the browser |
| `"live"` | email checked against the allowlist on the server | real answers from the Sahabat-AI chatbot |

---

## Going live: checklist

Full instructions: [`tester/README.md`](tester/README.md).

- [ ] Sahabat-AI: API key of type **API** created and tested with `curl`
- [ ] Sahabat-AI: knowledge documents uploaded to the AI agent
- [ ] Supabase project created (region: Singapore)
- [ ] `tester/sql/01_setup.sql` run in SQL Editor
- [ ] Tester emails added to `allowed_emails` (in Supabase only, **never** in this repo)
- [ ] Edge Function `tester-api` deployed with **Verify JWT off**
- [ ] Secrets set: `SAHABAT_API_KEY`, `SAHABAT_CUSTOMER_ID`, `SB_ADMIN_KEY`, `SESSION_SECRET`, `ALLOWED_ORIGINS` (+ optional `DAILY_LIMIT`, `SESSION_HOURS`)
- [ ] `tester/config.js`: `MODE: "live"` and `API_URL` set to the function URL
- [ ] Test login and chat, then confirm entries in `access_log` and `chat_log`

---

## Managing testers

In Supabase **Table Editor → `allowed_emails`**:
- **Add**: insert a row with the email (lowercase) and full name.
- **Revoke**: set `active` to `false`. This takes effect immediately, and the person's current session stops working.

Rejected login attempts are logged in `access_log` as `denied`.

## Monitoring

| What | Where |
|---|---|
| Logins, page opens, logouts, denied attempts | `access_log` |
| Questions, answers, latency, errors, 👍/👎 with notes | `chat_log` |
| Per-user summary, 👎 answers, errors, daily usage (for token quota) | queries in `tester/sql/02_laporan.sql` |
| Conversations on the Sahabat-AI side | Portal → **Conversation History**. IDs are prefixed with the tester's name, e.g. `budi.santoso--3f2a…` |

---

## Security notes

- **Email-only login is a convenience for a short internal pilot, not strong authentication.** Anyone who knows an allowlisted email can sign in as that person. Keep the allowlist small, enable emails only during the test period, and don't use this setup for confidential data.
- The allowlist, API key and secrets live only in Supabase. **Never commit them** to this public repository.
- All three tables have Row Level Security enabled with no public policies. Only the Edge Function (via the secret key) and admins in the Supabase dashboard can read them.
- The server never returns other testers' chats. Each tester's chat history is kept in their own browser, separately per email.
- Testers are told in the UI that questions and answers are logged for evaluation.

---

## Troubleshooting

See the table in [`tester/README.md`](tester/README.md#troubleshooting). Function logs: Supabase → **Edge Functions → tester-api → Logs**.

---

## Maintainer

Indosat Business · B2B: *add the owner's name and contact here.*
