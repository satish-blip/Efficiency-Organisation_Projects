/** Loads the TypeScript sources through Vite, so the tests need no extra tools. */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export async function load(...paths) {
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, resolve: { alias: { '@': `${root}src` } } });
  const mods = [];
  for (const p of paths) mods.push(await server.ssrLoadModule(`/src/studio/${p}`));
  await server.close();
  return mods;
}
