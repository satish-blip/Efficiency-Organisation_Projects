# Sundial — Mandatory Engineering Rules & Verification Playbook

> **Governance contract for every future change.** Any developer or AI agent modifying `personal-project-manager/` MUST follow these 20 non-negotiable rules and complete the verification checklists before committing or tagging a release.

---

## Section A — 20 Non-Negotiable Engineering Rules

### Identity & Data Safety
1. **Never change `identifier`:** `io.github.satishblip.orbit` in `desktop/src-tauri/tauri.conf.json` and IndexedDB name `"orbit"` in `src/db/database.ts` are permanent. Changing them orphans existing users' IndexedDB and `Backups/` folders.
2. **Additive Dexie schema only:** Never rename or delete tables or fields in place. Always add a new `.version(N)` block in `database.ts`.
3. **Backward-compatible backups:** `importBackup()` must always accept backups of every earlier version (v1 to v5), including legacy inline `data:` image URLs and absent Team/Wellness tables.
   - **Finances:** never write a readable amount, payee or name outside the sealed rows: not in localStorage, an Undo label, a log or a file name. Use made-up figures only in tests, examples and screenshots.
4. **Brand hygiene:** Every user-facing string, heading, title, tooltip, and release note must say **Sundial** — never `SS`, `Sundials and Sticks`, or `Orbit` (except in legacy-app migration notices).

### Layout, Viewport & Modes
5. **Never use `h-dvh` for the app shell:** `AppShell` must stay `fixed inset-0 flex overflow-hidden` with `html, body, #root { height: 100%; width: 100%; margin: 0; }`. `h-dvh` breaks in macOS WKWebView fullscreen.
6. **Full-bleed pages:** Never wrap main pages in narrow `max-w-[1480px]` or `max-w-5xl` containers. Use `w-full min-w-0` so tables, boards, notes, and canvases use the full viewport width.
7. **Minimalistic Mode grid safety (`Alt+M`):** Every two-column settings/form layout must use `minmax(0, 1fr)` and `min-w-0` so controls never clip offscreen when Minimalistic Mode's `960px` column and `44px` hit targets are active. Keep the `Minimal` toggle visible in the top bar at all times.
8. **Global Full-Screen Immersion (`Alt+F`):** Every new full-height workspace must respect `useUI((s) => s.fullscreenMode)` and expand cleanly to `calc(100vh - 2rem)` when immersive mode is on.
9. **Dock layout clearance:** Ensure every page works cleanly in all 4 layouts (`classic`, `bento`, `orbits`, `dock`), especially Calendar and Timeline with `BottomDock` (`pb-28`).

### Scrollbars & Controls
10. **Zero overlapping scrollbars:** Hide WebKit scrollbars on `[role="tablist"]` / `.no-scrollbar`, keep `.overflow-x-auto:has(> table) { padding-bottom: 10px; }`, and keep `main { scrollbar-gutter: stable; }`.
11. **Dropdowns over cramped tab strips:** Whenever a filter bar has 5+ options inside a narrow pane, use `<NativeSelect>` rather than a horizontally scrolling tab strip.
12. **Icon-only visual fullscreen button:** Fullscreen toggles on charts/dials/timelines (`FullscreenWrap`) use an icon-only top-right button with a tooltip — no text label.

### Inputs, Editing & Universal Shortcuts
13. **`<AutoTextarea>` everywhere:** Use `<AutoTextarea>` (`src/components/ui/auto-textarea.tsx`) for all titles, names, descriptions, and notes in dialogs and inline forms. Never use fixed-row `<Textarea>` or clipped single-line `<Input>` for titles/descriptions.
14. **First-screen Description:** Every task creation surface must include a Description field on the initial screen.
15. **Notes are one page, stored as Markdown:** `NoteTextEditor` shows formatted text only; people never see codes. `src/lib/noteDoc.ts` reads and writes the stored Markdown: blocks that were not edited go back character for character, so older versions, backups and `[[links]]` keep working. A new kind of formatting needs a round trip in `tests/note-doc.test.mjs`. Programmatic edits must keep the cursor and scroll position.
16. **Universal `Ctrl/⌘ + Z, Y, C, V, S`:** Never break undo/redo/copy/paste/snapshot in Notes, Planner, Tasks, Projects, or standard inputs (including macOS physical `Ctrl` fallback and `⌘Y` redo). Trigger bottom-right confirmation toasts respecting `settings.shortcutToasts`.
16a. **Every delete warns and can be undone:** Go through `askDelete` / `askDeleteGoal|Project|Note|Tasks` (or `useDraftDelete` inside an unsaved form), never a bare `db.x.delete()`. The delete itself uses `removeWithUndo` (`src/db/removal.ts`), listing every row it drops or edits, so Ctrl+Z restores all links. `tests/delete-undo.test.mjs` compares every table before and after. Promise Ctrl+Z only where it works.

