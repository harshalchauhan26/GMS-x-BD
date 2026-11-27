# BD Dashboard

The business-development dashboard for Growify Digital, built to the visual and interaction model of **Threads** (see [docs/threads-ui-design-spec.md](docs/threads-ui-design-spec.md)). Everything domain-specific (what a "Deal" is called, its stages, its fields) is configuration, not code.

```
npm i
npm run dev        # http://localhost:5173
npm run build      # type-checks, then builds to dist/
npm run check      # runs the logic checks (see below)
```

All data is placeholder data, stored in your browser's `localStorage`. Nothing leaves the page.

## What is where

| Folder | What |
|---|---|
| `src/config/` | `schema.ts` (labels, themes, defaults) and `model.ts` (the types and the default fields, pipelines, entities). **The single source of truth.** |
| `src/data/` | `store.ts` (Zustand store, one `lines` table), `repo.ts` (storage boundary), `workspaces.ts`, `seed.ts` |
| `src/store/ui.ts` | View state: layout, group, sort, filters, show, depth, canvas. This is what a saved view persists. |
| `server/` | `proxy.mjs`: the intake server that holds the Fireflies key |
| `src/lib/intake/` | Call intake: `parse` (file formats), `fireflies` (client), `agent` (the agent seam), `process` (apply, undo, sync), `rules` |
| `src/lib/` | Pure logic: `tree`, `view` (group/sort/filter), `outline-keys` (keyboard model), `dnd`, `parse-outline`, `flow-layout`, `schema-edit`, `targets`, `roles`, `ai` (stub) |
| `src/components/` | `shell`, `lines`, `chips`, `menus`, `modals`, `settings`, `detail`, `views` |
| `src/pages/` | `Roadmap`, `Inbox`, `Targets` |
| `src/styles/` | `tokens.css` is the spec's CSS variables, verbatim. The rest is plain CSS, no framework. |

## Renaming things, adding fields, pipelines and stages

You never need to touch a component. There are two ways, and they edit the same schema.

### In the app: Workspace settings → Fields and pipelines

Open the gear in the sidebar (or the workspace menu). Admins and owners can edit; members see it read-only.

- **Names**: rename Deal, Action, Sub-action and Target (singular and plural).
- **Fields**: add a field of any type (text, long text, number, currency, percent, date, select, multiselect, person, tags, URL, checkbox, link), choose which entities it applies to, whether it shows on each line, hide it, reorder it. Select fields get an options editor with colours.
- **Pipelines**: create, duplicate, rename, delete. Add, rename, reorder and recolour stages, and set each stage's *kind*:
  `backlog` and `open` count as open, `won` and `lost` count as done, `blocked` feeds the Inbox "Blocked" group.
- **Totals**: which fields drive column totals, the forecast and card colours.
- **Labels**: every word in the app (menu items, tabs, empty states, tooltips). Clear one to restore the default.

Changes apply live everywhere and are saved per workspace.

### In code: `src/config/model.ts` and `src/config/schema.ts`

```ts
// model.ts: add a field once, it appears on cards, lines, filters, group-by, "Show on each line" and the detail page
{ key: 'leadScore', label: 'Lead score', type: 'number', showOnLine: true, appliesTo: ['deal'] },

// model.ts: a pipeline
{ key: 'events', label: 'Events', entity: 'deal', stages: [
  { key: 'planned', label: 'Planned', color: '#3F56C8', kind: 'open' },
  { key: 'done',    label: 'Done',    color: '#1E7656', kind: 'won'  } ] },

// schema.ts: any visible string
'nav.targets': 'Targets',
```

Rules that keep data safe:

- Data is keyed by `key`, never by label. Renaming a label, field, stage or pipeline cannot detach stored data.
- A stored schema is merged with the defaults on load: new default fields and labels appear, your edits win.
- A stage or pipeline cannot be deleted while lines still use it, and the last pipeline of each kind stays.
- Built-in fields can be hidden but not deleted.

If you change defaults in code and want a clean slate, clear this site's local storage (`bd.*` keys).

## Using it

