/**
 * Sundial build configuration.
 *
 * Three modes share one source tree:
 *  - development (`npm run dev`): hot-reloading dev server.
 *  - pages (`npm run build:pages`): multi-file PWA build written to `app/`, served by GitHub Pages.
 *  - standalone (`npm run build:standalone`): one self-contained HTML file written to `download/`,
 *    with every script, style, font and icon inlined so it runs offline from disk (file://).
 */
import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';

/** One version for the web app and the Mac app (desktop/src-tauri/tauri.conf.json reads the same file). */
const APP_VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

/**
 * The Mac and Windows apps' security rules (what may run, load or be contacted) for the web builds too,
 * so nothing on the page can send data to another site. A page cannot set frame-ancestors for itself.
 */
const contentSecurity = (): PluginOption => ({
  name: 'sundial-content-security',
  apply: 'build',
  transformIndexHtml: {
    order: 'pre',
    handler: () => {
      const conf = JSON.parse(readFileSync(new URL('./desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as { app: { security: { csp: string } } };
      const content = conf.app.security.csp.split(';').filter((x) => !x.trim().startsWith('frame-ancestors')).join(';').trim();
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }];
    },
  },
});

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  const plugins: PluginOption[] = [react(), tailwindcss(), contentSecurity()];

  if (standalone) {
    plugins.push(viteSingleFile({ removeViteModuleLoader: true }));
  } else {
    plugins.push(
      VitePWA({
        // 'prompt': a new version waits until the person presses Reload on the in-app message (main.tsx).
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Sundial',
          short_name: 'Sundial',
          description: 'Offline-first projects, tasks, goals, notes and time tracking for one professional.',
          theme_color: '#5b5bd6',
          background_color: '#0b0b0f',
          display: 'standalone',
          orientation: 'any',
          start_url: './',
          scope: './',
          categories: ['productivity', 'business'],
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            { name: 'Focus mode', url: './#/focus', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
            { name: 'Tasks', url: './#/tasks', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // Design-theme web fonts load from Google Fonts on demand; keep them for offline use.
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: { cacheName: 'design-theme-fonts', expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
            },
          ],
        },
      }),
    );
  }

  return {
    base: './',
    publicDir: standalone ? false : 'public',
    plugins,
    define: { __STANDALONE__: JSON.stringify(standalone), __APP_VERSION__: JSON.stringify(APP_VERSION) },
    resolve: {
      // Files outside this folder use this app's React and icons.
      dedupe: ['react', 'react-dom', 'lucide-react'],
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // The flowchart editor is shared with the standalone Flow Studio and lives in its folder.
        '@studio': fileURLToPath(new URL('../actuarial-flow-studio/src/studio/index.ts', import.meta.url)),
        // The standalone file has no service worker: point the PWA registration at a no-op.
        ...(standalone ? { 'virtual:pwa-register': fileURLToPath(new URL('./src/lib/pwaStub.ts', import.meta.url)) } : {}),
      },
    },
    build: {
      outDir: standalone ? 'download' : 'app',
      emptyOutDir: true,
      chunkSizeWarningLimit: 4000,
      assetsInlineLimit: standalone ? 100_000_000 : 4096,
    },
  };
});
