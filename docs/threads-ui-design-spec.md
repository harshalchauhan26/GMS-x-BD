# Threads — UI/UX Design Spec & Clone Reference

> **How to use this file:** Drop it into a Claude project as knowledge/memory. It describes the internal roadmap tracker **"threads"** (tagline *"Weave yourself."*, hosted at `thread-manage.netlify.app`) in enough detail to rebuild it pixel-faithfully. Values marked **[measured]** were read from the live app's computed styles; values marked **[observed]** were read from screenshots; **[inferred]** means a reasoned guess. When building the clone, treat measured values as source of truth, and ask before inventing anything not covered here.
>
> **Instruction to Claude when this file is loaded:** Replicate the visual language, information architecture, interaction model and copy tone described below. Do not add generic SaaS styling (no blue primary buttons, no Inter, no pure-white backgrounds, no heavy shadows). The look is warm paper, thin hairlines, vermilion accent, serif display headings, monospace micro-labels.

---

## 1. Product summary

Threads is a hierarchical roadmap / work tracker for a small agency (Growify Digital). It is "outline-first": work is a tree you can type into, collapse, drag, and re-view as list, board, canvas, or flowchart. It adds goals, an inbox/activity feed, comments, attachments, links to AI chats/artifacts, and a "Do with AI" action per item.

**Core hierarchy**

```
Company  (e.g. Growify Digital)
 └─ Workspace  (e.g. GR - Tools)        ← a workspace can belong to several companies; one is MAIN
     └─ Category   (optional, toggleable; coloured group, e.g. Stitch, Roasify, Craftify)
         └─ Milestone   (the main unit; has status, priority, owner, due date, progress, tags)
             └─ Task    (child of milestone; status, priority, assignee, due date, checklist)
                 └─ Subtask  (child of task)
Goal  (company-level; milestones link to goals)
```

