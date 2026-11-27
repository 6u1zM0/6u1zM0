import { defineConfig } from 'vite';
import { refreshSatellitesIfStale } from './scripts/fetch-satellites.mjs';

// While the dev/preview server runs (e.g. on the streaming laptop), refresh the
// local CelesTrak cache when it is older than minFetchIntervalHours. The check
// runs hourly; the actual download happens at most every few hours.
function satelliteRefresher() {
  let timer = null;
  const run = () => refreshSatellitesIfStale({ quiet: true }).catch(() => {});
  const start = () => {
    if (timer) return;
    run();
    timer = setInterval(run, 60 * 60 * 1000);
  };
  return {
    name: 'satellite-refresher',
    configureServer: start,
    configurePreviewServer: start,
  };
}

export default defineConfig({
  base: './',
  plugins: [satelliteRefresher()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['three', 'satellite.js', 'tone'] },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: { chunkSizeWarningLimit: 2000 },
});
