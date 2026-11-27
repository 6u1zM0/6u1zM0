// Official alerts only, shown word for word with their source:
//   - GDACS Orange/Red alerts for events that are still recent
//   - NOAA SWPC space-weather ALERT / WARNING / WATCH headlines of the last 24 h
// Plus the current planetary Kp index.
import { SOURCES } from '../../src/config.js';
import { fetchJson, writeAtomic } from '../lib.mjs';

async function gdacs() {
  const cfg = SOURCES.gdacs;
  const g = await fetchJson(cfg.url);
  if (!g || !Array.isArray(g.features)) throw new Error('unexpected GDACS payload');
  const cutoff = Date.now() - cfg.keepDays * 86400000;
  const out = [];
  for (const f of g.features) {
    const p = f.properties || {};
    const end = Date.parse((p.todate || p.datemodified || '') + 'Z');
    if (!(end >= cutoff)) continue;
    if (p.alertlevel !== 'Orange' && p.alertlevel !== 'Red') continue;
    if ((cfg.skipTypes || []).includes(p.eventtype)) continue;
    out.push({
      id: `gdacs-${p.eventtype}-${p.eventid}`,
      source: 'GDACS',
      level: p.alertlevel,
      text: (p.htmldescription || p.description || p.name || '').trim(),
      time: end,
      lat: f.geometry?.coordinates?.[1] ?? null,
      lon: f.geometry?.coordinates?.[0] ?? null,
      type: p.eventtype,
    });
  }
  return out;
}

async function swpc() {
  const cfg = SOURCES.spaceWeather;
  const list = await fetchJson(cfg.alertsUrl);
  if (!Array.isArray(list)) throw new Error('unexpected SWPC payload');
  const cutoff = Date.now() - cfg.keepHours * 3600000;
  const out = [];
  for (const a of list) {
    const t = Date.parse(String(a.issue_datetime).replace(' ', 'T') + 'Z');
    if (!(t >= cutoff)) continue;
    // the headline line, verbatim
    const line = String(a.message || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /^(ALERT|WARNING|WATCH|EXTENDED WARNING|CANCEL WATCH|CANCEL WARNING):/.test(l));
    if (!line) continue;
    out.push({ id: `swpc-${a.product_id}-${t}`, source: 'NOAA SWPC', level: line.split(':')[0], text: line, time: t });
  }
  // keep only the newest message per headline text
  const seen = new Set();
  return out.sort((a, b) => b.time - a.time).filter((a) => (seen.has(a.text) ? false : seen.add(a.text)));
}

async function kp() {
  const rows = await fetchJson(SOURCES.spaceWeather.kpUrl);
  if (!Array.isArray(rows) || !rows.length) return null;
  const last = rows[rows.length - 1];
  // newer format: objects; older format: header row + arrays
  if (Array.isArray(last)) return { kp: Number(last[1]), time: last[0] };
  return { kp: Number(last.Kp), time: last.time_tag };
}

export const alerts = {
  name: 'alerts',
  file: SOURCES.alerts.localFile,
  everyMinutes: Math.min(SOURCES.gdacs.refreshMinutes, SOURCES.spaceWeather.refreshMinutes),
  async run() {
    // each part is independent: one failing source must not blank the others
    const [g, s, k] = await Promise.allSettled([gdacs(), swpc(), kp()]);
    if (g.status === 'rejected' && s.status === 'rejected') throw new Error(`${g.reason.message}; ${s.reason.message}`);
    const prev = await readPrev(this.file);
    const items = [
      ...(g.status === 'fulfilled' ? g.value : prev.items.filter((i) => i.source === 'GDACS')),
      ...(s.status === 'fulfilled' ? s.value : prev.items.filter((i) => i.source === 'NOAA SWPC')),
    ].sort((a, b) => b.time - a.time);
    const spaceWeather = k.status === 'fulfilled' && k.value ? k.value : prev.spaceWeather;
    await writeAtomic(this.file, JSON.stringify({ updated: Date.now(), items, spaceWeather }));
    return `${items.length} alerts, Kp ${spaceWeather?.kp ?? '?'}`;
  },
};

async function readPrev(file) {
  try {
    const { readFile } = await import('node:fs/promises');
    const { abs } = await import('../lib.mjs');
    return JSON.parse(await readFile(abs(file), 'utf8'));
  } catch {
    return { items: [], spaceWeather: null };
  }
}
