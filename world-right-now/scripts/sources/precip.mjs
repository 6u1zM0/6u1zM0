// NASA GPM IMERG half-hourly precipitation from GIBS. Walks back from "now" in
// 30-minute steps to the newest image that exists, and records its time in
// precip.json so the page can say how old the map is.
import { readFile } from 'node:fs/promises';
import { SOURCES } from '../../src/config.js';
import { abs, fetchWithTimeout, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.precipitation;
const SLOT = 30 * 60000;

async function tryTime(iso) {
  const res = await fetchWithTimeout(`${cfg.url}&TIME=${iso}`, { timeoutMs: 120000 });
  const type = res.headers.get('content-type') || '';
  const buf = Buffer.from(await res.arrayBuffer());
  // GIBS answers a missing time with an XML error (status 200): only accept a PNG
  if (!type.includes('png') || buf.length < 1000 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  // A time that is not published yet comes back as a blank (transparent) PNG of
  // a few KB. A real global map always has rain somewhere: hundreds of KB.
  if (buf.length < 60 * 1024) return null;
  return buf;
}

export const precip = {
  name: 'precipitation',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    let have = 0;
    try {
      have = Date.parse(JSON.parse(await readFile(abs(cfg.metaFile), 'utf8')).time) || 0;
    } catch {
      /* first run */
    }
    const start = Math.floor(Date.now() / SLOT) * SLOT - 3 * 3600000; // never published sooner than ~3 h
    for (let t = start; t > start - 18 * 3600000; t -= SLOT) {
      if (t <= have) {
        await writeAtomic(cfg.localFile, await readFile(abs(cfg.localFile))); // refresh mtime only
        return `no newer image than ${new Date(have).toISOString()}`;
      }
      const iso = new Date(t).toISOString().replace('.000', '');
      const buf = await tryTime(iso);
      if (buf) {
        await writeAtomic(cfg.localFile, buf);
        await writeAtomic(cfg.metaFile, JSON.stringify({ time: iso, product: 'NASA GPM IMERG (early, 30 min)' }));
        return `${iso}, ${(buf.length / 1024).toFixed(0)} KB`;
      }
    }
    throw new Error('no IMERG image found in the last 18 h');
  },
};
