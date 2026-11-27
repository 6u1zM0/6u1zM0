// Refreshes every live data file in public/data/ whose age exceeds its
// interval. Each source fails independently and keeps its last good file.
//
//   node scripts/refresh-data.mjs            # refresh what is stale, once
//   node scripts/refresh-data.mjs --force    # refresh everything now
//   node scripts/refresh-data.mjs --watch    # keep running, check every minute
//
// `npm run dev` and `npm run preview` run the same loop automatically.
import { pathToFileURL } from 'node:url';
import { ageMinutes } from './lib.mjs';
import { satellites } from './sources/satellites.mjs';
import { quakes } from './sources/quakes.mjs';
import { events } from './sources/events.mjs';
import { precip } from './sources/precip.mjs';
import { alerts } from './sources/alerts.mjs';
import { viewers } from './sources/viewers.mjs';
import { aurora } from './sources/aurora.mjs';
import { spaceflight } from './sources/spaceflight.mjs';
import { co2 } from './sources/co2.mjs';
import { satstats } from './sources/satstats.mjs';
import { climate } from './sources/climate.mjs';
import { extremes } from './sources/extremes.mjs';

export const ALL_SOURCES = [satellites, quakes, events, precip, alerts, viewers, aurora, spaceflight, co2, satstats, climate, extremes];
const lastFailure = new Map();
let running = false;

export async function refreshStale({ force = false, quiet = false } = {}) {
  if (running) return;
  running = true;
  const log = quiet ? () => {} : console.log;
  try {
    for (const src of ALL_SOURCES) {
      const age = await ageMinutes(src.file);
      const failedAt = lastFailure.get(src.name) || 0;
      const retry = (src.retryMinutes ?? Math.max(5, src.everyMinutes / 2)) * 60000;
      if (!force && age < src.everyMinutes) continue;
      if (!force && Date.now() - failedAt < retry) continue;
      try {
        const note = await src.run();
        lastFailure.delete(src.name);
        log(`[data] ${src.name}: ${note}`);
      } catch (err) {
        lastFailure.set(src.name, Date.now());
        console.warn(`[data] ${src.name}: failed, keeping last good data (${err.message})`);
      }
    }
  } finally {
    running = false;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const force = process.argv.includes('--force');
  await refreshStale({ force });
  if (process.argv.includes('--watch')) setInterval(() => refreshStale(), 60000);
}
