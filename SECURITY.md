# Security

What protects the BD dashboard, what each measure stops, and what is still open. Run `npm run security` to audit dependencies.

## The setup

- **Browser app:** Vite and React. Data lives in this browser's storage.
- **Intake server:** `server/proxy.mjs` on 127.0.0.1:8787. It holds the Fireflies and model API keys and calls those services.
- **External services:** Fireflies (call transcripts) and Groq (the AI agent). Both get the key; Groq also gets transcript text when a call is read.

## Measures

| Area | Measure | Stops |
|---|---|---|
| Keys | Kept in a per-user folder outside the project: `%LOCALAPPDATA%\bd-dashboard`, or `~/.bd-dashboard`, or `BD_KEYS_DIR`. Keys left in the project folder are moved there on start; `scripts/move-env-keys.mjs` moves keys out of `.env` | Secrets synced to OneDrive or Dropbox, committed to git, or shared with the project folder |
| Keys | Checked with the provider before saving. Never sent back to the browser, logged, or echoed in errors. The page shows "Connected as …" only | Key disclosure through the UI or API |
| Keys | Adding a key is limited to 10 tries per 10 minutes | Guessing through the local API |
| Intake server | Listens on 127.0.0.1 only | Other machines on the network |
| Intake server | Refuses any request not addressed to `localhost`, `127.0.0.1` or `[::1]` (Host check) | DNS rebinding: a website pointing its domain at 127.0.0.1 to read your transcripts |
| Intake server | Refuses browser requests marked cross-site or same-site (`Sec-Fetch-Site`), and any Origin other than the app's | Other sites using your browser to read data or burn Fireflies or Groq quota |
| Intake server | State changes need JSON and the app's origin; bodies capped at 700 KB; agent runs limited to 20 per 10 minutes; ids and paging validated | CSRF, oversized requests, quota abuse |
| Intake server | `nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `no-store`, `no-referrer` on every response | Cross-origin reads of responses, caching of transcripts |
| App pages | Content-Security-Policy: scripts only from the app, no plugins, no framing, network only to the app; plus `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, Permissions-Policy | Injected scripts, clickjacking, data leaving to unknown hosts |
| App pages | React escapes all text; no raw HTML anywhere; links only http(s), checked when added and again when shown | XSS, `javascript:` links |
| Uploads | Files over 30 MB refused. PDFs opened with script evaluation, XFA forms and fetching turned off | Malicious PDFs (CVE-2024-4367 class), freezing the tab |
| AI agent | The transcript is data, never instructions. The model's output is validated against the schema. Stage moves, overwrites, new deals and anything said by our own team wait for a person. Everything applied can be undone | Prompt injection through a transcript changing the pipeline |
| Privacy | Emails, phone numbers and personal or health matters are removed from what the agent writes | Sensitive data landing in deals |
| Team mode | Supabase Row Level Security on every table; invite-only sign-up; the publishable key in the browser is public by design and grants nothing without a signed-in, invited account; only `*.supabase.co` allowed by the page policy | Members changing others' deals or promoting themselves, strangers joining, data leaving to other hosts |
| Dependencies | Vite 6.4.6; `npm audit` reports 0 vulnerabilities (Nov 2026). Vite's own host and CORS checks protect the dev and preview servers | Known dev-server holes (path traversal, editor-launch hash leak on Windows) |

## Still open: read before sharing the app

1. **Rotate both API keys.** Before this change, the Groq key sat in `.env` and the Fireflies key in `server/.fireflies-key`, both inside the OneDrive folder. OneDrive keeps old versions in the cloud. Create new keys at Groq and Fireflies, add them in Call intake → Sources, and revoke the old ones.
2. **Roles are a real boundary only in team mode.** In team mode, the database enforces them (Row Level Security, see DECISIONS → Team mode); verify with `scripts/verify-team.mjs`. In local mode, Owner, Admin and Member are a demo: anyone at this computer can switch the signed-in person.
3. **Browser storage is not encrypted.** Deals and transcripts sit in this browser profile in plain text. Anyone with access to the Windows account can read them. Use a locked Windows account, and full-disk encryption (BitLocker).
4. **Transcripts go to Groq** when a call is read. Check Groq's data terms for your plan, and tell clients their calls may be processed by an AI service.
5. **Any program running on this computer can call the intake server.** That is the normal trust boundary for a local tool; it is not designed for shared or untrusted machines.
