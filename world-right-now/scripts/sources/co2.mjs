// Daily mean CO₂ at Mauna Loa (NOAA GML). Latest value, and the change from
// the same date one year earlier.
import { SOURCES } from '../../src/config.js';
import { fetchWithTimeout, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.co2;

export const co2 = {
  name: 'co2',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const text = await (await fetchWithTimeout(cfg.url)).text();
    const rows = text
      .split('\n')
      .filter((l) => /^\d{4},/.test(l))
      .map((l) => l.split(',').map(Number))
      .filter((r) => r.length >= 5 && r[4] > 300);
    if (rows.length < 400) throw new Error('unexpected CO2 file');
    const last = rows[rows.length - 1];
    const t = Date.UTC(last[0], last[1] - 1, last[2]);
    // nearest daily value about a year earlier
    let best = null;
    for (const r of rows) {
      const tr = Date.UTC(r[0], r[1] - 1, r[2]);
      const d = Math.abs(t - 365.25 * 86400000 - tr);
      if (!best || d < best.d) best = { d, v: r[4] };
    }
    const out = { updated: Date.now(), date: new Date(t).toISOString().slice(0, 10), ppm: last[4], yearAgo: best ? best.v : null };
    await writeAtomic(cfg.localFile, JSON.stringify(out));
    return `${out.ppm} ppm on ${out.date} (a year ago ${out.yearAgo})`;
  },
};
