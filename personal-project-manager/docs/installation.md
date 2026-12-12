# Installation guide

There are three ways to use Orbit. None needs a server or an account.

## 1. Use the hosted app (recommended)

Open https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/app/

To install it as an app (own window, dock/taskbar icon, works offline):

- **Chrome / Edge (Windows, macOS, Linux, ChromeOS):** click the install icon in the address bar,
  or **Settings → Install app → Install** inside Orbit.
- **Android (Chrome):** menu → **Install app**.
- **iPhone / iPad (Safari):** Share → **Add to Home Screen**.

After the first visit the service worker caches the app, so it opens with no connection.

## 2. Use the offline single file

Download [`download/orbit-standalone.html`](../download/orbit-standalone.html) and open it by
double-clicking. Everything (code, styles, fonts, icons) is inside that one file.

Notes:

- Data is stored per browser and per file location. If you move the file, the browser treats it as
  a new app: export a JSON backup first and import it after moving.
- Chrome, Edge and Firefox store data in IndexedDB for local files. If a browser blocks IndexedDB
  for local files, Orbit switches to *compatibility storage* (shown in the top bar) and keeps your
  data in LocalStorage snapshots instead, so it still persists between sessions.
- The single file does not register a service worker and cannot be installed as a PWA; use the
  hosted app for that.

## 3. Run from source

Requirements: Node.js 20 or newer (tested with Node 22) and npm.

```bash
git clone https://github.com/satish-blip/Efficiency-Organisation_Projects.git
cd Efficiency-Organisation_Projects/personal-project-manager
npm install
npm run dev
```

Open http://localhost:5173. Changes hot-reload.

Production builds:

```bash
npm run build:pages        # PWA build into app/
npm run build:standalone   # single file into download/orbit-standalone.html
npm run preview -- --mode pages   # serve app/ at http://localhost:4173
```

## Moving data between devices

1. On the old device: **Settings → Data & backups → JSON backup**.
2. On the new device: **Settings → Data & backups → Import file**, choose the JSON, then **Merge**
   (keep both) or **Replace all**.

CSV import accepts a tasks file (needs a `title` column) or a projects file (needs a `name`
column). Column names match the CSV export, so the easiest template is an exported file.