- Rows are called **"lines"** in the UI copy; milestones/tasks/subtasks share one line component at different depth levels (`lv0`, `lv1`, `lv2`…).
- Progress is shown as `done/total` of child lines with a small pie/ring (e.g. `0/1`, `7/7`, `4/6`).
- Done items render **struck-through and muted**.
- Terminology: *Milestone*, *Task*, *Category*, *Goal*, *Workspace*, *Company*, *Line*, *Thread* (the user's personal accent colour is "Your thread").

---

## 2. Design tokens

### 2.1 Fonts [measured]

| Role | Family | Notes |
|---|---|---|
| UI / body | `'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif` | Weights 400/500/600 |
| Mono (micro-labels, counts, section captions) | `'IBM Plex Mono', ui-monospace, Menlo, monospace` | 400/500 |
| Display (page titles, greeting, modal titles, logo wordmark) | `'Fraunces', Georgia, serif` | 500 (600 for some) |

Base body size **13.5px**. Other sizes seen: 9.5 (mono caption), 11.5 (mono progress), 12.5 (toolbar buttons), 12.8 (sidebar links), 13 (pills/create), 20 (wordmark), 24 (h2 / modal title, letter-spacing -0.36px), large greeting ~28–32 **[observed]**.

### 2.2 CSS custom properties [measured — copy as-is]

```css
:root{
  /* surfaces */
  --paper:#F6F2EA;          /* page background (body) */
  --paper-raised:#FFFDF8;   /* cards, rows, inputs, menus */
  --paper-sunk:#EDE7DC;     /* sidebar, board columns */
  --bg:#FFFDF8; --bg-2:#F2EDE4; --bg-3:#EDE7DC;
  --hover:#F4EFE6;

  /* ink */
  --ink:#1C1A17; --fg:#1C1A17; --fg-2:#3D3832;
  --muted:#6F685D; --faint:#A39A8C;

  /* lines */
  --line:#E2DACC;           /* hairlines inside containers */
  --line-2:#D3C9B8;         /* control borders (buttons, inputs) */
  --control-border:#948B7D; /* focus/strong control border */

  /* brand / accent ("thread") — user-switchable */
  --thread:#D9502B;         /* vermilion, decorative (dots, left-edge, inset bar) */
  --thread-fill:#B23F1E;    /* filled buttons (Create) */
  --thread-text:#B23F1E;    /* accent text (Save view, active sidebar item) */
  --thread-wash:#FBE7DF;    /* tinted bg (active saved view) */
  --on-thread-fill:#FFFFFF;
  --acc:var(--thread-text); --acc-bg:var(--thread-wash);

  /* semantic pairs: -d dot, -fg text, -bg tint */
  --green-d:#1E7656; --green-fg:#1E6B4F; --green-bg:#E2F0E8;
  --amber-d:#C98A12; --amber-fg:#80530A; --amber-bg:#F8EDD6;
  --blue-d:#3F56C8;  --blue-fg:#3245A8;  --blue-bg:#E8EBF8;
  --violet-d:#8A3E86;--violet-fg:#7A3576;--violet-bg:#F3E6F2;
  --red-d:#D9502B;   --red-fg:#A3361A;   --red-bg:#FBE4DD;
  --gray-d:#A39A8C;  --gray-fg:#5A544B;  --gray-bg:#EFEAE1;

  /* priority */
  --p1:#B23F1E; --p2:#C98A12; --p3:#3F56C8; --p4:#8A8275;

  /* nesting-level tints (lines at depth 1/2/3) */
  --lv1:#1E7656; --lv1-fg:#1E6B4F; --lv1-bg:rgba(30,118,86,.07);  --lv1-bg2:rgba(30,118,86,.12);  --lv1-bd:rgba(30,118,86,.25);
  --lv2:#C98A12; --lv2-fg:#80530A; --lv2-bg:rgba(201,138,18,.09); --lv2-bg2:rgba(201,138,18,.15); --lv2-bd:rgba(201,138,18,.3);
  --lv3:#8A3E86; --lv3-fg:#7A3576; --lv3-bg:rgba(138,62,134,.07); --lv3-bg2:rgba(138,62,134,.13); --lv3-bd:rgba(138,62,134,.26);

  /* shape & elevation */
  --r:8px;
  --shadow:0 1px 2px rgba(28,26,23,.05);
  --shadow-pop:0 0 0 1px rgba(28,26,23,.06),0 8px 24px rgba(28,26,23,.08),0 24px 56px rgba(28,26,23,.10);

  --f:'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',sans-serif;
  --f-display:'Fraunces',Georgia,serif;
  --f-mono:'IBM Plex Mono',ui-monospace,Menlo,monospace;
}
body{background:var(--paper);color:var(--ink);font:13.5px/1.4 var(--f)}
```

### 2.3 "Your thread" accent theme picker [observed]
Sidebar footer item "Your thread · Vermilion" opens a popover titled **YOUR THREAD** with six swatches (check mark on the active): **Vermilion** (default `#D9502B`/`#B23F1E`), **Indigo**, **Emerald**, **Saffron**, **Plum**, **Teal**. Selecting one re-points `--thread`, `--thread-fill`, `--thread-text`, `--thread-wash`. Hex values for the non-default five were **not** captured — **[inferred]**: derive them from existing palette hues (indigo `#3F56C8`, emerald `#1E7656`, saffron `#C98A12`, plum `#8A3E86`, teal ≈ `#1F7F86`), each with a darker fill/text and a ~10% wash.

### 2.4 Category colours [observed]
Each category has a colour dot and the same colour as the left edge on its cards. Seen: Lookify Ops = teal, GMS - Tool = pink/magenta (~`#D9437E`), Stitch = orange/rust (~`#C8571F`), Roasify = purple (~`#7B4FD1`), Craftify = teal, Resize Tool = amber/gold, Restored 31 Oct = rust, GR Tool = gold. Category colours are user-assigned from a small palette.

### 2.5 Radii, borders, spacing [measured]
- Buttons/inputs/chips: **7px** radius (toolbar), **8px** (Create, pills, workspace button, sidebar profile), **10px** (list containers, cards).
- Pills/avatars: `999px` / `50%`.
- Borders are always **1px hairlines**: controls `--line-2`, containers `--line`.
- Rows: padding `10px 16px`, 65px min height in standard list; list container `1px solid --line`, radius 10px, background `--paper-raised`, no shadow.
- Elevation is almost nonexistent: only `--shadow` (1px 2px, 5%) on cards and `--shadow-pop` on popovers/modals.

---

## 3. App shell / layout

```
┌────────────┬──────────────────────────────────────────────────────────┐
│  SIDEBAR   │  TOPBAR  (tb1 54px + tb2 40px ≈ 95px, translucent paper) │
│  248px     ├──────────────────────────────────────────────────────────┤
│  --paper-  │  CONTENT  (max ~1140px wide inside ~1212px topbar,       │
│  sunk      │  scrolls; boards/canvas can go full width)               │
│            │                                                          │
└────────────┴──────────────────────────────────────────────────────────┘
                                         [Powered by Netlify]  ← host badge, bottom-right, ignore in clone
```

- Sidebar: `width:248px; background:#EDE7DC; height:100vh`. Collapsible via hamburger button (`.hamb`) top-left of the topbar; there is also a pin (`.sd-pin`) in the sidebar header. When collapsed, the topbar hamburger turns into a dark filled square (inverted).
- Topbar: `background: rgba(246,242,234,.9)` (+ blur **[inferred]**), sticky. Row 1 (`.tb1`, 54px, padding `10px 0 8px`) holds navigation + global actions; row 2 (`.tb2`, 40px, padding `0 0 10px`) holds view controls.
- Page background `--paper`; every raised element sits on `--paper-raised`.

### 3.1 Sidebar anatomy (top → bottom) [measured/observed]
1. **Brand** (`.sd-brand`): small thread-mark logo (`.tmark`, `tm-b`/`tm-t` — a stylised "T" thread glyph in vermilion) + wordmark **"threads"** in Fraunces 20px/500, letter-spacing -0.4px, plus tagline **"Weave yourself."** in IBM Plex Mono 9.5px, letter-spacing .57px, colour `--muted` (`.sd-tag`). Pin toggle (`.sd-pin`) top-right; hamburger/collapse button dark rounded square.
2. **Global links** (`.sd-link`, 30px tall, padding `0 10px`, radius 7px, 12.8px, colour `--fg-2`): **Inbox** (tray icon), **Goals** (target icon, vermilion ring). Active state = white raised pill with hairline.
3. **WORKSPACES** section header (mono, uppercase, tiny, `--muted`), with a chevron to collapse all.
4. **Workspace group** (`.sw-grp`): row `.sw-head` (34px) = disclosure triangle + coloured workspace icon tile (`.wsic`, yellow stacked-layers glyph) + name (`.sw-name`) + count badge (open milestones, e.g. `2`). Active workspace row is a white raised pill (`--paper-raised`, hairline border).
   - Under it, **saved views** (`.sv-row`, 34px, radius 6px): icon + truncated name. **Active** saved view: background `--thread-wash` (#FBE7DF), 1px `--line` border, `box-shadow: inset 3px 0 0 #D9502B`, text in `--thread-text`, **italic-ish bold 600**, with a bookmark icon at right. Inactive ones show a calendar/board glyph and muted text, names truncated with `…` (e.g. "Milestones · Indent …"). Draft (unsaved) views use `.draft` styling (dashed/italic **[inferred]**).
   - **Sections/folders** (`.ss`, `.sec`): folder icon + name + `>` chevron (e.g. "GMS"), collapsible (`.ss-h`, `.ss-c`, `.shut`).
   - **"+ Save current view"** (`.sv-add`) — muted, plus icon.
5. Spacer (`.grow`).
6. **Footer** (`.sd-foot`): `+ New workspace`, `New section` (folder icon), `Workspace settings` (gear), **Your thread** row (colour dot `.th-sw` 12px circle with 2px paper ring + 3px `--control-border` ring, label right-aligned in mono e.g. "Vermilion"), **Trash** (bin icon, count at right e.g. `12`), **user card** (`.sd-me`: avatar `HC`, name bold, role "Admin" muted, key icon for change-password and logout icon `.sd-out`), then build string in mono: **"Version 11 Nov, 01:30"** (`.sd-build`).
7. Mobile: sidebar becomes a drawer over a scrim (`.side-scrim`).

### 3.2 Topbar row 1 [observed]
Left → right: hamburger/sidebar toggle · back chevron (`.backb`) · **workspace button** (`.wsbtn`: yellow icon tile + "GR - Tools" + caret; opens Switch-workspace menu) · **level button** (`.lvlbtn`, shows "Milestones 16" or "Tasks 44" with a count badge; opens Milestones/Tasks/Goals switcher) · **Create** (`.topcreate`, filled `--thread-fill`, white text 13px/600, radius 8px, height 30px, "+" icon) · spacer · **multi-select** icon button (`.tbx.msel-top`, checklist glyph, 35×30) · **Inbox** bell button (`.tbx.cm-bell`, label "Inbox", unread dot variant "No unread comments") · **Save view** (`.save`, bookmark icon + text in `--thread-text`, transparent bg, 12.5px) · **Refresh** (`.rf-btn`, 35×30 icon) · **Search** (`.search`, 300px wide, placeholder "Search milestones"/"Search tasks", magnifier icon, `--line-2` border, `--paper-raised` bg).

### 3.3 Topbar row 2 — view controls [observed]
`By: Category ▾` (group-by) · `View: Indent ▾` (layout) · segmented **Board | List** (`.seg`, bg `#F2EDE4`, 2px inner padding, active item = raised white with hairline) · **Canvas** toggle (`.cv-tog`; when on: solid ink `#1C1A17` bg + white text) · divider · `Manual order ▾` (sort, `.sortbtn`) · `None ▾` (filter pill with funnel icon) · `Category, Workspaces +` (display/"Show on each line" picker, eye icon) · **level segment** `None | 1 | 2 | 3 | All` (how many tree levels are open; active = raised pill) · `?` help button (`.tb-help`).
All toolbar controls: 30px high, `1px solid --line-2`, `--paper-raised` bg, radius 7px, 12.5–13px text, padding `0 9px`, caret `▾` right.

---

## 4. Views & modes

The **level switcher** (topbar "Milestones 16 ▾") chooses what the page lists: **Milestones** (open count), **Tasks** (open count), **Goals** ("0 in this workspace"). Each is a dropdown with title + muted sub-label.

Within Milestones/Tasks, two orthogonal choices: **layout** (View menu) and **container** (Board / List / Canvas).

### 4.1 View menu (layout)
| Option | Description (exact copy) |
|---|---|
| Standard | "Rows and cards" |
| Indent | "Outline you can type into" |
| Flowchart | "Milestones branching into tasks" |
Selected option shows a ✓ at right.

### 4.2 Standard · Board
Kanban columns **by status**: `Backlog`, `Planned`, `In progress`, `Review` (+ `Done`, `Blocked` exist as statuses). Column header = status pill + count (mono, right-aligned). Columns have `--paper-sunk` bg with ~8px radius. Cards: `--paper-raised`, 1px hairline, radius ~8px, **3px left edge in category colour**, title 600 weight, subtitle = category name (muted, 12px). Each column ends with a ghost **"+ Add milestone"** row. Empty column still shows the ghost add row.

### 4.3 Standard · List
Container `.list`: 1px `--line`, radius 10px, rows divided by hairlines. Each row: drag handle (⋮⋮ grip, left) · 3px category-colour bar · **title** (600, 13.5px) with breadcrumb beneath in muted text (`Category › Parent milestone`) · right side: type tag ("Milestone") when relevant · `…` row-menu button. Hover = `--hover` bg, title turns indigo-ish link colour. Clicking a row **expands it inline** (accordion) to show the full task editor (see §5.2).
- **Tasks row menu** (`…`): *Make it a subtask of another task* · *Move to another milestone* · *Convert to a milestone* · *Archive task* · divider · *Delete task* (red `--red-fg`).

### 4.4 Indent (outline) — the signature view
Grouped by category (when Group by = Category). Group header: disclosure triangle + coloured dot + **category name (600, ~14px)** + muted count (mono). Under it, nested lines with a **vertical guide line** at each indent level (1px `--line`, ~16–20px indent). Each line:

```
[▸ expand] [● bullet/ring]  Title (editable in place)   [Category chip] [Workspace chip] [Status chip] [P3] [(HC) Owner name]   [◔ 4/6]  [›]
```
- Bullet: small dot; a **ringed dot** (◉) means "has children — click to open this line in a popup"; the `▸` triangle expands/collapses children; the trailing `›` opens full details.
- Chips are a single row that wraps below the title on narrow widths (progress ring wraps to its own line).
- A ghost **"+"** row sits at the end of each group/children block to add a line.
- A category footer row: **"+ Add a category"** (muted, plus icon).
- Row text is **click-to-edit** (inline textbox); `Esc` stops editing.

### 4.5 Indent · Board
Columns = categories (header: dot + name). Cards are the milestones with their chips stacked below the title and **nested children rendered inside the card** (indented, with the left guide line). Cards extend vertically to fit content.

### 4.6 Flowchart
Left: milestone node (rounded rect, white, hairline border, title 600, chips under it; hollow ring status circle at top-left; coloured left bar = category). Right: its tasks as green-tinted cards (`--lv1-bg`, `--lv1-bd`, 3px green left bar), connected by thin orthogonal elbow connectors with a **count bubble** (e.g. `5`, with a ◂ collapse arrow) at the branch. A "+" appears under a node on hover to add a child. Category label (dot + name) sits above each group. Bottom-right control cluster: **two icons (left-to-right tree / top-down org-chart layout toggle)**, then `−  100%  +  Fit`.

### 4.7 Canvas
Any view can be shown on a pannable/zoomable canvas: dotted-grid background, rounded 10px container with hairline, hint text bottom-left **"Drag empty space to move · Ctrl and scroll to zoom"** (mono, muted), zoom controls bottom-right (`−`, `100%`, `+`, `Fit`).

### 4.8 Group by menu
Header "GROUP BY" (mono caps): None · **Category** ✓ · Goal · People · Team · Status · Priority · Due date · Type. Second section "THEN BY (OPTIONAL)": Nothing ✓ · Goal · People · Team · Status · Priority · Due date · Type. Scrollable popover (~200×280px), items 28px tall with ✓ right-aligned.

### 4.9 Sort menu
Manual order ✓ · Priority · Status · Due date · Category · Title.

### 4.10 Filter menu
Header "FILTER BY"; rows with value summary at right and `›`: Category (Any) · Goal (Any) · Owner (Any) · Priority (Any) · Status (Any) · Type (Any) · Tag (Any); footer link **"Clear all filters"**. The filter pill label shows "None" when no filters active, otherwise the count.

### 4.11 "Show on each line" menu
Buttons **Show everything / Hide everything**, caption "SHOW ON EACH LINE", then checkable rows: Category, Goal, Workspaces, Status, People, Priority, … (scrolls; also Due date, Progress, Tags, Summary). The topbar button summarises the current selection ("Category, Workspaces +3").

### 4.12 Level selector
Segmented `None | 1 | 2 | 3 | All` — expands the tree to that depth. Tooltip/help: "Open everything, or only 1, 2 or 3 levels deep." Collapse-all / expand-all equivalents also appear as "Collapse all / Expand all" in detail pages.

---

## 5. Detail surfaces

### 5.1 Milestone page (full page)
Opened from Standard board/list. Layout:
- **Path bar** (rounded container, `--paper-raised`): `‹ Back` button · "Roadmap" crumb · current item as a vermilion-outlined pill.
- **Card** (`--paper-raised`, radius ~12px, hairline): header row `Workspace / Category / MILESTONE` breadcrumb (last segment mono caps) · right: `Save view`, `…` menu, `Multi-select`, `✕` close.
- **Title** (Fraunces-ish 28px? — rendered in display serif ~26px/500) with a leading bullet dot.
- **Chip row:** workspace tag, `+ Workspace`, `+ Goal`, status chip, priority chip (P3), owner avatar+name, `Due date` (dashed ghost), progress ring `1/6`, `+ Tag`.
- **Details** collapsible: counters (💬 comments, 📎 attachments, ⏱ links) + **"Do with AI"** button (right; outlined, diamond glyph) + **Summary** textarea (grey filled `#EDE7DC`-like).
- **CHATS AND ARTIFACTS** (mono caps, collapsible): "Nothing connected yet." + dashed input "Paste a chat or artifact link and press Enter".
- **ATTACHMENTS**: `📎 Upload files` + dashed input "or paste a link and press Enter".
- **COMMENTS**: "No comments yet." + comment box (placeholder "Write a comment. Type @ to tag someone.", paperclip, hint "Ctrl Enter to post", solid vermilion **Comment** button).
- **LINES** (mono caps) toolbar: `Show Goal, Status +5 ▾` · `Done items` toggle (green when on) · `Group by Category ▾` · `Expand all | Collapse all` · segmented `List | Board | Flowchart`. Below: nested lines for this milestone (tasks/subtasks), done ones struck through.
- Footer link **"? Shortcuts"** opens the help modal (§6.3).

### 5.2 Task editor (inline in Tasks list)
Expands under its row, same `--hover` tint: `TASK` mono tag (green wash) + breadcrumb · title (display serif ~18px) · chips: priority `P2` (amber wash), status `Done` (green dot), assignee (avatar+name ▾), `Due date` (dashed), parent-milestone dropdown, `+ Tag`, `…` · black pill button **"◆ Do with AI"** (ink bg, white text, vermilion diamond) · "Add details" (muted placeholder) · "+ Add checklist item" · **Subtasks** heading with "+ Add a subtask" · collapsible Chats and artifacts / Attachments / Comments exactly as in §5.1.

### 5.3 Inbox page
Title bar shows breadcrumb "Inbox ▾" with Create button. Content (max ~640px centered):
- Mono caption **INBOX**; right-aligned muted note *"As an admin you see everyone's changes in your workspaces."*
- **Greeting** in Fraunces ~30px: "Good morning, Harshal. You have **2** blocked." (number in vermilion).
- Workspace filter pills: dark-filled **All workspaces** + outlined **GR - Tools** (with yellow icon).
- Tabs (underlined, vermilion underline on active): **For you** (with count `2`) · **Activity** · **Notifications**.
- **For you:** sub-toggle `Mine | Everyone`. Collapsible group cards (raised, hairline, radius 10px): **Blocked** (shield icon, count, hint "Someone needs to unblock these") listing rows: round checkbox · `TASK` tag · title · breadcrumb path (`Whatsapp - Data Fetch · Stitch · GR - Tools`) · right: red-tinted `Blocked` status chip, `Due date` ghost, owner avatar. **Gone quiet** (pulse icon, hint "In progress or in review, with no change for over a week") with `MILESTONE` tag rows.
- **Activity:** toolbar — `Group by Day › Person ▾`, filter segment (Everything / Changes / Comments / Added / Deleted), range segment (Today / **7 days** / 30 days / All), `Person: Everyone ▾`, `Expand all`. Timeline grouped by day (`Fri, 13 Nov  7`) then person (avatar, "6 changes, 1 deleted"), each event: time (`12:16 pm`) · blue dot · "Changed task **Title**" · change tag chip (`stage Done`, `assigned to …`, `renamed`) · breadcrumb path in muted small text.
- **Notifications:** `Unread only` toggle; items like "**Name** assigned you task **Title**" with timestamp ("31 Oct, 4:16 pm") in a raised card.

### 5.4 Goals page
Header: Fraunces **"Goals"** + subtitle *"Every goal across your companies and workspaces"*; **+ New goal** (vermilion) top-right. **5 stat cards** (raised, hairline, radius 10): big numerals (Fraunces) over small labels — `Goals`, `● On track` (green), `● At risk` (amber), `● Not started` (grey), `% Milestones done` with thin progress bar. Time filter chips: **All time** (active, raised) · This month · This quarter (`Q4 2026` mono) · Next quarter (`Q1 2027`) · This year · Custom. Controls: search, `Filters`, `Sort: Manual`, `Group: None`, `Show`, `Done` checkbox, segmented **Cards | List | Board | Indent | Flowchart**. Empty state: target icon, "No goals yet.", `+ New goal`.

---

## 6. Menus, modals, popovers

### 6.1 Create menu [observed]
Dropdown under the button, each row = **mono caps type chip + label**:
`MILESTONE New milestone` (dark chip) · `TASK New task` (green wash) · `CATEGORY New category` (grey) · `GOAL New goal` (pink wash) · `OUTLINE Paste an outline` (violet wash) · `THOUGHTS Map my thoughts` (violet wash) · divider · `WORKSPACE New workspace` (dark chip). (Dialog contents for these were **not explored**.)

### 6.2 Workspace switcher
Section title "SWITCH WORKSPACE" (mono caps) · workspace row with ✓ · `+ New workspace` · divider · `Workspace settings` · `Members and access` · `Trash` · `Sign out`.

### 6.3 "How to work in the roadmap" (help modal)
Modal ~500px, `--shadow-pop`, radius ~14px, header mono caption **HELP**, Fraunces title, muted subtitle "Most of this applies to the Indent view and the popup." Two-column table (key chips left, description right, hairline separators), sections in mono caps:
- **OPEN AND READ** — *Click ◉* opens that line in a popup with path on top; *▸* expands/collapses; *›* at line end opens full details; *Show* chooses what each line shows (status, people, priority, dates, progress, tags, summary); *Levels* open everything or 1/2/3 deep.
- **TYPE** — Click a name: edit in place · `Enter` new line below · `Tab` move line one level in (under the line above) · `Shift+Tab` move out one level · `Ctrl+Enter` mark done/not done · `Backspace` on an empty line deletes it · `Esc` stop editing or close a popup.
- **MOVE** — `Ctrl+Cmd+↑` move line up among neighbours (`↓` to move down) · Drag ◉ up or down: drop anywhere in the list. (More rows below not captured.)
Keys render as bordered `kbd` chips (raised bg, 1px `--line-2`, radius 5px, mono).

### 6.4 Workspace settings modal
Width ~540–620px (varies by tab), header: mono **WORKSPACE SETTINGS**, Fraunces workspace name, muted stats line "21 milestones · 16 people · 0 teams", `✕` top-right. Underlined tabs: **Workspace · Members and access · Companies · AI keys**.
- **Workspace tab:** *Details* (Workspace name input; Company select), *Fields* — "Choose which fields GR - Tools uses. Turning one off hides it everywhere in this workspace; nothing is deleted." Toggle rows (green iOS-style switch): **Priority** (P1 to P4 on milestones and tasks), **Goal** (Link milestones to company goals), **Category** (Group milestones into categories). *Companies and workspaces* with `By company | By workspace | Grid` segmented, search, `Company` / `Workspace` buttons, company box with workspace chips (`GR - Tools MAIN ×`, dashed `+ Workspace`).
- **Members and access:** `People | Teams` toggle; table columns (mono caps) PERSON · ROLE · WORKSPACES · TEAMS; role pills (Owner = violet wash, Admin = blue wash); workspace chips (current/linked = green wash, others outlined); team chips with × and dashed `+ Team`; `Edit login` link per row; "You" badge on current user. Header "16 with a login · 1 team".
- **Companies:** "Companies 1", per-company collapsible card: **Paste from Claude** button, AI key box ("Runs every AI feature in GR - Tools. No key yet. AI is off in these workspaces until one is added." + `+ Add key`), "About the company" textarea ("What it does, where, since when, size"), `+ Add company`. Helper copy: "Context about each company. Do with AI adds it to every chat for that company's work, so prompts start with the right background."
- **AI keys:** present; **not opened** (assume per-workspace API-key management; never display key values).

### 6.5 Trash modal
Mono **TRASH**, Fraunces "Deleted items", sub: "12 items. Anyone can restore. Only the owner can delete for good." Search input; rows: type chip (`Task` green wash, `Milestone` blue wash, `Saved view` grey) · title · "Deleted 13 Nov by <name>" · outlined **Restore** button right.

---

## 7. Component specs

| Component | Spec |
|---|---|
| **Primary button** (`.topcreate`) | h30, `0 12px 0 10px`, bg `--thread-fill`, white, 13px/600, radius 8px, leading `+` icon |
| **Toolbar button** (`.tbx`, `.sortbtn`, `.lvlbtn`, `.fz-pill`) | h30, bg `--paper-raised`, border `1px --line-2`, radius 7–8px, 12.5–13px, `--fg-2`, padding `0 9px`, trailing caret |
| **Ghost/accent text button** (`.save`) | h30, transparent, text `--thread-text`, 12.5px |
| **Dark toggle (active Canvas / All workspaces)** | bg `--ink`, text white, radius 7–8px |
| **Segmented control** (`.seg`) | bg `#F2EDE4`, border `--line-2`, padding 2px, radius 7px; active segment bg `--paper-raised` + hairline + subtle shadow |
| **Search** | 300px, same as toolbar button, placeholder `--faint` |
| **Status chip** | Pill, 1px border, `--paper-raised` bg, small coloured dot + label (12px). Dots: Backlog grey `#A39A8C`, To do grey, **Planned** indigo `#3F56C8`, **In progress** violet `#8A3E86`, **Review** amber `#C98A12`, **Done** green `#1E7656`, **Blocked** red `#D9502B` (with red wash `#FBE4DD`, text `#A3361A`). |
| **Priority chip** | Rounded rect, mono-ish 11.5–12px: P1 red-wash, **P2 amber wash (`#F8EDD6` bg, `#80530A` text)**, P3 neutral/blue-grey `#EFEAE1`-ish, P4 grey. |
| **Category / workspace chip** | Dot (category colour) + name on raised/tinted pill; workspace chip has no dot and a heavier grey border (`GR - Tools`). |
| **Avatar** (`.av`) | 22×22 circle, initials 9.5px/600; pastel bg + darker text per user (e.g. HC = peach `#FCEBDD`/`#9A5012`, AB = mint, VJ = mint, RM = lavender). Variants `av-1`, `av-2`… |
| **Owner/assignee** | Avatar + full name, 12px muted; ghost "Owner"/"Assignee" text when empty |
| **Due date** | Dashed-border ghost pill "Due date" when empty |
| **Tag** | `+ Tag` dashed ghost pill (`.addtag`); filled tags in `.tags` |
| **Progress** | `◔ 4/6` — 14px pie (green fill on `--gray-bg`), count in IBM Plex Mono 11.5px `--muted` |
| **Line row** (`.row`, `.lv0/1/2`) | padding `10px 16px` (standard), indent via nested container with 1px `--line` guide; bullet colour/tint comes from level tokens |
| **Ghost add row** | "+ Add milestone" / "+" muted, hover shows `--hover` |
| **Input (comment, summary, details)** | bg `--paper-raised` (summary uses filled `--paper-sunk`), border `1px --line-2`, radius 8px, placeholder `--faint`; attachments/links inputs use **dashed** borders |
| **Section caption** | IBM Plex Mono, ~10.5px, UPPERCASE, letter-spacing ~.08em, `--muted`, collapsible with ▾ |
| **Popover/menu** | bg `--paper-raised`, `--shadow-pop`, radius ~10px, items 28–30px, ✓ at right, group labels in mono caps |
| **Modal** | centered, bg `--paper-raised`, radius ~14px, `--shadow-pop`, dim scrim `rgba(28,26,23,.4)`, close `✕` top-right |
| **Toggle switch** | green `--green-d` on, grey off, ~38×22 pill with white knob |
| **Toast/host badge** | "Powered by Netlify" is Netlify's own badge — **do not replicate** |

---

## 8. Interaction model

- **Inline editing everywhere:** click any title → editable textbox (`Milestone name`, `Task name`, `Category name`); `Esc` cancels/blurs, `Enter` adds a sibling line below.
- **Keyboard outline editing:** Enter / Tab / Shift+Tab / Ctrl+Enter / Backspace-on-empty / Ctrl+Cmd+↑↓ (see §6.3).
- **Drag & drop:** grip handle (rows) or ◉ bullet (outline) to reorder or re-parent; board cards drag between status columns.
- **Disclosure:** ▸/▾ per group & per line; level selector sets global depth.
- **Popups:** clicking a ◉ opens that line as a modal-ish popup with breadcrumb on top and its children inside; `Esc` closes.
- **Saved views:** "Save view" in topbar persists the current layout/group/sort/filter/show/level config as a named view under the workspace in the sidebar (shows in italic/bold when active; unsaved = draft). Views can be nested into **sections** (folders). Default auto-names look like "Indent by Category", "Standard board by…", "Flowchart by Cate…".
- **Multi-select:** checklist icon in topbar (and in milestone page) toggles bulk selection (behaviour not explored; **[inferred]** adds checkboxes + bulk action bar).
- **Refresh** button re-fetches data (app is multi-user; activity feed implies server sync).
- **Inbox badge/"No unread comments"** tooltip on the bell.
- **Permissions:** Roles Owner / Admin (+ presumably Member); only owner hard-deletes from Trash; admin sees everyone's changes.
- **AI:** "Do with AI" on milestones/tasks; company context + per-workspace API key feed it; "Paste from Claude", "Paste a chat or artifact link", "Paste an outline", "Map my thoughts" are AI-adjacent entry points.

---

## 9. Responsive behaviour [observed at 529px wide + media-query list]

- Breakpoints in CSS: **380, 560, 640, 700, 760, 860, 900, 1100, 1500** (max-width) and **900, 2200** (min-width), plus `(hover:none) and (pointer:coarse)`.
- ≤ ~900px: sidebar hidden, opened as a left drawer via hamburger with scrim; topbar collapses to: hamburger · back · workspace name ▾ · level button, then row 2 icons: multi-select icon, **Inbox** button, bookmark-only Save view, refresh, **search collapsed to an icon button**, **Create becomes a square "+" button**. View-control row (By / View / Board|List / Canvas…) becomes **horizontally scrollable** (items cut at the edge).
- List rows stack: title, breadcrumb, then a `…` menu on its own line; accordion editor goes full width with chips wrapping to multiple lines.
- Touch devices get always-visible row actions (no hover reveal).

---

## 10. Copy & voice

Lower-key, plain, slightly literary. Examples: "Weave yourself.", "Your thread", "Nothing connected yet.", "No comments yet.", "Tick off what is done" (aria), "Choose what each line shows", "Open 2 levels deep", "Show this view on a canvas you can zoom and move", "Someone needs to unblock these", "Gone quiet — In progress or in review, with no change for over a week", "Good morning, {firstName}. You have N blocked.", "Anyone can restore. Only the owner can delete for good." Sentence case for labels, **mono UPPERCASE** only for micro-captions/type tags. Counts and dates are mono. No emoji in UI; icons are thin-stroke line icons (1.5px, ~16px).

**Status vocabulary:** Backlog · Planned · To do · In progress · Review · Blocked · Done. **Priority vocabulary:** P1–P4 (P3 is default "Medium"). **Entity tags:** MILESTONE, TASK, CATEGORY, GOAL, OUTLINE, THOUGHTS, WORKSPACE, Saved view.

---

## 11. Sample data (for realistic seeding)

- Company **Growify Digital** → Workspace **GR - Tools** (MAIN). Other workspaces visible in access lists: Lookify, GR-Reporting, GR-Account, GR-HR, Vishwa Kota.
- Categories (with counts of milestones): Lookify Ops 1 · GMS - Tool 2 · Stitch 4 · Roasify 3 · Craftify 3 · Resize Tool 3 · Restored 31 Oct 0 · GR Tool 0 → 16 open milestones, 44 open tasks.
- Example milestones: *GMS Loop*, *Claude Write Middle-Ware App*, *Funnel Replacement - Milestone*, *In App Automations- Mailer/Worker Automations* (7/7), *Whatsapp - Data Fetch* (1/4), *In App Automations- Shopify* (0/9), *Data Sort and Logic Update - LLM Engine* (4/6, Review), *Multi-Brand Data Integration and Dynamic Brand Listing* (0/3), *Shopify App Review Issue Resolution* (4/6).
- Example tasks: *Auth for MCP* (Done, P2), *Scaffold middleware app architecture for write operations (titles, prices, SKUs, tags, stock)* (In progress), *Implement secure personal access controls for the Claude MCP server* (P1).
- People seen (initials → avatar): HC, AB, VJ, RM (owner), AN, D, NK, etc. Roles: Owner, Admin.

---

## 12. Build guidance (if cloning)

1. **Stack suggestion [inferred]:** the original is a static-hosted SPA (Netlify) with ~2,400 CSS rules and ~250 hand-named classes (`.side`, `.sd-*`, `.sw-*`, `.sv-*`, `.tb1/.tb2`, `.seg`, `.row`, `.lv0–lv3`, `.fz-pill`, `.av`…) — i.e. plain CSS, no utility framework. Recreate with plain CSS variables from §2.2, or Tailwind configured with the same tokens.
2. **Fonts:** load IBM Plex Sans (400/500/600), IBM Plex Mono (400/500), Fraunces (500/600) from Google Fonts.
3. **Build order:** tokens → shell (sidebar + topbar) → Indent list with inline editing → status/priority/avatar chips → Standard board/list → detail page → Inbox → Goals → modals (settings, trash, help) → Flowchart/Canvas → responsive drawer.
4. **Fidelity checklist:** warm off-white backgrounds (never `#fff` page bg); hairline 1px borders; no drop shadows on cards beyond `--shadow`; vermilion only for primary action, active saved-view, accent text, counts in headings; mono for captions/counts; serif for page/modal titles and greeting; 30px control height; 7–8px radii; green = done/progress, violet = in progress, amber = review/P2, indigo = planned/P3, red = blocked.
5. **Don't copy:** the Netlify badge, real user names/emails, or real company data — use placeholders in the clone.

---

## 13. Known gaps (not explored — ask or verify before building)

- Contents of the **Create** dialogs (New milestone/task/category/goal, Paste an outline, Map my thoughts, New workspace).
- **Do with AI** flow/UI and the **AI keys** tab.
- **Multi-select** bulk-action bar; **Save view** dialog; saved-view context menus (rename/delete/move to section).
- Goals sub-views with data (Cards/Board/Indent/Flowchart), goal detail page, goal status logic.
- Exact hex for the five non-default thread colours; exact category palette; priority chip colours for P1/P4; dark mode (none observed).
- Remaining rows of the shortcuts modal; Teams tab; Companies "Grid"/"By workspace" layouts; Standard List grouped by non-category options.
- Animations/transition timings (menus appear to fade/slide ~120–200ms **[inferred]**).