# Sundial — Design System & Visual Style Guide (`v2.7.0`)

> **Authoritative visual & interaction specification.** Consult this document before every UI, CSS, layout, or component change in `personal-project-manager/`. Together with [`ARCHITECTURE_AND_PRODUCT_SPEC.md`](ARCHITECTURE_AND_PRODUCT_SPEC.md) and [`ENGINEERING_RULES_AND_CHECKLIST.md`](ENGINEERING_RULES_AND_CHECKLIST.md), it defines every design choice needed to reproduce or extend Sundial cleanly.

---

## 1. Brand Identity & Copy Voice

### 1.1 Product Name & Naming Boundaries
- **User-facing name:** **Sundial** (single word). Never use `SS`, `Sundials and Sticks`, or `Orbit` in user-facing UI, headings, tooltips, dialogs, window titles, or release notes (except when referencing legacy app bundle cleanup or explaining storage history).
- **Internal identifiers (immutable — never rename):**
  - IndexedDB database name: `"orbit"`
  - Tauri bundle identifier: `"io.github.satishblip.orbit"`
  - Backup header: `{"app": "orbit"}`
  - Blob URI scheme: `orbit-blob://<id>`
  - LocalStorage keys: `orbit:settings`, `eo-design`, `eo-minimalistic-mode`

### 1.2 Logo Specification (`src/components/layout/Logo.tsx`)
A geometric Sun + Stick + Shadow emblem rendered in a `1024×1024` viewBox, clipped to a rounded square (`rx="230"`), default `size = 30`, `shrink-0 drop-shadow-sm`:

| Layer | SVG Element | Coordinates / Attributes | Fill |
|---|---|---|---|
| **Sky** | `<rect>` + `<linearGradient id="ss-logo-sky">` (`y1=0 → y2=1`) | `width="1024" height="1024"` | `#FFE9B8` (0%) → `#FFD18A` (100%) |
| **Sun** | `<circle>` | `cx="340" cy="360" r="160"` | `#F2622E` |
| **Ground** | `<rect>` | `y="650" width="1024" height="374"` | `#3E7C8C` |
| **Shadow** | `<path>` | `M620,655 L1024,930 L1024,1024 L940,1024 L560,715 Z` | `#244E5A` |
| **Stick** | `<rect>` | `x="575" y="190" width="115" height="500" rx="30"` | `#5B3418` |

- **Interaction rule:** Clicking the Sundial logo anywhere (Sidebar, TopNav, Topbar) always navigates directly to Home (`dashboard`).

### 1.3 Copy & Microcopy Voice
- **Calm, plain English:** Short, concrete labels (`Up next`, `Plan today`, `Start fresh`, `Look back`). Avoid corporate jargon or exclamation-heavy hype (the only intentional exclamation is `Help!`).
- **Dual-context examples:** `Help!` provides a **Personal / Professional** switch that swaps all worked examples (e.g., fitness goal vs. Q4 reserving goal).
- **Reassuring feedback:** Destructive or shortcut actions explain what happened and offer Undo or a restore point.

---

## 2. Color System & Design Tokens

### 2.1 Classic Theme Core Tokens (`src/index.css`)
Classic is Sundial's default look: neutral zinc surfaces with an indigo primary accent.

| CSS Custom Property | Light (`:root`) | Dark (`.dark`) | Usage |
|---|---|---|---|
| `--background` | `#fbfbfc` | `#0e0e11` | App canvas background |
| `--foreground` | `#18181b` | `#ededef` | Primary text |
| `--card` | `#ffffff` | `#151518` | Card & panel surfaces |
| `--card-foreground` | `#18181b` | `#ededef` | Card text |
| `--popover` | `#ffffff` | `#18181c` | Dialogs, menus, popovers |
| `--popover-foreground` | `#18181b` | `#ededef` | Popover text |
| `--primary` | `#5b5bd6` | `#7c7cf0` | Primary actions, active rings, links |
| `--primary-foreground` | `#ffffff` | `#0c0c1d` | Text on primary fills |
| `--secondary` | `#f4f4f5` | `#1f1f23` | Secondary controls |
| `--secondary-foreground` | `#27272a` | `#e4e4e7` | Secondary text |
| `--muted` | `#f4f4f5` | `#1c1c20` | Subtle fills, table headers |
| `--muted-foreground` | `#68686f` | `#9898a3` | Captions, metadata, placeholders |
| `--accent` | `#f1f1f4` | `#222228` | Hover surfaces |
| `--accent-foreground` | `#18181b` | `#ededef` | Hover text |
| `--destructive` | `#dc2626` | `#ef4444` | Overdue, blocked, delete actions |
| `--border` | `#e7e7ea` | `#26262c` | Hairline borders |
| `--input` | `#e4e4e7` | `#2a2a31` | Form input borders |
| `--ring` | `#5b5bd6` | `#7c7cf0` | `:focus-visible` outline (`2px solid`, `2px` offset) |
| `--sidebar` | `#f6f6f8` | `#111114` | Left sidebar background |
| `--chart-grid` | `rgba(24,24,27,0.06)` | `rgba(255,255,255,0.06)` | Chart.js & grid hairlines |
| `--shadow-color` | `220 3% 15%` | `0 0% 0%` | HSL base for `--shadow-soft` / `--shadow-float` |