- **Views**: Standard (Board | List), Indent (the outline you type into), Flowchart. Any of them can sit on the pan/zoom Canvas.
- **Keyboard (Indent)**: `Enter` new line below · `Tab` / `Shift+Tab` in / out · `Ctrl+Enter` done · `Backspace` on an empty line deletes it · `Esc` stops editing · `Ctrl+Cmd+↑/↓` (Windows: `Ctrl+Alt+↑/↓`) moves a line. The `?` button lists them all.
- **Create** has typed entries for Deal, Action, Segment, Target, Outline (paste indented text or markdown), Thoughts (free text to a draft outline) and Workspace.
- **Roles**: Owner does everything. Admin edits settings and people and sees everyone's changes. Member works in the roadmap with read-only settings. Only the owner can delete from Trash for good. The sidebar user card has a demo "Sign in as" switcher so you can try each role.
- **Workspaces** are separate datasets (own schema, lines, saved views, activity).

## Call intake: Fireflies in, an agent reads the call, deals update

Sidebar → **Call intake**. One small server (`server/proxy.mjs`) holds both secret keys, so neither reaches the browser:

```
copy .env.example .env      # FIREFLIES_API_KEY=...   GROQ_API_KEY=...   (GROQ_MODEL optional)
npm run proxy               # http://127.0.0.1:8787, in a second terminal next to npm run dev
```

1. **Fireflies**: connect it in the app: **Call intake → Sources**, paste your API key (Fireflies → Integrations → Fireflies API), **Connect**. The key is checked with Fireflies, then kept on the intake server only (`server/.fireflies-key`, git-ignored), never in the browser; **Disconnect** removes it. A key in `.env` still works and takes priority. Then **Sync now** imports new calls (never the same call twice), or open the **Transcripts** page (sidebar) to see every call in your Fireflies account (date, length, people, whether it is already in the dashboard), view any call's text, and **Import & read** the ones you choose. Uploading `.txt`, `.md`, `.vtt`, `.srt`, `.json` or **`.pdf`** works too (a PDF export with several calls becomes several transcripts).
2. **The agent** (Groq) reads each transcript with your **rules**, the deal's current fields and stages, the Growify team list and the onboarding questions. It returns JSON, and the app **validates every part of it** before acting: unknown fields, stages, options, dates and people are dropped, quotes are checked against the transcript, emails and phone numbers are scrubbed and personal or health matters are removed.
3. **What happens next depends on risk.**
   - Applied straight away, tagged "Agent" in Activity and undoable as a whole: the call summary comment, new actions (Growify commitments owned by the speaker, client commitments marked "waiting on client"), and filling fields that are empty.
   - **Held for your approval**: any stage change (Lost always), overwriting a field that already has a value, anything whose quote is not in the transcript, and a new deal when the call matches none.
**Keys:**
- Both keys can be added, replaced or removed in **Call intake → Sources**. Each is checked with its provider first and kept on the intake server only.
- A key added in the app takes priority over `.env`.

