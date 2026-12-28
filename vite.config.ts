import { defineConfig, type Plugin } from 'vite';
import { buildSync } from 'esbuild';
import react from '@vitejs/plugin-react';

// Load a local classic script before any deferred renderer modules. Keep the
// same schedule, storage validation and scene rotation as the live store.
function earlyTheme(): Plugin {
  const fileName = 'readex-theme.js';
  const bundle = () => buildSync({
    entryPoints: ['src/features/appearance/firstPaint.ts'],
    bundle: true, format: 'iife', target: 'chrome120', minify: true, write: false,
  }).outputFiles[0].contents;
  return {
    name: 'readex-early-theme',
    configureServer(server) {
      server.middlewares.use('/' + fileName, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript');
        res.end(bundle());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source: bundle() });
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: './' + fileName }, injectTo: 'head-prepend' }];
    },
  };
}

// Let Vite follow dynamic imports. Broad vendor groups also pull shared
// runtime helpers into PDF.js and KaTeX, forcing both onto the library screen.
export default defineConfig({
  base: './',
  clearScreen: false,
  plugins: [earlyTheme(), react()],
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/electron/**'],
    },
  },
  envPrefix: ['VITE_'],
  build: {
    target: 'chrome120',
    minify: 'esbuild',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      checks: {
        pluginTimings: false,
      },
    },
  },
});
