// Downloads CelesTrak GP data (OMM, JSON) into public/data/satellites.json.
// Respects SOURCES.satellites.minFetchIntervalHours: if the cached file is
// fresher than that, nothing is downloaded. On any failure the last good file
// is kept untouched.
//
//   node scripts/fetch-satellites.mjs          # fetch if stale
//   node scripts/fetch-satellites.mjs --force  # fetch now (still be polite)
import { mkdir, readFile, rename, stat, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SOURCES } from '../src/config.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = SOURCES.satellites;
const target = join(ROOT, cfg.localFile);

async function ageHours(file) {
  try {
    const s = await stat(file);
    return (Date.now() - s.mtimeMs) / 3600000;
  } catch {
    return Infinity;
  }
}

export async function refreshSatellitesIfStale({ force = false, quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  const age = await ageHours(target);
  if (!force && age < cfg.minFetchIntervalHours) {
    log(`[satellites] cache is ${age.toFixed(1)} h old (< ${cfg.minFetchIntervalHours} h), not fetching`);
    return false;
  }
  try {
    const res = await fetch(cfg.url, {
      headers: { 'User-Agent': 'the-world-right-now/0.1 (ambient globe stream)' },
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data) || data.length < 100 || !data[0].MEAN_MOTION) {
      throw new Error('unexpected payload: ' + text.slice(0, 120));
    }
    // keep only the fields satellite.js needs, to make the file smaller
    const keep = [
      'OBJECT_NAME', 'OBJECT_ID', 'EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION',
      'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'EPHEMERIS_TYPE',
      'CLASSIFICATION_TYPE', 'NORAD_CAT_ID', 'ELEMENT_SET_NO', 'REV_AT_EPOCH',
      'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT',
    ];
    const slim = data.map((o) => Object.fromEntries(keep.map((k) => [k, o[k]])));
    await mkdir(dirname(target), { recursive: true });
    const tmp = target + '.tmp';
    await writeFile(tmp, JSON.stringify(slim));
    await rename(tmp, target);
    // If a production build exists (npm run preview), refresh its copy too.
    const distCopy = join(ROOT, 'dist', cfg.publicPath);
    try {
      await stat(dirname(distCopy));
      await copyFile(target, distCopy);
    } catch {
      /* no build yet */
    }
    log(`[satellites] saved ${slim.length} objects to ${cfg.localFile}`);
    return true;
  } catch (err) {
    console.warn(`[satellites] fetch failed, keeping last good file: ${err.message}`);
    return false;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  refreshSatellitesIfStale({ force: process.argv.includes('--force') });
}