### 2.2 All 13 Design Themes (`src/lib/designThemes.ts` & `src/design-themes.css`)
Applied via `<html data-design="<id>">` (omitted for `classic`). Stored in `localStorage` under `eo-design` so it is shared across tools. **Privacy rule:** Non-Classic Google Fonts are only fetched when `settings.remoteFonts === true` (defaults to `false` in Desktop and Standalone builds).

| ID | Name | Light BG / Primary | Dark BG / Primary | Radii (`card` / `btn`) | Special Chrome & Typography |
|---|---|---|---|---|---|
| `classic` | Classic | `#fbfbfc` / `#5b5bd6` | `#0e0e11` / `#7c7cf0` | `12px` / `8px` | Self-hosted `Inter Variable`; soft shadows |
| `bauhaus` | **Bauhaus Studio** | `#F9F7F2` / `#2457D6` | `#12151E` / `#5C8BFF` | `16px` / `10px` | 6-color palette (`--eo-c1..c6`: `#2457D6`, `#E8523F`, `#15803D`, `#C026D3`, `#0891B2`, `#EAB308`); 3px rainbow header bar; rotating top card borders (`:nth-of-type(2n/3n/4n)`); Plus Jakarta Sans + JetBrains Mono |
| `prism` | **Prism Paper** | `#F7F8FC` / `#1B2559` | `#0D1122` / `#38BDF8` | `16px` / `10px` | 6-color risograph palette (`#0284C7`, `#DB2777`, `#0D9488`, `#7C3AED`, `#F97316`, `#1B2559`); 3px rainbow header bar; rotating top card borders; Plus Jakarta Sans + Space Mono |
| `monolith` | Monolith Signal | `#FAFAF8` / `#0A0A0A` | `#050505` / `#D4FF3A` | `0px` / `0px` | 2px top card hairline, uppercase mono card headings, chartreuse hover (`#D4FF3A`), zero shadows |
| `boardroom` | Boardroom Confetti | `#FBF8F3` / `#14213D` | `#14213D` / `#FF6B4A` | `4px` / `4px` | `Fraunces` serif headings, `Instrument Sans` body, coral inset bottom bar on `.bg-primary` |
| `dialup` | Dial-Up Deluxe | `#F2F1EC` / `#2D3FE0` | `#12121C` / `#6E7BFF` | `8px` / `6px` | `1.5px` frame border + hard `4px 4px 0` shadow on cards/dialogs/menus, active press shift `translate(2px,2px)` |
| `moss` | Moss and Linen | `#F6F1E7` / `#3F5A3C` | `#1C2419` / `#A8B8A0` | `20px` / `999px` | `Newsreader` serif + `DM Sans`, warm linen/forest gradient, soft 70% borders |
| `petri` | Petri Dish | `#F4F4F2` / `#0B0B0D` | `#0B0B0D` / `#39FF88` | `0px` / `0px` | 32px cell grid background, reagent green (`#39FF88`) dot `●` prefix on card `h3` |
| `chrono` | Chrono Swiss | `#F7F7F5` / `#0A0A0B` | `#0A0A0B` / `#CCFF00` | `0px` / `0px` | `Space Grotesk` + `JetBrains Mono`, acid chartreuse (`#CCFF00`) hover, 2px top card border |
| `marginalia` | Marginalia Boardroom | `#FAF7F2` / `#111E2D` | `#111E2D` / `#FACC15` | `10px` / `6px` | `Newsreader` serif + `Plus Jakarta Sans`, highlighter marigold (`#FACC15`) inset accent |
| `phosphor` | Phosphor & Putty | `#E8E6DF` / `#0033CC` | `#111614` / `#3DDC84` | `3px` / `3px` | 16px dot-grid putty desktop, hard `4px 4px 0` shadows, `IBM Plex Sans/Mono` |
| `travertine` | Travertine & Moss | `#F6F3EC` / `#1C2E26` | `#14221C` / `#E9D7C0` | `20px` / `999px` | `Instrument Serif` + `Plus Jakarta Sans`, radial daylight glow, terracotta accent (`#C4633E`) |
| `specimen` | Specimen Lab 04 | `#FAFAFC` / `#121318` | `#0D0E12` / `#FFE600` | `16px` / `999px` | 32px graph-paper background, `Syne` display, hard `4px 4px 0` frame + magenta hover shadow |

