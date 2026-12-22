import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';

const APP_VERSION = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
).version;

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  const plugins: PluginOption[] = [react(), tailwindcss()];

  if (standalone) {
    plugins.push(viteSingleFile({ removeViteModuleLoader: true }));
  }

  return {
    base: './',
    publicDir: standalone ? false : 'public',
    plugins,
    define: {
      __STANDALONE__: JSON.stringify(standalone),
      __APP_VERSION__: JSON.stringify(APP_VERSION),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      outDir: standalone ? 'download' : 'app',
      emptyOutDir: true,
      chunkSizeWarningLimit: 5000,
      assetsInlineLimit: standalone ? 100_000_000 : 4096,
    },
  };
});
