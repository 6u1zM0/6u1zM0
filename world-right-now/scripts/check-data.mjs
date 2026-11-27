// Prints what data the stream is showing right now, and how fresh it is.
//   npm run check:data
import { readFile, stat } from 'node:fs/promises';
import { abs } from './lib.mjs';

const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 90 ? `${m} min ago` : `${(m / 60).toFixed(1)} h ago`;
};
async function info(file) {
  try {
    const s = await stat(abs(file));
    return { ok: true, mtime: s.mtimeMs, size: s.size };
  } catch {
    return { ok: false };
  }
}
const json = async (f) => JSON.parse(await readFile(abs(f), 'utf8'));
const rows = [];
const add = (name, ok, detail) => rows.push([ok ? '✔' : '✘', name, detail]);

for (const [name, f] of [['Day texture (Blue Marble)', 'public/textures/earth_day.jpg'], ['Night texture (Black Marble)', 'public/textures/earth_night.jpg']]) {
  const i = await info(f);
  add(name, i.ok, i.ok ? `${(i.size / 1e6).toFixed(1)} MB` : 'missing: run npm run fetch:textures');
}
try {
  const s = await json('public/data/satellites.json');
  const i = await info('public/data/satellites.json');
  const iss = s.find((x) => Number(x.NORAD_CAT_ID) === 25544);
  add('Satellites (CelesTrak)', s.length > 1000, `${s.length} objects, file ${ago(i.mtime)}, ISS ${iss ? 'present (epoch ' + iss.EPOCH.slice(0, 16) + ')' : 'MISSING'}`);
} catch {
  add('Satellites (CelesTrak)', false, 'missing: npm run fetch:data');
}
try {
  const m = await json('public/data/precip.json');
  add('Precipitation (NASA IMERG)', true, `image time ${m.time} (${ago(Date.parse(m.time))}; this product runs ~5-8 h behind)`);
} catch {
  add('Precipitation (NASA IMERG)', false, 'missing');
}
for (const [name, f, key] of [['Earthquakes (USGS)', 'public/data/quakes.json', 'quakes'], ['Natural events (NASA EONET)', 'public/data/events.json', 'events'], ['Alerts (GDACS + NOAA)', 'public/data/alerts.json', 'items'], ['Viewer lights', 'public/data/viewers.json', 'viewers']]) {
  try {
    const d = await json(f);
    add(name, true, `${d[key].length} items, updated ${ago(d.updated)}`);
  } catch {
    add(name, false, 'missing');
  }
}
try {
  const a = await json('public/data/aurora.json');
  add('Aurora (NOAA OVATION)', true, `forecast ${a.forecast}, max ${a.max}%`);
} catch {
  add('Aurora (NOAA OVATION)', false, 'missing');
}
try {
  const f = await json('public/data/spaceflight.json');
  add('Launches & crew (The Space Devs)', true, `next: ${f.launches[0]?.name || 'none'} at ${f.launches[0]?.net || '-'}; ${f.people ? f.people.length : '?'} people in space`);
} catch {
  add('Launches & crew (The Space Devs)', false, 'missing');
}
try {
  const c = await json('public/data/co2.json');
  add('CO₂ (NOAA Mauna Loa)', true, `${c.ppm} ppm on ${c.date}`);
} catch {
  add('CO₂ (NOAA Mauna Loa)', false, 'missing');
}
try {
  const st = await json('public/data/satellites-stats.json');
  add('Satellite statistics', true, `${st.total} total; LEO ${st.orbits.LEO}, MEO ${st.orbits.MEO}, GEO ${st.orbits.GEO}, elliptic ${st.orbits.HEO}`);
} catch {
  add('Satellite statistics', false, 'missing');
}
try {
  const c = await json('public/data/climate.json');
  add('Global temperature (Copernicus)', true, `${c.date}: ${c.temp.toFixed(2)} °C, ${c.anomaly >= 0 ? '+' : ''}${c.anomaly.toFixed(2)} °C vs 1991-2020 (rank ${c.rank} of ${c.years} for this date)`);
} catch {
  add('Global temperature (Copernicus)', false, 'missing');
}
try {
  const e = await json('public/data/extremes.json');
  add('Hottest / coldest stations (NOAA)', true, `${e.hottest?.temp} °C ${e.hottest?.name} / ${e.coldest?.temp} °C ${e.coldest?.name} (${e.stations} stations)`);
} catch {
  add('Hottest / coldest stations (NOAA)', false, 'missing');
}
const w = Math.max(...rows.map((r) => r[1].length));
for (const [ok, name, detail] of rows) console.log(`${ok} ${name.padEnd(w)}  ${detail}`);
