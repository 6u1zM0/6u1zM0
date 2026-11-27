// Statistics about the satellites on screen, from the CelesTrak file:
// total, biggest networks (by name), and orbit classes from mean motion and
// eccentricity (no propagation needed).
import { readFile, stat } from 'node:fs/promises';
import { SOURCES } from '../../src/config.js';
import { abs, writeAtomic } from '../lib.mjs';

const MU = 398600.4418; // km³/s²
const RE = 6378.137;
const NETWORKS = [
  ['Starlink', /^STARLINK/],
  ['OneWeb', /^ONEWEB/],
  ['Kuiper', /^KUIPER/],
  ['Qianfan', /^QIANFAN/],
  ['Guowang', /^(GUOWANG|SATNET)/],
  ['Iridium', /^IRIDIUM/],
  ['Planet', /^(FLOCK|SKYSAT|PELICAN|TANAGER)/],
  ['Globalstar', /^GLOBALSTAR/],
  ['Orbcomm', /^ORBCOMM/],
  ['Spire', /^LEMUR/],
  ['GPS', /^(GPS|NAVSTAR)/],
  ['BeiDou', /^BEIDOU/],
  ['Galileo', /^GSAT0/],
  ['GLONASS', /^COSMOS 2\d{3}.*\(GLONASS|GLONASS/],
];

export const satstats = {
  name: 'satellite stats',
  file: SOURCES.satelliteStats.localFile,
  everyMinutes: 30,
  async run() {
    const src = abs(SOURCES.satellites.localFile);
    const s = await stat(src);
    try {
      const mine = await stat(abs(this.file));
      if (mine.mtimeMs > s.mtimeMs) return 'up to date';
    } catch {
      /* first run */
    }
    const list = JSON.parse(await readFile(src, 'utf8'));
    const nets = new Map();
    const orbits = { LEO: 0, MEO: 0, GEO: 0, HEO: 0 };
    for (const o of list) {
      const name = String(o.OBJECT_NAME || '').toUpperCase();
      const net = NETWORKS.find(([, re]) => re.test(name));
      const key = net ? net[0] : 'Other';
      nets.set(key, (nets.get(key) || 0) + 1);
      const n = (Number(o.MEAN_MOTION) * 2 * Math.PI) / 86400; // rad/s
      const e = Number(o.ECCENTRICITY) || 0;
      if (!(n > 0)) continue;
      const a = Math.cbrt(MU / (n * n));
      const perigee = a * (1 - e) - RE;
      const apogee = a * (1 + e) - RE;
      if (apogee < 2000) orbits.LEO++;
      else if (e < 0.05 && Math.abs(a - RE - 35786) < 600) orbits.GEO++;
      else if (e < 0.25 && perigee >= 2000) orbits.MEO++;
      else orbits.HEO++;
    }
    const networks = [...nets.entries()].filter(([k]) => k !== 'Other').sort((x, y) => y[1] - x[1]);
    const out = {
      updated: Date.now(),
      dataTime: s.mtimeMs,
      total: list.length,
      networks: networks.map(([name, count]) => ({ name, count })),
      other: nets.get('Other') || 0,
      orbits,
    };
    await writeAtomic(this.file, JSON.stringify(out));
    return `${out.total} satellites, top: ${networks.slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ')}`;
  },
};
