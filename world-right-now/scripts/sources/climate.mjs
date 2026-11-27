// Global mean near-surface air temperature (Copernicus C3S Climate Pulse, ERA5):
// latest day, the 1991-2020 normal for that day, the anomaly, and how this
// day ranks among all years since 1940 for the same calendar date.
import { SOURCES } from '../../src/config.js';
import { fetchWithTimeout, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.climate;

export const climate = {
  name: 'global temperature',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const text = await (await fetchWithTimeout(cfg.url, { timeoutMs: 120000 })).text();
    const rows = text
      .split('\n')
      .filter((l) => /^\d{4}-\d\d-\d\d,/.test(l))
      .map((l) => {
        const [date, t, clim, ano, status] = l.split(',');
        return { date, t: Number(t), clim: Number(clim), ano: Number(ano), status: (status || '').trim() };
      })
      .filter((r) => Number.isFinite(r.t));
    if (rows.length < 10000) throw new Error('unexpected Climate Pulse file');
    const last = rows[rows.length - 1];
    const md = last.date.slice(5);
    const sameDay = rows.filter((r) => r.date.slice(5) === md).sort((a, b) => b.t - a.t);
    const rank = sameDay.findIndex((r) => r.date === last.date) + 1;
    const out = {
      updated: Date.now(),
      date: last.date,
      temp: last.t,
      normal: last.clim,
      anomaly: last.ano,
      status: last.status,
      rank,
      years: sameDay.length,
      firstYear: Number(rows[0].date.slice(0, 4)),
    };
    await writeAtomic(cfg.localFile, JSON.stringify(out));
    return `${out.date}: ${out.temp.toFixed(2)} °C, ${out.anomaly >= 0 ? '+' : ''}${out.anomaly.toFixed(2)} vs 1991-2020, rank ${rank}/${sameDay.length}`;
  },
};