### 2.3 Semantic Color Palettes (`src/lib/constants.ts`, `src/lib/orbitLayout.ts`)

- **Project Swatches (`PROJECT_COLORS`):** `#5b5bd6`, `#0d74ce`, `#12a594`, `#2b9a66`, `#ad7f58`, `#e5484d`, `#d6409f`, `#8e4ec6`, `#f76b15`, `#3e63dd`.
- **Category Default Colors (`CATEGORY_COLORS`):**
  - `Work`: `#0d74ce` · `AI/ML Learning`: `#5b5bd6` · `Certification`: `#8e4ec6` · `Professional Development`: `#12a594`
  - `Software`: `#3e63dd` · `Research`: `#d6409f` · `Career`: `#f76b15` · `Personal`: `#2b9a66`
- **Color Inheritance Cascade (`resolveTaskColor`):**
  1. Explicit `task.color` override (if set)
  2. Parent `project.color` (if `task.projectId`)
  3. Parent `goal.color` (if `task.goalId`)
  4. Fallback neutral `#8b8d98`
- **Task Statuses (`TASK_STATUS_META`):** `todo` (`#8b8d98`, gray), `in_progress` (`#0d74ce`, blue), `review` (`#8e4ec6`, violet), `done` (`#2b9a66`, green).
- **Project Statuses (`PROJECT_STATUS_META`):** `not_started` (gray), `planning` (violet), `active` (blue), `blocked` (red), `waiting` (amber), `on_hold` (orange), `completed` (green), `cancelled` (gray).
- **Standard Priorities (`PRIORITY_META`):** `critical` (`#e5484d`, red), `high` (`#f76b15`, orange), `medium` (`#d4a017`, amber), `low` (`#8b8d98`, gray).
- **Orbit Dial Hue-Separated Urgency Palette (`orbitLayout.ts`):**
  Uses opposite sides of the color wheel so priorities never blur together on the dial:
  - **Light dial:** `critical: #dc2626` (Crimson Red), `high: #2563eb` (Royal Blue), `medium: #059669` (Emerald Green), `low: #7c3aed` (Rich Violet)
  - **Dark dial (`cockpit`):** `critical: #fb7185`, `high: #60a5fa`, `medium: #34d399`, `low: #c084fc`
- **Portfolio Health RAG:** `green` (emerald), `amber` (amber), `red` (red/destructive).
- **Markdown Note Formatting Tokens (XSS-safe — zero inline `style`):**
  - **9 Text Colors (`span[data-color="..."]`):**
    - Light: `red #dc2626`, `orange #ea580c`, `amber #b45309`, `green #15803d`, `teal #0f766e`, `blue #2563eb`, `violet #7c3aed`, `pink #db2777`, `gray #6b7280`
    - Dark: `red #f87171`, `orange #fb923c`, `amber #fbbf24`, `green #4ade80`, `teal #2dd4bf`, `blue #60a5fa`, `violet #a78bfa`, `pink #f472b6`, `gray #9ca3af`
  - **7 Highlights (`mark[data-hl="..."]`):**
    - Light (`rgba(..., 0.30–0.35)`): `yellow`, `green`, `blue`, `pink`, `purple`, `orange`, `red`
    - Dark (`rgba(..., 0.22–0.24)`): same 7 tokens, softened opacity for legibility.

