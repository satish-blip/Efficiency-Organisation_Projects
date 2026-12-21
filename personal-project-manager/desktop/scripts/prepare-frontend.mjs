/**
 * Put Orbit's single-file build where the Mac app expects it (dist/index.html).
 *
 * The app runs exactly the same file as download/orbit-standalone.html: no service worker, every
 * script and style inlined. Build that first with `npm run build:standalone` in personal-project-manager/.
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../download/orbit-standalone.html', import.meta.url));
const outDir = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(src)) {
  console.error('Missing download/orbit-standalone.html: run `npm run build:standalone` in personal-project-manager/ first.');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
copyFileSync(src, `${outDir}index.html`);
console.log('Copied orbit-standalone.html to desktop/dist/index.html');