16b. **Encrypted sections stay encrypted:** Anything private goes through a vault (`src/lib/vault`, see `docs/passwords.md`). Its tables belong in `SEALED_TABLES`, so no restore, merge or Start fresh deletes or replaces them. Never put names, sites or amounts in an undo label, a toast after a lock, the address bar, `LocalStorage` or the command palette. Copy secrets only with `copySecret`.

### Progress Math, Dates & Scaling
17. **Partial `%` roll-up & local dates:**
    - `goalProgress()` and `projectProgressMap()` must always use `taskCompletion(t)` (partial `%`, never binary 0%/100%) and roll up non-cancelled sub-projects.
    - Never use UTC `.toISOString().slice(0, 10)` for local calendar dates — always use `localDayOf()` / `format(d, 'yyyy-MM-dd')`.
18. **Linear `O(n)` scaling:** All dashboard, metrics, and briefing functions must remain `O(n)` (`< 50ms` at 20,000 tasks). Store binary/image attachments out-of-line in Dexie `blobs` (`orbit-blob://<id>`).

### Security, Privacy & Desktop
19. **Strict security & privacy defaults:**
    - Keep Tauri CSP enabled in `tauri.conf.json`.
    - Keep `FORBID_ATTR: ['style']` and remote-image blocking in `src/lib/markdown.ts` (never regex-mutate HTML after DOMPurify).
    - Keep `remoteFonts` off by default in desktop & standalone builds.
    - Keep `open_release_page` and `attachments.ts` URL allowlists intact.
20. **Fast, cancellable desktop updates & clean macOS close:** Keep `PendingUpdate` cached in Rust, keep `cancel_app_update` wired to `tokio::select!`, and never remove the macOS fullscreen-safe `HIDE_GEN` + `app.hide()` close handler.

---

## Section B — The Generalization Mandate

> **Whenever you fix a UI, layout, input, or interaction defect on one screen, audit the entire codebase for the same pattern and fix every instance in the same release.**

Examples from Sundial's history:
- Fixing a clipped title input in one dialog → sweep every dialog and replace with `<AutoTextarea>`.
- Fixing a scrollbar overlapping text in Notes → audit all `[role="tablist"]`, tables, and panes across the app.
- Fixing `Ctrl+Z` in Notes → ensure universal `Ctrl/⌘+Z/Y/C/V` across Notes, Planner, and all inputs.

---

## Section C — Verification Checklists

### 1. Pre-Change Checklist
- [ ] Read [`STYLE_GUIDE.md`](STYLE_GUIDE.md) and [`ARCHITECTURE_AND_PRODUCT_SPEC.md`](ARCHITECTURE_AND_PRODUCT_SPEC.md) for the area you are changing.
- [ ] Check whether the change affects all 4 layouts (`classic`, `bento`, `orbits`, `dock`), Light + Dark mode, Minimalistic Mode (`Alt+M`), Full-Screen Immersion (`Alt+F`), and `@media print`.
- [ ] If fixing a UI defect, check if the same pattern exists in other pages/dialogs (Generalization Mandate).

### 2. Pre-Commit Verification Commands
Run from `personal-project-manager/`:
```bash
npm run typecheck
npm run build:all
node --test tests/security-scaling.test.mjs tests/handover.test.mjs tests/note-doc.test.mjs
node --test tests/vault.test.mjs
node tests/e2e-interactivity.test.mjs   # the built app in a real browser, after build:pages
```
If Rust files in `desktop/src-tauri/` were touched:
```bash
node desktop/scripts/prepare-frontend.mjs
cargo test --manifest-path desktop/src-tauri/Cargo.toml
```
- [ ] `npm run typecheck` passes with 0 errors.
- [ ] `npm run build:all` updates both `app/` (Web PWA) and `download/orbit-standalone.html` (Standalone + Desktop source) — both committed to Git.
- [ ] After a change in `../actuarial-flow-studio/src/studio` (the Flowcharts editor, shared with Flow Studio): run its `npm test`, and `npm run build:all` in **both** folders.
- [ ] All tests in `tests/security-scaling.test.mjs` pass (60/60+).
- [ ] `node tests/e2e-interactivity.test.mjs` passes: no console error, page error or sideways overflow in any part.

### 3. Release & Live Verification Checklist (when shipping a new version)
- [ ] Bump `"version"` in `personal-project-manager/package.json` (Tauri reads `../../package.json` automatically).
- [ ] Update `personal-project-manager/agent-context/AUDIT_AND_CHANGES_LOG.md` with the release summary.
- [ ] Commit, run `git pull --rebase origin main`, and push `main` (`git -c http.version=HTTP/1.1 push origin main`).
- [ ] Start the release: push the tag `Sundial-vX.Y.Z`, **or** open Actions › Sundial desktop apps › **Run workflow** (it reads the version and creates the tag). **Never publish a release by hand on the Releases page:** releases here are immutable, so an empty one can never receive its installers and its tag is used up.
- [ ] Verify GitHub Actions workflow completes green (`mac` + `windows` jobs).
- [ ] Verify live `latest.json` and installer URLs return HTTP 200 and match `X.Y.Z`.
