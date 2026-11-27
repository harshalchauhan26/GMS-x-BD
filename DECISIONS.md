# Decisions

Choices made where the spec (§13 "Known gaps") or the brief was silent, or where this build differs. Grouped by area. Each is meant to be easy to reverse.

## Visual language

- **Accent themes.** Vermilion is measured. Indigo, Emerald, Saffron, Plum and Teal are derived from the palette hues (darker fill and text, light wash), as the spec suggests.
- **Thread mark.** The spec describes a stylised "T" glyph without drawing it; the mark is an invented T-with-a-hook in the accent colour.
- **Priority chips.** Select options with a colour render as a tinted pill (14% mix of the option colour). P2 matches the spec; P1, P3 and P4 are extrapolated. Controlled per field with `display: 'tint' | 'dot'`.
- **No dark mode** (none observed in the original).
- **Netlify badge, real names and company data** are not copied.

## Config and data model

- **`ref` field type** was added to the brief's list so a deal can link to a target.
- **`schema.metrics`** names which fields drive totals, forecast and card colours (value, probability, colour) so nothing is hard-coded to "Deal value".
- **Schema is per workspace**, merged with defaults on load (new defaults appear, edits win). A repair step re-adds a missing entity or a pipeline-less entity so a bad stored schema cannot blank the UI.
- **Segment is a select field** (with colours), not a separate table, so it is renamed, extended and reordered like any field.
- **Segment is hidden on lines by default.** Group headers, card subtitles and edge colours already show it. The Show menu turns it on.
- **Currency symbol** is a label (`fmt.currency`, default ₹), not a field setting.

## Indent view and keyboard

- Titles are single-line inputs, so long titles scroll instead of wrapping.
- `Enter` inserts the new sibling directly below the line even when it has expanded children.
- **Move shortcut.** The spec's `Ctrl+Cmd+↑/↓` is accepted, and `Ctrl+Alt+↑/↓` is added because Windows has no Cmd.
- `Tab` is refused when it would push a subtree below the deepest level (sub-action), and on the first line of a group. `Backspace` on an empty line only deletes a line with no children.
- With a Sort other than Manual, move shortcuts still act on manual order, so nothing visibly moves.
- A line's entity type, pipeline and stage always follow its depth. Indenting a deal turns it into an action, outdenting turns it back.

## Board, List, drag and drop

- **Board columns are always stages.** Group by applies to Indent and List only. Card colour comes from `metrics.color`, independent of Group by.
- **The Actions board has no "Add" row** (an action needs a parent). Creating one is in the Create menu.
- **Drag zones.** Top quarter of a row = before, bottom quarter = after, middle = inside (becomes a child). Cycles and over-deep moves are refused. Board and List reorder only among lines with the same parent.
- **No keyboard alternative to dragging a card between columns on the board itself.** The stage can be changed from the card's page or the bulk bar, and the outline has the keyboard model.
- **Indent board** (columns by category with nested children, spec §4.5) is not built; the Board|List toggle is disabled in Indent.

## Group, sort, filter, show, levels, saved views

- Group by options are built from the schema: select, person, reference and date fields (date groups into Overdue, This week, This month, Later) plus Stage and Type.
- **Filter semantics.** A line is shown when it, or any line under it, matches, so a matching action keeps its deal visible. Children that do not match are hidden.
- **Level selector.** None / 1 / 2 / 3 / All collapses every line at that depth or deeper.
- **Saved views** persist layout, container, level, pipeline, group, then-by, sort, filters, show, depth, canvas and flowchart direction. Collapsed state is not saved. A view with unsaved changes shows a dashed border and italic name.
- Saved views and sections are moved with a menu, not by dragging. Deleted views go to Trash.

## Detail surfaces

- A deal opens as a full page; actions open as an inline accordion in the List.
- **Checklists** from the spec are replaced by sub-actions.
- **Files** keep name and size only (no storage back end); the page says so. Only `http(s)` links are accepted.
- **Mentions** are matched by member name in the comment text and recorded on the comment for notifications.

## Inbox, activity, targets