**Transcripts page:**
- **Import all from Fireflies** brings every call in without reading it (paced for Fireflies' rate limit).
- Then read calls with **Read with AI**, **Read N selected** or **Read all waiting**.
- Optional settings: import new calls automatically, and read them automatically.

**Questions:** **Call intake → Questions** lists what the agent looks for. **Add question** makes the agent look for a new one from the next call.

4. **The onboarding questionnaire is part of the schema.** Every deal field that answers a question carries that question (Settings → Fields → Question): 27 in all, grouped as Brand, Website and tech, Sales and revenue, Advertising, Team, and Distribution and social. The agent fills each field from the client's answer. A deal's **Still to ask** lists the questions whose field is still empty, live. The run also lists short flags (comparing agencies, ad-account problems...).

**Rules** are plain-language conditions you edit on the Rules tab, together with the Growify team list, the onboarding questions and what to do when a call matches no deal (propose and wait, create straight away, or do nothing).

The deal is found from the call title ("Brand x Growify", tolerant of small spelling slips), then contact email and website. Two equal matches or none never guess.

The default model is `openai/gpt-oss-120b`, with `openai/gpt-oss-20b` as fallback: `GROQ_MODEL` takes a comma-separated list. Groq's free tier allows 200,000 tokens per model per day, which is about 10–15 one-hour calls, and the agent switches models when one is used up. Long calls are read in parts of about 8,000 characters, so each request (about 6,800 tokens with the answer) fits Groq's free-tier limit of 8,000 tokens per minute. The parts are merged in code, and only the summary is rewritten by the model. Rate-limited parts wait instead of failing, so a one-hour call takes about 8–9 minutes on the free tier and seconds on a paid one. The agent server allows 20 runs per 10 minutes and refuses requests from other sites.

## Insights: calls → clients → numbers

Sidebar → **Insights** is the reporting end of the flow:

```
Fireflies / upload → transcripts → agent read → validate and approve → deals → Insights
```

1. Upload the transcript PDF (or sync Fireflies) in Call intake. Each call is read on its own.
2. On the Transcripts tab, **approve** each "New deal" the agent proposes. Its fields, summary and actions come with it.
3. **Insights** then shows:
   - each step's count, with anything still waiting for review;
   - the headline figures: clients, open pipeline, discovery completeness, our open actions vs waiting on client, overdue;
   - clients by stage, and a breakdown by any select field (services by default);
   - a client table with the extracted values and each client's latest flags.

   Switch to "All deals" to include deals that never had a call.

## Stubs (UI is complete, back end is not)

- **AI**: "Do with AI", "Map my thoughts" and "Paste from Claude" go through `src/lib/ai.ts`, which returns mocked text. Replace the function bodies with a real call; the signatures stay. API key inputs are masked and the value is thrown away: keys belong on a server.
- **Storage**: `src/data/repo.ts` is the only code that touches `localStorage`. Implement the same four methods against Supabase (or anything) and nothing else changes.
- **Auth**: the signed-in user is a local setting for now.
- **Files**: uploads keep the name and size only.

## Checks

`npm run check` runs the logic checks in `src/lib/*.check.ts`, each in its own process: keyboard model, drag and drop rules, group/sort/filter/depth, outline parser and imports, trash and purge rules, target status, schema edits, role rules, flowchart layout. They don't need a browser. `npm run build` type-checks the whole app.

## Where decisions are recorded

Anything the spec did not cover, or where this build differs from it, is listed in [DECISIONS.md](DECISIONS.md).


## Team mode: everyone signs in, sees live updates, edits only what is theirs

Without setup the app runs in **local mode**: data lives in this browser. **Team mode** puts the company's data in Supabase.

- **Seeing and changing:** everyone signs in with email and password, and sees every deal. Only admins and owners, or a deal's owner or creator, can change it.
- **Saved views** are private to each person.
- **Live updates:** changes appear for everyone as they happen.

Setup (once):
1. Create a free project at supabase.com.
2. Apply `supabase/schema.sql`: paste it into Supabase's **SQL Editor** and click Run. Or put the Session pooler connection string in `%LOCALAPPDATA%d-dashboard\db-url` and run `node scripts/setup-db.mjs`, which also proves the security rules; delete the file afterwards.
3. In the app, open **Workspace settings → Team sync**. Paste the project URL and the **publishable (anon)** key, then click Connect. Never paste the service_role key.
4. Create your account on the sign-in page. **The first account becomes the owner.** Confirm the email if Supabase asks.
5. Owner only, once: **Workspace settings → Team sync → Copy this browser's data to the team.**
6. Invite people in **Settings → Members and access**: email, role and team. They create their account with that email; nobody else can join.

**If your ISP blocks `supabase.co`** (India, Feb 2026 order: Jio, Airtel, ACT and others):
- **Relay:** deploy `cloudflare/supabase-proxy.js` as a Cloudflare Worker (free) and use its `https://<name>.<account>.workers.dev` address as the project URL. It relays only Supabase's APIs and holds no secrets.
- **Emails:** Supabase's emails link to `supabase.co`, so the app confirms sign-ups and password resets with the **6-digit code** from the email. In Supabase → Authentication → Emails, make the "Confirm signup" and "Reset password" templates show `{{ .Token }}`.
- **Teammates' email:** Supabase's built-in email only reaches your Supabase team's own addresses, a few per hour. For teammates, add your own SMTP (Authentication → SMTP), or turn off "Confirm email": sign-up stays invite-only either way.

Check the database rules with real accounts: `node scripts/verify-team.mjs` (see its header for the environment variables).

## AI agent: Groq or Claude

Call intake → Sources → **AI agent**: choose **Claude (Anthropic)** or **Groq**. Each has its own key box; keys are checked with the provider (no tokens used) and kept on the intake server only.

- **Claude:** `claude-opus-5-5`.
  - The whole call goes in one request (1M-token context) and comes back as structured JSON.
  - Refusal fallback is on.
  - Effort is `medium`; change it with `BD_CLAUDE_EFFORT`.
  - Billed per token by Anthropic, roughly $0.10–0.30 per one-hour call.
- **Groq:** as before (free tier limits apply).
