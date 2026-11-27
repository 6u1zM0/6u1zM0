import { defineConfig } from 'vite';
import { refreshStale } from './scripts/refresh-data.mjs';

// While the dev/preview server runs (e.g. on the streaming laptop), keep the
// local data files fresh. Every minute it checks which sources are stale; each
// source has its own interval (CelesTrak: 4 h, USGS: 5 min, ...).
function dataRefresher() {
  let timer = null;
  const run = () => refreshStale({ quiet: false }).catch(() => {});
  const start = () => {
    if (timer) return;
    run();
    timer = setInterval(run, 60 * 1000);
  };
  return {
    name: 'data-refresher',
    configureServer: start,
    configurePreviewServer: start,
  };
}

export default defineConfig({
  base: './',
  plugins: [dataRefresher()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['three', 'satellite.js', 'tone'] },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: { chunkSizeWarningLimit: 2000 },
});
