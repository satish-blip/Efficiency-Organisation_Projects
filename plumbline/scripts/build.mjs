/** Builds dist/ (deployable) and download/plumbline-standalone.html (one file, no server). */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const ROOT = new URL('..', import.meta.url).pathname;
const src = (p) => `${ROOT}src/${p}`;
const base = { bundle: true, minify: true, write: false, target: ['es2022', 'safari16.4', 'firefox115'], format: 'iife', legalComments: 'none' };
const bundle = async (o) => (await build({ ...base, ...o })).outputFiles[0].text.trim();
const sha = (s) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;
// "</script" inside inline code would end the element early
const safe = (js) => js.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');

const FACES = [
  ['Newsreader', '200 800', 'normal', '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2'],
  ['Newsreader', '200 800', 'italic', '@fontsource-variable/newsreader/files/newsreader-latin-wght-italic.woff2'],
  ['Plus Jakarta Sans', '200 800', 'normal', '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2'],
  ['IBM Plex Mono', '400', 'normal', '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2'],
  ['IBM Plex Mono', '500', 'normal', '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'],
  ['Space Grotesk', '300 700', 'normal', '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2'],
  ['Inter', '100 900', 'normal', '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'],
  ['JetBrains Mono', '100 800', 'normal', '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'],
  ['Instrument Serif', '400', 'normal', '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2'],
  ['Instrument Serif', '400', 'italic', '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2'],
  ['Syne', '400 800', 'normal', '@fontsource-variable/syne/files/syne-latin-wght-normal.woff2'],
  ['Space Mono', '400', 'normal', '@fontsource/space-mono/files/space-mono-latin-400-normal.woff2'],
];
const face = ([f, w, s], url) => `@font-face{font-family:'${f}';font-weight:${w};font-style:${s};font-display:swap;src:url(${url}) format('woff2')}`;
const font = (p) => readFileSync(`${ROOT}node_modules/${p}`);

const worker = await bundle({ entryPoints: [src('worker.ts')] });
const sheetJs = safe(await bundle({ entryPoints: [src('sheet.ts')] }));
const sheetCss = await bundle({ entryPoints: [src('sheet.css')] });
const virtual = {
  name: 'virtual',
  setup(b) {
    b.onResolve({ filter: /^(worker|sheet)-code$/ }, (a) => ({ path: a.path, namespace: 'v' }));
    b.onLoad({ filter: /.*/, namespace: 'v' }, (a) => ({
      contents: a.path === 'worker-code' ? `export default ${JSON.stringify(worker)}`
        : `export const SHEET_JS=${JSON.stringify(sheetJs)};export const SHEET_CSS=${JSON.stringify(sheetCss)};export const SHEET_HASHES=${JSON.stringify({ js: sha(sheetJs), css: sha(sheetCss) })}`,
      loader: 'js',
    }));
  },
};
const app = safe(await bundle({ entryPoints: [src('ui/app.tsx')], jsx: 'automatic', jsxImportSource: 'preact', plugins: [virtual] }));
const boot = safe(await bundle({ entryPoints: [src('boot.ts')] }));
const css = await bundle({ stdin: { contents: "@import './tokens.css'; @import './app.css';", resolveDir: src('ui'), loader: 'css' } });

const csp = (script, style, fonts) => `default-src 'none'; script-src ${script}; style-src ${style}; font-src ${fonts}; img-src data:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`;
const page = (v) => readFileSync(src('index.html'), 'utf8').replace(/%(CSP|HEAD|BODY)%/g, (_, k) => v[k]);
mkdirSync(`${ROOT}dist/fonts`, { recursive: true });
mkdirSync(`${ROOT}download`, { recursive: true });

const tag = (s) => createHash('sha256').update(s).digest('hex').slice(0, 8);
const distCss = FACES.map((f) => face(f, `fonts/${f[3].split('/').pop()}`)).join('') + css;
for (const f of FACES) writeFileSync(`${ROOT}dist/fonts/${f[3].split('/').pop()}`, font(f[3]));
writeFileSync(`${ROOT}dist/app.js`, app);
writeFileSync(`${ROOT}dist/boot.js`, boot);
writeFileSync(`${ROOT}dist/app.css`, distCss);
writeFileSync(`${ROOT}dist/index.html`, page({
  CSP: csp("'self' blob:", "'self'", "'self'"),
  HEAD: `<script src="boot.js?v=${tag(boot)}"></script>\n<link rel="stylesheet" href="app.css?v=${tag(distCss)}">`,
  BODY: `<script src="app.js?v=${tag(app)}"></script>`,
}));

const oneCss = FACES.map((f) => face(f, `data:font/woff2;base64,${font(f[3]).toString('base64')}`)).join('') + css;
const one = page({
  CSP: csp(`'${sha(boot)}' '${sha(app)}' blob:`, `'${sha(oneCss)}'`, 'data:'),
  HEAD: `<script>${boot}</script>\n<style>${oneCss}</style>`,
  BODY: `<script>${app}</script>`,
});
writeFileSync(`${ROOT}download/plumbline-standalone.html`, one);
const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
console.log(`app.js ${kb(app)}  app.css ${kb(distCss)}  worker ${kb(worker)} (inside app.js)  standalone ${kb(one)}`);
