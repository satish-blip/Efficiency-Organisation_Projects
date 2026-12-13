# Design themes

Ten selectable design themes shared by every tool in this repository, plus each tool's own original look ("Classic", the default).

| Theme | Family | Source |
|---|---|---|
| Monolith Signal | swiss | Style guide set 1 |
| Boardroom Confetti | editorial | Style guide set 1 |
| Dial-Up Deluxe | window | Style guide set 1 |
| Moss and Linen | organic | Style guide set 1 |
| Petri Dish | cell | Style guide set 1 |
| Chrono Swiss | swiss | Style guide set 2 |
| Marginalia Boardroom | editorial | Style guide set 2 |
| Phosphor & Putty | window | Style guide set 2 |
| Travertine & Moss | organic | Style guide set 2 |
| Specimen Lab 04 | specimen | Style guide set 2 |

Every theme has a light and a dark palette, so each tool's existing light/dark switch keeps working.

## Where people choose a theme

| Tool | Picker |
|---|---|
| Landing page (`index.html`) | 🎨 button in the header |
| Team OS (`team-management-system/web/`) | **Settings** module (⚙ in the top bar, or `g` then `s`) |
| Orbit (`personal-project-manager/`) | Settings → Appearance → Design theme |
| Learn SAS in 3 Hours (`learn-sas-in-3-hours/`) | 🎨 button in the top bar |

The choice is stored in `localStorage` under `eo-design`, so on the same site one choice applies to every tool. Picking **Classic** removes it.
The SAS printable A4 cheat sheet keeps its print layout and is not themed.

## How it works

- `tokens.mjs` holds the colours, fonts, radii and shadows for each theme. This is the only file to edit.
- `build.mjs` generates each tool's CSS (mapped onto that tool's own CSS variables) and the small picker runtime (`runtime.js`):
  - landing page and Team OS: inlined between `eo-design:begin` / `eo-design:end` markers, so both stay single self-contained files and the Team OS "Download app" copy includes the themes;
  - SAS course: `css/design-themes.css` and `js/design-themes.js`;
  - Orbit: `src/design-themes.css` and `src/lib/designThemes.ts`.
- A theme sets `data-design="<id>"` on `<html>`; with no attribute every tool looks exactly as before.
- The `family` field picks the signature touches (window title bars and hard shadows, mono labels, serif card titles, pill buttons, and so on).

```bash
node shared/design-themes/build.mjs
cd personal-project-manager && npm run build:all   # rebuild Orbit's app/ and standalone download
```

Theme fonts load from Google Fonts when a theme is chosen. Offline, colours, shapes and layout still apply and text falls back to system fonts; the Orbit PWA caches the fonts after first use.
