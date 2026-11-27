// NOAA SWPC OVATION aurora forecast -> 360×181 byte grid (row 0 = 90°N,
// column 0 = 180°W), values = probability of visible aurora in % (0..100).
import { SOURCES } from '../../src/config.js';
import { fetchJson, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.aurora;

export const aurora = {
  name: 'aurora',
  file: cfg.metaFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const o = await fetchJson(cfg.url);
    if (!o || !Array.isArray(o.coordinates) || o.coordinates.length < 60000) throw new Error('unexpected OVATION payload');
    const W = 360, H = 181;
    const grid = Buffer.alloc(W * H);
    let max = 0;
    for (const [lon, lat, v] of o.coordinates) {
      const x = ((Math.round(lon) + 180) % 360 + 360) % 360; // 0..359 -> starts at 180°W
      const y = 90 - Math.round(lat);
      if (y < 0 || y >= H) continue;
      const val = Math.max(0, Math.min(100, Math.round(v)));
      grid[y * W + x] = val;
      if (val > max) max = val;
    }
    await writeAtomic(cfg.localFile, grid);
    await writeAtomic(cfg.metaFile, JSON.stringify({ updated: Date.now(), observation: o['Observation Time'], forecast: o['Forecast Time'], max, nx: W, ny: H, path: cfg.publicPath }));
    return `max ${max}% (forecast ${o['Forecast Time']})`;
  },
};
