# Minimalistic Mode

An ADHD-friendly focus mode shared by every tool in this repository. It cuts visual noise, decision fatigue and
interruptions without removing anything: decorative chrome is hidden, secondary controls move behind an
**Advanced options** disclosure, and every primary input, action, output and error stays in reach.

With the mode **off**, every tool looks and behaves as it did before; the only addition is the toggle itself.

## Using it

- Click **Minimalistic Mode** in a tool's header (Orbit also has a switch in Settings → Appearance).
- Or press **Alt+M** (Option+M on a Mac) anywhere outside a text field.
- Or add `?minimal=1` (or `?minimal=0`) to a tool's address.

The choice is stored in `localStorage` under `eo-minimal`, so one switch applies to every tool on the same site. It
works with all ten design themes and with light and dark.

## What changes when it is on

| Tool | Changes |
|---|---|
| Landing page | One column at 65 characters wide. Kicker line, feature pills, folder names, numbers and the "Next tool" placeholder are hidden. Each card shows one primary button, and its other links sit under **More**. |
| Team OS (`team-management-system/web/`) | Tagline, tag and keyboard hints are hidden, and the header actions move under **App options**. The sidebar shows plain titles only. Section numbers are hidden, each page keeps its primary button, and the other buttons sit under **More actions**. The dashboard starts with **Your next step** (overdue work first, then the next 7 days); KPIs, health, workload, deadlines and risks are under one disclosure. List filters and view switches sit under **Filters and views**, which stays open while you filter. New-record forms keep a draft, with **Discard draft** and Undo. Deletes, purges, resets, snapshot restores and org-chart moves skip the `confirm()` pop-up and offer an exact Undo instead. |
| Team OS full-stack (`team-management-system/frontend/`) | The toggle sits in the sidebar (and in the header on phones). Dashboards keep their headline numbers, and charts, lists and feedback move under a disclosure. Layout is one column, with larger targets and no keyboard hints. |
| Learn SAS (`learn-sas-in-3-hours/`) | The top bar keeps the title, progress and toggle. Datasets, Cheat sheet and Design theme move into **Advanced options** in the sidebar. The home page shows one **Continue** button, and the other routes and stats are under disclosures. Lessons are one column at 70 characters, and Run is the single primary action. Code in every editor is kept as a draft per lesson and exercise, and so are unsubmitted assessment answers. Reset, Solution, templates and **Reset Progress** offer Undo instead of a pop-up. **Copy output** gives a "Copied" confirmation. The Datasets window closes with Escape. |
| Orbit (`personal-project-manager/`) | The dashboard opens with **Your next step**: 3 tasks and a **Start focus** button. Stats and charts sit under one disclosure, and the sample-data banner and secondary actions are tucked away. The sidebar shows Dashboard, Projects, Tasks and Focus, with the rest under **More views**. The task form shows Title, Description, Status, Project and Due, plus a read-only priority. The other 13 controls sit under **Advanced options** with a summary of what is set. New-task drafts survive a reload. The filter bar keeps search, and everything else sits under **Filters and sorting**. Quick add shows its instructions as visible text. framer-motion is switched off, and the glass blur and hard theme shadows are removed. |
| SAS A4 cheat sheet, communication PDF | Unchanged on purpose: one is a print layout, the other is a PDF with no interface. |

Every tool also gets a calm off-white and charcoal palette (light) or soft slate (dark). Text contrast is above 6.5:1. When
a design theme is chosen, its fonts and accent stay, and its background patterns, gradients and hard shadows go.
Targets are at least 44 px, body text has a 1.6 line height, focus rings are 3 px, and all animation and transition is off.

Separately from the mode, every tool now respects the operating system's **reduce motion** setting.

## Autosave rules

- Only while the mode is on. Drafts are kept under `eo-draft:<tool>:<form>` and cleared when the form is saved.
- A 600 ms debounce, with a calm "Saved" note that clears after 2 s. Nothing happens on a timer, and no form times out.
- Never saved: `password`, `file` and `hidden` inputs; any field whose name matches password, secret, token, API key or
  credential; fields marked `data-eo-nosave`; Orbit attachments.
- Drafts over 50 KB are skipped with a quiet note. A full or blocked `localStorage` never breaks the page.

## How it is built

| File | Role |
|---|---|
| `palette.mjs` | Storage key, draft limits and the calm light and dark palettes (the only place for colours). |
| `runtime.js` | Vanilla runtime `window.EOMinimal`: toggle sync, Alt+M, `?minimal=`, `adv()` disclosures, `undo()` bar, `draft()` / `autosave()`. Loaded in `<head>`, so it applies before first paint. |
| `base.css` | Shared pieces for every tool: the toggle, `.eo-adv` disclosures (`display: contents` when the mode is off, so the layout is unchanged), `.eo-min-only` / `.eo-min-hide`, the Undo bar, focus ring, the motion switch-off and the reduced-motion rule. |
| `tools/*.css` | Each tool's own layout rules, written against that tool's existing classes and CSS variables. |
| `react/minimalMode.tsx` | `useMinimalisticMode()`, `<MinimalisticModeToggle>`, `<AdvancedOptions>`, `useToolAutosave()`, `<SavedIndicator>`. Used by Orbit and the Next.js app. |
| `react/minimalModeScript.ts` | The zero-flash `<head>` script, kept in its own module so a Next.js server layout can import it. |
| `build.mjs` | Generates all of the above into each tool. |

```bash
node shared/minimal-mode/build.mjs
cd personal-project-manager && npm run build:all   # rebuild Orbit's app/ and offline download
```

The landing page and Team OS stay single self-contained files: the CSS and runtime are inlined between
`eo-minimal:begin` / `eo-minimal:end` markers, so Team OS's **Download app** copy includes the mode.

## Tests

```bash
node shared/minimal-mode/tests/minimal-mode.test.mjs
```

It uses an existing Playwright install, so no dependency is added to the repo, and serves the repository root itself.
There are 45 checks. Every tool is checked for: off by default; toggling on and off; persistence across a reload, applied
before first paint; Alt+M, including while typing; `?minimal=`; blocked storage; and reduced motion. Shared checks cover
one switch for all tools, sensitive-field exclusion, the size limit and full storage. Each tool's checks cover its core
action in both modes, draft restore, Discard and Undo, Advanced options with Escape, Undo instead of `confirm()`, and
`confirm()` still appearing with the mode off.
