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
try {
  const c = await json('public/data/clouds.json');
  const sats = Object.entries(c.sats || {}).map(([id, v]) => `${id} ${v.time.slice(11, 16)}`).join(', ');
  add('Clouds (satellites + ECMWF)', !!c.image, `satellites: ${sats || 'none'}; model fill: ${c.model ? 'valid ' + c.model.validTime : 'missing: run npm run setup:clouds'}`);
} catch {
  add('Clouds (satellites + ECMWF)', false, 'missing: npm run fetch:data');
}
for (const [name, f, key] of [['Earthquakes (USGS)', 'public/data/quakes.json', 'quakes'], ['Natural events (NASA EONET)', 'public/data/events.json', 'events'], ['Alerts (GDACS + NOAA)', 'public/data/alerts.json', 'items'], ['Viewer lights', 'public/data/viewers.json', 'viewers']]) {
  try {
    const d = await json(f);
    add(name, true, `${d[key].length} items, updated ${ago(d.updated)}`);
  } catch {
    add(name, false, 'missing');
  }
}
const w = Math.max(...rows.map((r) => r[1].length));
for (const [ok, name, detail] of rows) console.log(`${ok} ${name.padEnd(w)}  ${detail}`);
