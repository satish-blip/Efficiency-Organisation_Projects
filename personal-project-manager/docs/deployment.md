# Deployment guide

## GitHub Pages (this repository)

The repository publishes GitHub Pages straight from the `main` branch root, with no Actions
workflow. Orbit's production build is committed in `personal-project-manager/app/`, so merging to
`main` is all it takes to go live at:

https://satish-blip.github.io/Efficiency-Organisation_Projects/personal-project-manager/app/

To publish a change:

```bash
cd personal-project-manager
npm install
npm run build:all          # refreshes app/ and download/orbit-standalone.html
git add app download src
git commit -m "Orbit: <change>"
git push                   # then merge the pull request into main
```

Why it works on a sub-path: the build uses a relative base (`base: './'`) and hash routing
(`#/tasks`), so no server rewrites are needed. The service worker (`app/sw.js`) is scoped to
`app/` and precaches every asset; new versions activate automatically on the next visit.

The folder URL (`…/personal-project-manager/`) serves the Vite source `index.html`, which
redirects to `app/`.


## Another static host (Netlify, Vercel, S3, Azure Static Web Apps, nginx)

Upload the contents of `app/` to any folder. No server configuration is required. Serve over
HTTPS so the service worker and install prompt work (localhost is also allowed).

## Your own GitHub Pages site from a fork

1. Fork the repository.
2. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root**.
3. Open `https://<you>.github.io/<repo>/personal-project-manager/app/`.

## Offline standalone build

```bash
npm run build:standalone
```

This builds with `vite-plugin-singlefile`: every script, stylesheet, font and icon is inlined
into `download/orbit-standalone.html` (about 1.8 MB, 0.6 MB gzipped). The standalone mode also:

- skips the PWA plugin and service worker (they cannot run from `file://`);
- replaces the favicon with an inline data URL;
- keeps the in-memory IndexedDB fallback, persisted through LocalStorage snapshots, for browsers
  that block IndexedDB on local files.

Share the file by email, Teams or a USB stick; recipients just open it.