---

## 3. Typography, Spacing, Radii, Elevation & Motion

- **Primary Sans Font:** Self-hosted `Inter Variable` (`src/assets/inter-latin-wght.woff2`, weights `100 900`, `font-display: swap`), with `font-feature-settings: 'cv11', 'ss01', 'ss03'`.
- **Monospace Font:** `ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace` (overridden by theme `--app-font-mono` when `remoteFonts` is on).
- **Tabular Numerals:** Always use `tabular-nums` on KPI counts, dates, durations, percentages, and table numeric cells.
- **Radii:** `--radius-sm: 0.375rem`, `--radius-md: 0.5rem`, `--radius-lg: 0.75rem`, `--radius-xl: 0.75rem`, `--radius-2xl: 1rem` (all overridable via `--r-*` per theme).
- **Elevation:**
  - `--shadow-soft`: `0 1px 2px hsl(var(--shadow-color) / 0.04), 0 2px 8px hsl(var(--shadow-color) / 0.04)`
  - `--shadow-float`: `0 4px 12px hsl(var(--shadow-color) / 0.08), 0 16px 40px hsl(var(--shadow-color) / 0.12)`
  - `.glass`: `background: color-mix(in srgb, var(--card) 72%, transparent); backdrop-filter: saturate(180%) blur(16px);` (disabled to solid `var(--card)` in Minimalistic Mode).
- **Motion:**
  - App wrapped in `<MotionConfig reducedMotion={minimal ? 'always' : 'user'}>`.
  - Global `@media (prefers-reduced-motion: reduce)` collapses all animations/transitions to `0.01ms`.
  - Help! SVG micro-animations (`sundial-dash`, `sundial-pulse`, `sundial-float`, `sundial-spin`) automatically pause in Minimalistic Mode and reduced-motion.

---

## 4. Shell, Viewport, Layouts & Modes

