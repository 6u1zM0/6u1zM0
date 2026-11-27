// NASA EONET: open natural events (wildfires, storms, volcanoes, ice, ...)
import { SOURCES } from '../../src/config.js';
import { fetchJson, writeAtomic } from '../lib.mjs';

function lastPoint(geoms) {
  // events carry a time series of geometries; keep the latest point
  for (let i = geoms.length - 1; i >= 0; i--) {
    const g = geoms[i];
    if (g.type === 'Point') return { lon: g.coordinates[0], lat: g.coordinates[1], date: g.date };
    if (g.type === 'Polygon' && g.coordinates[0]?.length) {
      const ring = g.coordinates[0];
      let x = 0, y = 0;
      for (const [lo, la] of ring) { x += lo; y += la; }
      return { lon: x / ring.length, lat: y / ring.length, date: g.date };
    }
  }
  return null;
}

export const events = {
  name: 'events',
  file: SOURCES.naturalEvents.localFile,
  everyMinutes: SOURCES.naturalEvents.refreshMinutes,
  async run() {
    const j = await fetchJson(SOURCES.naturalEvents.url);
    if (!j || !Array.isArray(j.events)) throw new Error('unexpected EONET payload');
    const out = [];
    for (const e of j.events) {
      const p = lastPoint(e.geometry || []);
      if (!p) continue;
      out.push({
        id: e.id,
        title: e.title,
        category: e.categories?.[0]?.id || 'other',
        lat: p.lat,
        lon: p.lon,
        date: p.date,
      });
    }
    out.sort((a, b) => (a.date < b.date ? 1 : -1));
    await writeAtomic(this.file, JSON.stringify({ updated: Date.now(), events: out }));
    return `${out.length} events`;
  },
};
