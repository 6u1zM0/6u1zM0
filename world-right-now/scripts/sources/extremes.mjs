// Hottest and coldest weather station reporting right now (NOAA Aviation
// Weather Center METARs, last 2 hours). Readings that disagree wildly with
// nearby stations are dropped as probable errors.
import { gunzipSync } from 'node:zlib';
import { SOURCES } from '../../src/config.js';
import { fetchWithTimeout, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.extremes;
let stationNames = null;
let stationsAt = 0;

async function gz(url) {
  const res = await fetchWithTimeout(url, { timeoutMs: 120000 });
  const buf = Buffer.from(await res.arrayBuffer());
  return gunzipSync(buf).toString('utf8');
}

function parseCsv(text) {
  const lines = text.split('\n');
  const head = lines[0].split(',');
  const idx = (k) => head.indexOf(k);
  const iId = idx('station_id'), iT = idx('temp_c'), iLat = idx('latitude'), iLon = idx('longitude'), iTime = idx('observation_time');
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    // first field is the quoted raw METAR: skip past it
    const q = line.indexOf('",');
    const rest = (q > 0 ? line.slice(q + 2) : line).split(',');
    const shift = q > 0 ? 1 : 0; // columns after the raw text
    const get = (k) => rest[k - shift];
    const t = parseFloat(get(iT));
    const lat = parseFloat(get(iLat));
    const lon = parseFloat(get(iLon));
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ id: get(iId), t, lat, lon, time: Date.parse(get(iTime)) });
  }
  return out;
}

const DEG = Math.PI / 180;
const km = (a, b) => {
  const s = Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(s)));
};

/** a reading is plausible if nearby stations (if any) are within 12 °C of it on median */
function plausible(c, all) {
  const near = all.filter((o) => o !== c && Math.abs(o.lat - c.lat) < 6 && km(c, o) < 400).map((o) => o.t).sort((a, b) => a - b);
  if (near.length < 2) return true;
  const med = near[near.length >> 1];
  return Math.abs(c.t - med) <= 12;
}

export const extremes = {
  name: 'hottest/coldest',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    if (!stationNames || Date.now() - stationsAt > 24 * 3600000) {
      const list = JSON.parse(await gz(cfg.stationsUrl));
      stationNames = new Map();
      for (const s of list) if (s.icaoId) stationNames.set(s.icaoId, { site: s.site, state: s.state || '', country: s.country || '' });
      stationsAt = Date.now();
    }
    const now = Date.now();
    const obs = parseCsv(await gz(cfg.metarsUrl)).filter((o) => now - o.time < 2 * 3600000 && o.t > -90 && o.t < 60);
    if (obs.length < 500) throw new Error(`only ${obs.length} recent station reports`);
    const byT = [...obs].sort((a, b) => a.t - b.t);
    const pick = (list) => list.slice(0, 15).find((c) => plausible(c, obs)) || null;
    const describe = (o) => {
      if (!o) return null;
      const n = stationNames.get(o.id) || {};
      return { temp: o.t, station: o.id, name: n.site || o.id, state: n.state || '', country: n.country || '', lat: o.lat, lon: o.lon, time: new Date(o.time).toISOString() };
    };
    const out = { updated: now, stations: obs.length, hottest: describe(pick([...byT].reverse())), coldest: describe(pick(byT)) };
    await writeAtomic(cfg.localFile, JSON.stringify(out));
    return `${out.stations} stations; hottest ${out.hottest?.temp} °C ${out.hottest?.name}, ${out.hottest?.country}; coldest ${out.coldest?.temp} °C ${out.coldest?.name}, ${out.coldest?.country}`;
  },
};