### 4.1 Viewport Contract (Critical)
- `html, body, #root { height: 100%; width: 100%; margin: 0; }`
- `AppShell` root container MUST use `fixed inset-0 flex overflow-hidden`. **Never use `h-dvh`** — macOS WKWebView misreports `100dvh` when toggling fullscreen, clipping the bottom of the app.
- `<main>` is the single scroll container (`flex-1 overflow-y-auto` with `scrollbar-gutter: stable`). Route transitions reset `mainRef.current.scrollTo({ top: 0 })`.
- **Full-bleed width:** Page containers use `w-full min-w-0` (`px-3 py-4 sm:px-6 sm:py-5`). Never wrap pages in narrow `max-w-[1480px]` or `max-w-5xl` caps (the only intentional reading column is Minimalistic Mode's `960px` on `dashboard`, `settings`, `goals`, `reports`).

### 4.2 Four Home Layouts (`src/lib/layouts.ts` & `src/components/layout/nav.ts`)
Any layout works with any design theme. Minimalistic Mode always forces `classic` sidebar.

| Layout | Navigation Chrome | Home Surface | Notes |
|---|---|---|---|
| **Classic** | Left `Sidebar` (collapsible via `[`) + `Topbar` | Cards: Up next, Goals, Due soon, 4 KPI counts | Always used in Minimalistic Mode |
| **Bento** *(default)* | `TopNav` pills along top (no sidebar) | Asymmetric bento tiles: Next step hero, Overdue, Due this week, Up next, Goal rings, 7-day week strip | Full horizontal canvas |
| **Orbits** | Left `Sidebar` + `Topbar` | Interactive **Orbit Dial** (`Your month in orbit`) + side lists | Supports 4 dial styles & 3 color modes |
| **Dock** | `TopNav` tabs (Home, Plan, Work) + floating `BottomDock` (Personal, Look back, Help!, Settings, quick-add) | Bento-style home | `<main>` adds `pb-28` clearance so dock never covers content (including Calendar & Timeline) |

**Navigation Sections (`NAV_SECTIONS`):**
- `start`: `dashboard` (Home)
- `plan`: `today`, `planner`, `calendar`, `timeline`
- `work`: `tasks`, `projects`, `goals`, `team` *(when `teamMode` on)*
- `personal`: `notes`, `wellness` *(when `wellness` on)*, `finances` *(when `finances` on)*
- `review`: `review` (Look back)
- **Foot (`FOOT_ITEMS`):** `help` (`Help!`), `settings`

### 4.3 Minimalistic Mode (`Alt+M`, `src/minimal-mode.css`)
- **Always accessible:** The `Minimal Off/On` pill (`.eo-mm-toggle`) sits permanently in the top bar — never hidden inside Settings.
- **Calm palette** (when no custom design theme is active): Light `#F6F5F1` bg / `#FCFBF8` card / `#2A2C30` ink / `#2F5B87` primary; Dark `#1D2228` bg / `#252B32` card / `#E4E7EB` ink / `#93B8E0` primary.
- **Zero motion & quiet surfaces:** `animation: none !important; transition: none !important;`, no glass blur, no hard shadows.
- **Comfortable targets:** Buttons `min-height: 2.75rem`, nav/inputs `min-height: 2.5rem`.
- **Responsive grid safety:** All two-column settings/form rows MUST use `minmax(0, 1fr)` and `min-w-0` so controls never overflow offscreen in Minimalistic Mode.

### 4.4 Global Full-Screen Immersion Mode (`Alt+F`, `Esc` to exit)
- Sets `data-immersive="true"` on `AppShell`, hiding Sidebar, Topbar/TopNav, and BottomDock across **every** screen.
- Displays a floating top-right glass pill: **Plan · Notes · Team** *(if enabled)* **| Exit**.
- Full-height workspaces (`NotesPage`, `PlannerPage`, `MyDayPage`, `MindMapView`, `TimelinePage`) expand their height from `h-[calc(100vh-8.5rem)]` to `h-[calc(100vh-2rem)]` (or `min-h-[calc(100vh-2rem)]`) when `fullscreenMode` is active.

### 4.5 Scrollbar Hygiene & Print Stylesheet (`src/index.css`)
- Thin, unobtrusive scrollbars globally (`scrollbar-width: thin`).
- `[role="tablist"]` and `.no-scrollbar` hide WebKit scrollbars so horizontal pills never overlap text.
- **Dropdown over cramped tabs:** Whenever a filter bar has 5+ options inside a narrow pane (e.g., Notes sidebar type filter), use `<NativeSelect>` instead of a horizontal scrolling tab strip.
- Horizontal scrolling tables reserve bottom clearance: `.overflow-x-auto:has(> table) { padding-bottom: 10px; }`.
- **`@media print`:** Forces light color-scheme (`#ffffff` bg, `#111827` text), hides `aside, header, .no-print`, lifts `height: auto !important; overflow: visible !important; max-height: none !important;` on `html, body, #root, main, .max-h-80, .max-h-96, .overflow-y-auto`, and applies `break-inside: avoid` to `.print-card`.

---

## 5. Component & Interaction Specifications

### 5.1 Universal Auto-Expanding Inputs (`<AutoTextarea>`)
- `src/components/ui/auto-textarea.tsx` grows vertically to fit both soft-wrapped lines and explicit newlines (`minRows = 1`, `maxHeight = 320`, `overflowY: auto` only past `maxHeight`).
- **Mandate:** Use `<AutoTextarea>` for **every** title, name, description, and notes field across all dialogs, inline editors, and forms (`TaskDialog`, `ProjectDialog`, `GoalDialog`, `QuickAddDialog`, `QuickCaptureBar`, `PersonDialog`, `Meetings`, `Feedback`, `PlannerPage`, `NotesPage`). Never use single-line clipped `<Input>` or fixed-row `<Textarea>` for titles or descriptions.
- **First-screen Description:** Every task creation entry point (`QuickCaptureBar`, `QuickAddDialog`, `TaskDialog`, `PlannerPage`) exposes a Description field immediately on first entry.

### 5.2 Progress Control & Fraction Entry (`ProgressControl.tsx`)
- Supports both slider/percentage (`0–100%`) and **fraction input** (`20/100` → auto-computes `20%` and stores `progressCurrent: 20`, `progressTarget: 100`), ideal for books, modules, or chapters.

### 5.3 Fullscreen Visual Wrapper (`FullscreenWrap.tsx`)
- Renders an **icon-only** (`Maximize2` / `Minimize2`) button in the top-right corner of charts, dials, timelines, and canvases (no text label) so users can capture clean full-screen screenshots for reports.

### 5.4 Orbit Dial (`HomeLayouts.tsx` & `orbitLayout.ts`)
- **Geometry:** `600×600` SVG (`cx=300, cy=300`), 3 concentric rings:
  - Ring 0 (`r = 96`, max 6): *Overdue & today* (`daysUntil <= 0`)
  - Ring 1 (`r = 168`, max 10): *This week* (`1..7d`)
  - Ring 2 (`r = 240`, max 12): *Later this month* (`8..31d`)
- **4 Visual Styles (`orbitDialStyle`):** `thermal` *(default, Option A — warm radial heat bands)*, `quadrant`, `risograph`, `cockpit` *(dark high-contrast instrument dial)*.
- **Priority Shapes (`OrbitShape`):** `critical` = Diamond (`◆`), `high` = Triangle (`▲`), `medium` = Circle (`●`), `low` = Rounded Square (`■`). Overdue tasks receive a dashed crimson halo (`#e11d48`, `strokeDasharray="4 3"`).
- **Color Modes:** `Project`, `Goal`, or `Urgency` (hue-separated Red/Blue/Green/Violet).
- **Collision-Free Labels (`placeOrbitLabels`):** 2D AABB solver guarantees zero overlap with the Sun, ring badges, markers, or other labels; `auto` mode automatically drops secondary metadata (`sparse`) when crowded.

### 5.5 Notes (`NotesPage.tsx` & `NoteTextEditor.tsx`)
- **Collapsible Search/List Pane:** `PanelLeftClose` toggle sits directly beside the `Search notes…` input; collapsing gives full-width writing immersion.
- **Type Filter:** Uses `<NativeSelect>` (`All`, `Project`, `Goal`, `Task`, `People`, `Personal`).
- **Full-Height Editor:** `fillHeight` stretches the page to the bottom of the viewport.
- **Full Width:** text runs to the right edge in every mode. Never give `.note-page` a reading-width limit (Minimalistic Mode's `72ch` paragraphs are switched off there).
- **Line Numbers (`LineNumbers.tsx`):** one per line as shown, in the left margin, on by default, toggled with `#` (`orbit:ui:note-line-numbers`). Drawn beside the text: never selected, copied, saved or printed.
- **Full Screen:** `noteFullscreen` in `ui.ts` pins the same card over the window (`z-45`, under dialogs, menus and toasts), so the text, cursor and undo are kept. `Esc` leaves (`Alt+F` too, when not typing).
- **What you see is what you get:** one page, no Preview, no codes. Toolbar: Undo, Redo, style box, Bold, Italic, Underline, Strikethrough, Text colour, Highlight, Bullets, Numbers, Checklist, Web link, Link to your work, Image, Table, Quote, Line, Code, Code block, Clear formatting. On phones it is one row that scrolls sideways. Links, tables and pictures show their own bar when selected. Typed `*`, `_`, `#` and `>` stay as typed; only `- `, `1. ` and `[ ] ` start a list.
- **Editor Undo/Redo:** The editor's own history (`Ctrl/⌘+Z`, `Ctrl/⌘+Y`, `⇧⌘Z`, toolbar buttons), kept apart from the app-wide one while you type.
- **Line Spacing:** `.note-page` uses `line-height: 1.4` and almost no gap between paragraphs, so Enter never opens a space.
- **Copying Pictures:** always through `copyPicture` (`src/lib/pictures.ts`), PNG only. The browser's own Copy Image also writes the picture's `data:` address as text, so `PictureMenu` replaces the right-click menu on note pictures (`data-picture` marks others).
- **Export:** `NoteExportMenu` in the note's header: `.docx` with pictures, or `.txt`.
- **Images & Lightbox:** Pasted/uploaded images (max 2 MB) save to Dexie `blobs` as `orbit-blob://<id>`, show on the page, and open full size on a double-click.
- **Knowledge Graph:** `[[` autocomplete links Goals, Projects, Tasks, People, Teams, and Notes; `@` mentions populate `@Asks` with 1-click `+ Task`; `Promote tasks` converts `- [ ]` lines into real tasks.

### 5.5b Black Lines and Boxes
`settings.blackLines` sets `data-black-lines` on `<html>`, which turns `--border` black (white in dark mode) over every theme. Draw lines with `border-border`, `border-input` or `var(--border)`, never a fixed grey, and never fill a control with `--border`.

### 5.5a Deleting
- **Bin:** `<DeleteButton label onClick>` on every card and row of a goal, project or note, and on Planner cards. Always visible (phones have no hover), muted, red when pointed at. A card that is itself a button gets the bin as a sibling, never inside.
- **Warning:** always `ConfirmDialog`, opened through `askDelete…` in `src/lib/deleteActions.ts`. Title names the thing (`Delete the goal “X”?`), one line says what is kept, one line says `Ctrl+Z` (`⌘Z` on a Mac) or Undo brings it back. Cancel has the focus; Delete is `variant="destructive"`.
- **Message:** `Deleted …`, `Press Ctrl+Z to bring it back`, and an Undo button, for 12 seconds.

### 5.6 Planner Canvas & Mind Map
- **Planner Canvas (`#/planner`, `G B`):** Infinite dot-grid whitespace whiteboard with Goals → Projects → Sub-projects → Tasks cards, smooth Bézier hierarchy connectors, drag-to-position, drag-to-reparent (with cycle guard), double-click quick add, and a live Characteristics Inspector.
- **Mind Map (`MindMapView.tsx` & `mindMapLayout.ts`):** XMind/Miro-inspired non-overlapping **Goal islands** + dedicated **Team & People** island + Standalone island, with Balanced and Tree layouts, collapse/expand, search highlight, and inline `[[link]]` cross-edges.

### 5.6a Drag Choices & Planner Entry
- When one drop place can mean two things, show both as labelled zones (`GoalZone`: **Move to this place** / **Merge into …**). Never guess from pointer position alone. A merge always opens `MergeDialog` first, and every drag action also has a button.
- `PlannerButton` (tinted pill, icon only below `sm`) stays in `Topbar` and `TopNav` on every page and in Minimalistic Mode.

### 5.7 Toasts & Shortcut Confirmation (`Toaster.tsx`)
- Bottom-right toast notifications confirm every applied keyboard shortcut (`shortcutToasts` setting, default `true`, `2400ms` duration). Users can disable shortcut toasts in **Settings → Appearance**.

### 5.8 Routines & Routine Editor (`RoutinesPage.tsx`, `RoutineEditor.tsx`)
- Built-in and custom routines use the same 8 categories, fixed Okabe-Ito hexes and icons (`ROUTINE_CATEGORIES`). There is no color picker: colors carry meaning.
- Evidence labels are `D / A / R`; anything the person edits or writes becomes `Y` (**Yours**), so no edit ever carries a historical claim.
- Times are picked from lists in five-minute steps, never typed. A time is one line shared by two blocks, so the day cannot get a gap. Under 7h of sleep shows a plain warning and disables **Save routine**.

### 5.9 Read-Only Calendar Events
- Imported events are neutral surfaces with a **dashed** border and the calendar's color as a thin left edge. They must never look like a task: no checkbox, no drag handle, no priority dot. Events are opaque so routine bands do not show through their text.
- All-day events are one row of chips above the Today grid.

### 5.10 Daily Wisdom Pop-Up & Quiet Pin (`WelcomeQuoteDialog.tsx`, `PinnedWisdom.tsx`)
- Heart button (`aria-pressed`), **Daily wisdom | Saved favorites** switch, and a `<NativeSelect>` format filter. The main button stays **Let's go!!!**.
- The pin is one line of small muted italic text, cut off with an ellipsis, in the Today header or Focus mode. Off by default; never shown in Minimalistic Mode or in print.

### 5.11 Evening Shutdown (`#/shutdown`)
- Four steps in one card, one filled button (**Next**, then **Close the day**), any step reachable at any time. No scores or streaks, and an empty day is worded kindly. Roll-over always offers Undo.

### 5.12 Executive Brief & Print Sheets (`ExecutiveBriefDialog.tsx`)
- The brief is paper: fixed light colors in every theme. RAG status always pairs a **shape and a word** with its color (circle On track, triangle At risk, square Off track). Lists are capped (`BRIEF_LIMITS`) so it fits one A4 page.
- For any page made for paper, render it into a `.print-sheet` portal and set `data-print-sheet` on `<html>` while its dialog is open; everything else is hidden in print.

### 5.13 Sync Folder Review (`SyncDialog.tsx`)
- Nothing merges before the person has seen it. Each record gets a pill with a word (**New / Changed / Deleted**), its title, and what changed ("Due: 21 Feb → 5 Jan").
- One filled button (**Smart Merge**), a quiet **Not now**, and a checkbox for deletions. A toast with **Undo** follows every merge.

### 5.14 Full-Screen Immersion & Page Actions
- `PageHeader` keeps its buttons clear of the floating Plan / Notes / Exit pill. Pages with their own header must do the same.

### 5.15 Completed Tasks (`CompletedTasks.tsx`)
- A calm read-only table: date completed, task, project, priority, due, and **On time** or **N days late** in words, never color alone. Phones show the date and task, with project and result under the title.
- The period is one `<NativeSelect>`; **Choose dates** opens two date boxes filled with the period already on screen. The capture bar and task filters are hidden here. **Export to Excel** always matches the list on screen.

### 5.16 Handover (`HandoverDialog.tsx`, `HandoverImportDialog.tsx`)
- The button is always called **Hand over** (`FileOutput` icon; icon only on goal cards, with a tooltip). One filled button, **Excel file**, because that is the file to import; **Text file** and **Copy text** stay quiet.
- Counts come first, in one sentence. A note that starts unticked says why beside its title.
- The import dialog always says what is added, what is already here, and that nothing else changes. A toast with **Undo** follows.

### 5.17 Lessons From the 2.7.0 Stress Test
- **Typing in a live form:** a field that saves while it is typed in keeps its own draft (`DraftInput`, `DraftTextarea`), or the cursor jumps to the end. Half-typed dates and fractions are not saved. In-place renames use `RenameInput`: Enter or leaving saves, Escape cancels.
- **Top menu:** pages that do not fit go under **More**. Nothing may be cut off or unreachable at any width.
- **Names from people are long:** in a row, give the name `min-w-0 truncate` and a `title`; give a pill `max-w-full`. Dialog footers wrap.
- **Native selects:** the arrow is set inline in `NativeSelect`, so a caller's background class cannot move it onto the text.
- **Routines behind a day:** routine blocks are a background. They never take width from tasks, and never catch a click or a drag. Morning, Afternoon and Evening labels show only without a routine.
- **Orbit dial, quadrant style:** goal names use `placeSectorNames`; a name with no free spot is left out.
- **Phone menu:** Escape, the shade and opening any page all close it.
- **Shortcuts in text:** use `shortcutText('Z')`, which reads ⌘Z on a Mac and Ctrl+Z elsewhere.

### 5.18 Working Space Comes First
The person's rule: tighten every page so there is more room to work.
- **Page heading:** one `PageHeader` row. `description` is for facts (counts, the date). `guide` is for explanations.
- **Guiding text** is off by default. Mark any new explanation with `data-guide`, or use `hint` on a `Field` or a setting `Row`. Never mark warnings, errors, results of a choice, or empty pages.
- **Tall panels** use `ref={fillHeight}` and `h-[var(--fill)]` with a minimum height, never `calc(100vh - …)`. A line under the panel carries `data-below-fill`.
- **Lists** show names first. Anything more is a setting.
- **Page gaps** are `gap-3` and `space-y-3`; cards use `px-4`.
- **Outlines stay inside** a scrolling list or `overflow-hidden` box, which trims anything drawn past its edge: use `ring-inset`, or a negative `outline-offset`. The `edges` part of the browser test checks this.

### 5.19 Shortcuts on Screen (`KeyHints.tsx`, `keyTargets.ts`)
- The person's rule: Command or Ctrl shows a shortcut for every visible option, from anywhere in the app.
- Any real control (`button`, link, field, or an element with a `role`) takes part by itself. Never make a bare `div` clickable. A canvas card needs its attribute in `CONTROLS`.
- A button with a lasting shortcut also carries `data-keys` (`"G D"`, `"mod K"`, `"alt M"`, `"shift D"`): a filled badge. Letters given for the moment are outlined.
- Badges are drawn above the page, never on each other or off screen. `data-keys-inset` keeps room for another control in the row.
- A shortcut with no button goes in the strip at the bottom.
- The `hints` part of `tests/e2e-interactivity.test.mjs` checks every page: add new pages to its list.