- **Activity is a real log.** Adds, renames, stage changes, owner changes, comments and deletes are recorded by the data store (capped at 500). Seed data includes a short history.
- **Notifications** are derived from activity: assigned to you, or @mentioned. Read state is per browser.
- **Gone quiet** = lines in an `open`-kind stage with no change for over 7 days.
- **Members see a reduced Inbox**: only their own lines, no Everyone toggle, and activity limited to their own changes and lines they own.
- **Target status** (spec gave none): progress is the won deals linked to the target, by value or by count. On track when progress is at least 90% of the share of time elapsed (target created to due date), At risk below that, Achieved at 100%, Not started when nothing is linked or there is no goal amount. A target past its due date counts as fully elapsed.
- The sidebar link is "Targets" (the spec's "Goals", renamed for BD).
- Targets have no "Show" menu; Cards, List, Board, Indent and Flowchart are built.

## Create, outline import, bulk, trash

- **Create dialogs.** Deal and Action forms render every field that applies from the schema (extra fields behind "More fields"). An action created inside an action becomes a sub-action.
- **Paste an outline** accepts indentation, `-`/`*`/numbered bullets, checkboxes, `#` headings, and a plain title followed by bullets at the same indent. Deeper than the schema allows is kept at the deepest level.
- **Map my thoughts** is mocked (`mapThoughts` in `ai.ts`): each sentence becomes a top-level line, the first two get starter sub-lines. You edit the draft before anything is created.
- **Bulk bar** menus are generated from built-in select and person fields. Move offers pipelines for deals and parent deals for actions.
- **Archive is a soft delete with a flag**, listed in Trash as "Archived". Delete and archive take the whole subtree; Trash lists only top-level items; restore brings back exactly what went with it. Only the owner can delete for good.
- **Workspaces are separate datasets.** A new workspace starts empty with the same people.

## Settings and roles

- **Roles.** Owner: everything, and the only role that can grant Owner or delete for good. Admin: edits fields, pipelines, workspace settings and people (not owners). Member: read-only settings. The last owner cannot be demoted or removed.
- **Demo sign-in.** The sidebar user card switches the signed-in member so roles can be tried. Real auth comes with a back end.
- **AI keys** are never stored or shown: the input is masked, the value is discarded, only "a key exists" is kept. Real keys belong server-side.
- **Companies** are app-level records (name, about text for AI prompts); a workspace points at one.
- **No Teams tab.** Removing a person leaves their id on lines they owned.
- **Labels editor** lists every label except the help text rows, and shows at most 80 matches at a time (search narrows).

## Flowchart and canvas

- Nodes have a fixed size (long titles clamp to two lines) and chips are read-only; edit from the page.
- The flowchart is always on the canvas; the Canvas toggle shows on and is disabled there. On first show the canvas opens no smaller than 60% anchored top-left so large charts stay readable. Fit always fits everything.
- Plain wheel pans, `Ctrl`+wheel zooms around the pointer. No pinch-zoom.
- The line popup renders in a portal so a fixed-position popup is not trapped inside the zoomed surface.

## Responsive, accessibility, states

- **Phone/tablet (≤900px)** follows spec §9: the sidebar is a drawer with a scrim (closes on navigation and Esc), the topbar becomes two rows (navigation and Create, then icon actions with search collapsed), the view-control row scrolls sideways, chips wrap under titles, row actions are always visible on touch.
- **Touch targets** grow to about 36–38px on coarse pointers.
- **Keyboard.** Menus open with focus on the first item, Up/Down/Home/End move, Esc closes and returns focus to the button. Dialogs move focus in, trap Tab and return focus to the control that opened them. The sidebar is out of the tab order while hidden. A skip link and one heading per page are present.
- **Reduced motion** is respected.
- **Empty states** exist for every list view (nothing yet, with a Create button; nothing matches, with Clear filters), the flowchart, Inbox, Targets, Trash, comments and attachments.
- **Failure states.** Each view and the dialog layer sit in an error boundary, so one crash does not blank the app and the boundary resets on navigation. A banner appears if the browser refuses to save. Unreadable saved data is copied to `<key>.corrupt` before the app starts fresh, never overwritten silently.

## Call intake

- **Source is Fireflies** (plus manual upload). Uploads accept `.txt`, `.md`, `.vtt`, `.srt`, `.json` and **`.pdf`**. A PDF's text is read in the browser (pdf.js, loaded only when a PDF is uploaded). Otter-style exports are recognised by their layout: title line, date line, speaker headers ("Name 02:19"), wrapped lines rejoined, page headers, footers and keyword blocks dropped, and **one file with several calls becomes several transcripts**. Uploading the same file twice does not import it twice. A scanned (image-only) PDF has no text and is rejected with a clear message. A body line that happens to look like a speaker header ("Meeting is at 4:30") could be misread as one.
- **A model reads the call, never keywords.** The first version used keyword rules; against real call wording it marked a live deal Lost on the phrase "I cancel sale" (an analytics term) and missed "let me get the proposal out to you". Rules are now plain-language instructions to the model (Groq, on the same server as the Fireflies key).
- **Its output is untrusted and validated in the app**: fields, stage keys, options, dates and people must exist in the schema; currency and percent values are coerced; quotes are checked against the transcript (an unfound quote sends the change to review); emails, phone numbers and sentences about personal, family or health matters are removed; actions are de-duplicated against existing ones. The model can add comments and actions, fill fields, and propose stage moves and new deals. It cannot delete, reassign people or touch anything outside the schema.
- **Safety split.** Automatic: summary comment, new actions, filling empty fields. Held for approval: every stage change (Lost always), overwriting a value, an unverifiable quote, a new deal (default). Everything applied is undoable as a run, including approved items.
- **No matching deal** (your question): the default is "propose a new deal and wait". Fireflies also records internal meetings, vendor calls and interviews, and spelling drifts ("Plutch"/"Pluch"), so creating deals automatically would fill the pipeline with junk and duplicates. The agent also judges whether a call is a sales call at all. It is a setting: propose and wait / create straight away / do nothing.
- **Matching** uses the title pattern "Brand x Growify", then contact email and website. Ties and misses are never guessed.
- **Growify side vs client side** comes from an editable team list (Rishab Mehra, Nidhi Basan, Growify Sales). Client commitments become actions marked "waiting on client".
- **Fireflies is connected from the app** (Call intake → Sources).
  - The masked key box sends the key once to the local intake server, which checks it with Fireflies (`user { name }`) before saving it to `server/.fireflies-key` (git-ignored, owner-only permissions).
  - The key is never sent back. The page shows only "Connected as <name>". Disconnect deletes the file.
  - Only our own origins can set or remove the key (JSON + origin check), and 10 tries per 10 minutes slow down guessing.
  - A key in `.env` wins and cannot be changed from the app, so a server set up by hand is not overridden by accident.
- **Keys are managed in the app, for both Fireflies and the AI agent** (Call intake → Sources).
  - "Add a new key" or "Remove this key". A new key is checked with the provider before it is saved: Fireflies `user { name }`; for the agent, the provider's model list, which costs no tokens.
  - Keys are kept on the intake server only (`server/.fireflies-key`, `server/.agent-key`, git-ignored, owner-only) and never shown again.
  - **A key added in the app takes priority over `.env`**; removing it falls back to the `.env` key. (Changed from ".env wins", because the `.env` Groq key could otherwise never be replaced from the app.)
  - A new agent key gets a fresh daily budget, so models marked as out of budget are tried again.
- **Questions tab** (Call intake → Questions):
  - The onboarding questionnaire, editable. Every question is a deal field, so "Add question" creates that field (short text, number, ₹ amount, yes/no, date or link, in a section). The agent looks for its answer from the next call on, and "Still to ask" and the Brand profile include it.
  - "Stop asking" removes the question but keeps the field and any answers already filled in.
  - Each question adds roughly 40 tokens to every agent request.
- **Import and read are separate steps** (Transcripts page):
  1. "Import all from Fireflies" lists the whole account (50 per page) and imports every call not yet in the dashboard, without reading it. It is paced at one call every 2.1 seconds: Fireflies' free API plan allows 30 requests a minute and 500 a day; Pro 60 a minute and 5,000 a day. If Fireflies refuses partway, what came in stays and the message says how far it got.
  2. Read with the agent one by one ("Read with AI"), selected ("Read N selected") or all at once ("Read all waiting"), in sequence, with progress. A read call can be read again.
  - Two independent settings: "Import new Fireflies calls automatically" (checks every 10 minutes while the dashboard is open) and "Read imported calls with the AI agent automatically". Import automatically with reading off gives "everything arrives, I choose what to read".
- **Transcripts page** (sidebar):
  - Lists the Fireflies library 50 at a time ("Load older calls") joined with what is already in the dashboard, plus uploads.
  - Shows date, length (Fireflies gives minutes) and people, with search and filters (all, not imported, in dashboard, uploads).
  - A viewer fetches a call's text without importing it.
  - **Import & read** works per call or in bulk; already-imported calls are skipped.
  - The Fireflies list and length fields follow the public API docs. Tested against a stand-in Fireflies server only (no real key yet).
- **Fireflies and Groq keys stay on the intake server.** The server is narrow (it only runs this one agent task, not a general model proxy), refuses other origins and non-JSON posts, caps request size, rate limits runs and never echoes upstream errors.
- **Privacy:** the full transcript is sent to Groq when a call is read. Say so to anyone whose calls are recorded, and check Groq's data terms for your plan.
- **Config added for the questionnaire** (new fields appear automatically in existing workspaces): need (revamp/fresh), website platform, monthly sales, AOV, ROAS, monthly ad spend, ad platforms, previous agency, marketplaces, Instagram, and a "Waiting on" field for actions. New **default** stages "Pitch done" and "Proposal due" and new default services options only apply to fresh data: add them to an existing workspace in Settings → Fields and pipelines.
- **Existing workspaces are upgraded once, additively** (`src/lib/schema-migrate.ts`, schema version 2): the new stages (Pitch done, Proposal due) are inserted where the defaults put them, new options (services, segments, lead source, lost reasons) are appended and field sections are filled in. Renames, your own stages and fields, and anything you delete are left alone, and a deleted option does not come back after the first run.
- **Deal page and Create group fields by section**, following the onboarding questionnaire (Contact, Website and tech, Sales and revenue, Advertising, Distribution and social, Deal). A section opens by itself once something in it is filled. The sections are editable per field in Settings. The deal page also lists the onboarding questions the latest call read left unanswered ("Still to ask").
- **Agent comments** are authored by whoever owns the session and prefixed "Agent:".
- **Uploaded file contents** are kept as transcript text in browser storage only.
- **A read cannot survive a closed tab.** Reading runs in the page, so closing it mid-read used to leave the call on "Reading…" for ever, with no button to retry. On load, such calls go back to "Waiting" and offer "Read now" (found in the live run).
- **New-deal approvals show every extracted value** before anything is created, because auto-transcripts are noisy. In the real Plutch call, the AOV the model picked was Growify quoting another client's brand.
- **Groq's free tier also caps tokens per day: 200,000 per model.** A one-hour call costs about 40,000 tokens to read, because every part re-sends about 2,300 tokens of fields, questions and rules. So the free tier reads roughly 10–15 calls a day per model. `GROQ_MODEL` is a comma-separated fallback list, `openai/gpt-oss-120b,openai/gpt-oss-20b` by default. When one model's daily cap is hit, the agent moves to the next at once (no backing off, since a daily cap does not clear in a minute) and tries the spent one again after an hour. When every model is spent, the message says so plainly. A paid Groq plan removes both caps.
- **Model: `openai/gpt-oss-120b` on Groq**, falling back to `openai/gpt-oss-20b`. The first default, `llama-3.3-70b-versatile`, is not available to this account. gpt-oss models get `reasoning_effort: low` so their thinking does not eat the answer.
- **Groq free tier = about 8,000 tokens per minute, prompt and `max_tokens` together.** A request that cannot fit in one window is refused for ever, and the measured prompt (system, fields, questions) is already about 2,300 tokens. So calls are read in 8,000-character parts (about 6,800 tokens per request with 2,500 output tokens). Parts are **merged in code**: fields by key (first part that said it), actions de-duplicated by title, stage from the latest part, answered questions and flags as unions. Only the summary goes back to the model, in a small call. An earlier model-written merge sent every part's JSON in one request, which outgrew the window on a one-hour call. and a rate-limited part backs off exponentially (1.5s to 48s, about 95s in all) instead of failing. Groq's own `retry-after` was too short: in a real run, four retries on it failed a call. A one-hour call therefore takes about 3–4 minutes to read. A paid tier makes it seconds.
- **Each onboarding question lives on the field its answer fills** (`FieldDef.question`, editable in Settings → Fields). The first version kept the 25 questions as a separate list, and 12 of them had no field at all: brand age, manufacturing, SKUs, launches per year, best sellers, who manages the website, payment gateway, reference sites, ads before, in-house team, social and sales-query owners, MBOs, influencers. Their answers could only end up in the summary. Fourteen fields were added, so every question has a home. The agent gets each field's question as its extraction instruction.
- **Still to ask = question-fields that are empty**, computed live, never the model's say-so. Asked which questions were unanswered, the model copied back nearly the whole list, including questions whose answers it had just extracted. The deal page, the run's list and the discovery % in Insights all use the same rule, so they update when someone fills a field by hand.
- The questionnaire's "monthly, quarterly and yearly sales" maps to a yearly-sales field; monthly D2C sales keeps its own field. "Running ads now, where and how much" is two fields: platforms and spend.
- The model's `contact` becomes the contact-name field (never a name from the team list).

### Extraction guide (the prompt) and the guards behind it

Each rule answers a mistake seen on the real calls. The prompt (`server/agent.mjs`, `systemPrompt`) is the first line of defence; the guards in `src/lib/intake/agent.ts` hold whatever the model gets wrong anyway.

| Mistake seen | Prompt rule | Guard in code |
|---|---|---|
| Plutch AOV ₹80,000 was Rishab quoting another client's brand | Attribution: only the client's own facts; never case studies, other brands, examples, hypotheticals, targets, projections | The speaker of each field's quote is looked up in the transcript. On a new deal, a value a Growify person said is left out and listed for the approver ("said by Rishab Mehra"); on an existing deal it is held for review |
| Monthly sales ₹1.25Cr / 60L / 54L across reads (then, target, now) | Use the CURRENT figure; if unclear, leave it out and flag "conflicting figures" | Across the parts of a long call, a number that differs between parts is dropped and flagged, not picked |
| Contact "Designs Pluch" (the brand's Zoom account) | Contact is a person as addressed in the call; never a label, device, account or the brand | Speaker labels, devices, accounts, brand-name lookalikes and team members are rejected as contacts |
| "3-month SEO pilot" marked as waiting on the client | "who" is whoever does the work: Growify does services, the client gives inputs | none (judgement) |
| A website for a domain not bought yet | Website only if live now; a planned domain goes in an action | none |
| Services = everything in Growify's pitch | Only services the client asked for | none |
| Garbled Hinglish ("Creek" = crore), wrong speaker labels | Interpret known mishearings; decide sides from what people say; leave a garbled number out | none |

A quote is attributed to Growify only when every line it appears in is a Growify line and it is at least 15 characters long, so a bare name or a phrase the client also said never causes a false hold.

Measured on the real calls, 11 of 11 trap checks pass:
- AOV is not taken from the other brand.
- Monthly sales is never the target; it is flagged as conflicting.
- The contact is "Japreet", not the account name.
- No website is filled in for an unbought domain; the platform is right.

The first strict version made the model too cautious (Shehla: 2 of 27 answered; Plutch wrongly "no website"). The guide now says a brand selling through its own site has a website even if it is messy, counts services the client showed interest in, and sets the expectation that a sales call answers 8 to 15 fields. Running on the weaker fallback model (gpt-oss-20b), the guard still caught the other brand's AOV the model tried to use.

The model also runs a five-point self-check before answering. Multi-select values are unioned across parts. The fuller prompt costs about 1,500 more tokens per part, so parts are now 6,000 characters with a 2,000-token answer: about 7,200 tokens per request against Groq's 8,000 a minute. Known limit: a Growify person reading back the client's own data is also left out for new deals (shown to the approver to add by hand), because the speaker check cannot tell a read-back from an example.

## Deal page

- A deal page opens on a **Brand profile** with four parts:
  - the four headline numbers (monthly sales, AOV, ROAS, ad spend), or "Not asked yet";
  - the filled-in answers only, grouped in questionnaire order;
  - the latest call's summary as bullets with its flags;
  - a discovery meter with "Still to ask".
- The editable rows fold into "All fields", closed by default.
- Agent comments show as "Agent", not as the signed-in person, and call summaries render as a card with bullets.

## Insights (the BI layer)

- **Flow:** sources (Fireflies, upload) → transcripts → agent read (extract) → validation and review (the safety split above) → deals in the pipeline (load) → **Insights** (report). Each step's count is shown at the top of the page, and anything waiting for approval links back to Call intake: a new client only reaches Insights once approved.
- **Scope:** "Clients from calls" (deals at least one non-undone run is linked to) or "All deals".
- **Figures** are computed from the data, never stored: clients, open pipeline value (`metrics.value` on deals in non-won/lost stages), discovery completeness (filled share of deal fields that sit under a questionnaire section), our open actions vs waiting on client (by the "Waiting on" field), overdue (open actions past due), clients by stage, and a breakdown by any select or multiselect deal field (services by default).
- The client table shows the extracted values (segment, platform, monthly sales, ad spend, services) plus the latest call's flags; a column is skipped if its field was deleted.
- **Real client data is not in seed code.** It enters only through the intake flow in each browser.
- **Remove sample data** (Workspace settings, owner only, permanent) deletes exactly the placeholder lines from `seed.ts`, which have fixed ids, plus anything added under them and their comments and activity. Real lines get random ids, so deals from calls are never touched. People are kept, because actions are assigned to them.
- **Client journey** (Insights) shows one card per client:
  - the deal's pipeline as a track (stages behind, current, ahead; Lost appears only when the deal is lost, and a lost deal never shows Won as passed);
  - a dated timeline: each call, added to the pipeline, stage moves from the activity log;
  - our next action (earliest due) and what we are waiting on from the client.
- Known limits:
  - Stages before the current one are drawn as passed even when the deal jumped straight to it.
  - "Added to pipeline" is the approval date, so a call from 2025 approved today reads as added today.

## Not verified

- Drag and drop inside a zoomed canvas, and touch gestures, were not tried in a browser.
- The Windows `Ctrl+Alt` move shortcut and `Ctrl+Cmd` were covered by the logic check, not by real key events.
- Screen-reader behaviour was checked structurally (names, roles, focus), not with a screen reader.
- Only Chrome was used.
- Fireflies was tested against a stand-in server only (no key yet). Groq was run for real on three real calls from an Otter PDF export (one hour, 33 minutes and 32 minutes long): all three were split, matched to "no deal", and proposed as new deals with summary, services, platform, numbers, actions split ours vs client, and flags. How well the model follows custom rules beyond these is not measured.


## Team mode (multi-user, Supabase)

- **Choices made with the user:**
  - Supabase as the backend.
  - One company with teams.
  - Everyone sees everything but edits only their own (admins and owners edit anything).
  - Email and password sign-in.
- **Enforced by the database, not just the app.** `supabase/schema.sql` turns on Row Level Security:
  - Reading: everyone in the company, except other people's saved views and sections.
  - Adding: members add their own deals, comments, attachments, activity and views; transcripts, agent runs, rules, settings and workspaces are admin-only.
  - Changing: admins anything; members deals they own or created, and their own comments and views.
  - Deleting: admins; members only their own comments, attachments and views (deals are trashed, which is a change, not a delete).
  - Triggers keep a row's creator and company fixed, stop members promoting themselves, let only an owner hand out or remove Owner, and keep the last owner.
- **Invite-only.** The first account becomes the owner. After that, an account gets a profile only if an admin invited its email. An account without a profile gets nothing from any rule.
- **The app applies the same rules** (`lib/access.ts`). Every deal edit passes one guard in the data store and is refused with a message, whichever screen it came from. The sync sends only rows the person may write: someone else's deal renumbered by a drag is kept on screen only, not sent and rejected.
- **One table of records** (`org, workspace, kind, id` → JSON). The sync compares each row with what the database last held and sends inserts, updates and deletes, batched every 300 ms. Live updates come back over Supabase Realtime, which follows the same read rules. Our own write echoing back is recognised and not re-applied, so a faster local edit is never undone.
- Each save only considers deletions within its own kinds (data, settings, workspace list).
- **Conflicts:** the last write to a row wins. Two people editing the same deal at the same moment: the later save stands.
- **Local mode is unchanged** and stays the default. The demo sign-in (switching people in the sidebar) exists only there. In local mode the same edit rule applies to the demo people.
- **The AI agent and Fireflies still run on one computer** (the intake server). Calls read there land in the team project like any edit, so everyone sees them. Moving the agent server-side (Supabase Edge Functions) is the next step if several people need to read calls.
- **Verified against the real project (Nov 2026):** `scripts/setup-db.mjs` applies the schema and runs 33 rule checks as simulated people (signed out, member, admin, owner, uninvited, another company) inside a transaction that is rolled back. All 33 pass. `scripts/verify-team.mjs` repeats the key ones with real accounts.
- **Found by those checks:** newer Supabase projects grant signed-in users no table access by default, so the app would have been refused everything. The schema now grants table access explicitly; Row Level Security still decides which rows. The data layer is also tested against a fake client (`lib/cloud.check.ts`).

## Claude as a second AI provider

- Claude runs alongside Groq, at the user's request: `server/claude.mjs` uses Anthropic's official SDK, and `server/agent.mjs` keeps Groq unchanged and dispatches to the chosen provider. The choice and each key are kept in the key store.
- **Model `claude-opus-5-5`, effort `medium`** (set explicitly; Opus 5.5's thinking is always on).
  - Structured output with the agent's JSON schema, so the reply always parses.
  - Server-side refusal fallback on (`fallbacks: "default"`).
  - A refusal or a cut-off answer is reported plainly.
- **The whole call in one request:** Claude's 1M-token context needs no splitting, so the instructions are sent once.
- Settings use app-specific names (`BD_CLAUDE_EFFORT`, `BD_CLAUDE_MODEL`, `BD_CLAUDE_API_KEY`). Found in testing: tools such as Claude Code set their own `CLAUDE_*` variables, and `CLAUDE_EFFORT` silently changed the effort.
- The current SDK sends the key as a Bearer token with API version 2026-10-21.
- Tested against a stand-in Anthropic API (request shape, refusal, cut-off, key check, provider switch); not yet against Anthropic with a real key.

## Reaching Supabase where it is blocked

- **Found during setup:** this network resets every TLS connection to `*.supabase.co`, India's February 2026 blocking order. `supabase.com` and the database pooler still work. A browser on such a network cannot use the project directly.
- **Fix:** our own Cloudflare Worker (`cloudflare/supabase-proxy.js`) on a free `workers.dev` address.
  - It relays only `/auth`, `/rest`, `/realtime` and `/storage` (v1), including the WebSocket for live updates, to this one project. Nothing else.
  - It adds no keys: the browser sends the same publishable key and sign-in token it would send to Supabase.
  - A third-party relay would see sign-in tokens and data, so we run our own.
- The app accepts a `*.supabase.co` or `<name>.<account>.workers.dev` address, and the page's security policy allows exactly those two.
- **Sign-up and reset use emailed codes** (`verifyOtp`), because Supabase's email links point at the blocked domain. The email templates must show `{{ .Token }}`.
- **Email delivery:** Supabase's built-in email reaches only the project team's own addresses.
  - For teammates, use your own SMTP, or turn email confirmation off.
  - With confirmation off, sign-up is still invite-only. The remaining risk is someone who learns an invited address claiming it first. The invite is then used up, so the real person cannot join and an admin notices.
