// USGS: M2.5+ earthquakes of the past day -> compact list
import { SOURCES } from '../../src/config.js';
import { fetchJson, writeAtomic } from '../lib.mjs';

export const quakes = {
  name: 'quakes',
  file: SOURCES.quakes.localFile,
  everyMinutes: SOURCES.quakes.refreshMinutes,
  async run() {
    const g = await fetchJson(SOURCES.quakes.url);
    if (!g || !Array.isArray(g.features)) throw new Error('unexpected USGS payload');
    const out = g.features
      .filter((f) => f.geometry && f.properties && f.properties.mag != null)
      .map((f) => ({
        id: f.id,
        mag: Math.round(f.properties.mag * 10) / 10,
        place: f.properties.place || '',
        time: f.properties.time,
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        depth: Math.round(f.geometry.coordinates[2] || 0),
        tsunami: f.properties.tsunami === 1,
      }))
      .sort((a, b) => b.time - a.time);
    await writeAtomic(this.file, JSON.stringify({ updated: Date.now(), quakes: out }));
    return `${out.length} quakes`;
  },
};
