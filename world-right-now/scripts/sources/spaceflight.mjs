// Next rocket launches and the people currently in space (The Space Devs,
// Launch Library 2, free tier). ~2 requests per hour.
import { readFile } from 'node:fs/promises';
import { SOURCES } from '../../src/config.js';
import { abs, fetchJson, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.spaceflight;

async function prev() {
  try {
    return JSON.parse(await readFile(abs(cfg.localFile), 'utf8'));
  } catch {
    return { launches: [], people: null };
  }
}

export const spaceflight = {
  name: 'spaceflight',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const old = await prev();
    const l = await fetchJson(cfg.launchesUrl);
    if (!l || !Array.isArray(l.results)) throw new Error('unexpected launch payload');
    const now = Date.now();
    const launches = l.results
      .filter((x) => x.net && Date.parse(x.net) > now - 15 * 60000)
      .filter((x) => !/Success|Failure/i.test(x.status?.abbrev || ''))
      .slice(0, 4)
      .map((x) => ({
        name: x.name,
        net: x.net,
        precision: x.net_precision?.abbrev || null,
        status: x.status?.abbrev || '',
        provider: x.launch_service_provider?.name || '',
        rocket: x.rocket?.configuration?.name || '',
        mission: x.mission?.name || '',
        orbit: x.mission?.orbit?.abbrev || '',
        pad: x.pad?.location?.name || '',
        padLat: x.pad?.latitude != null ? Number(x.pad.latitude) : null,
        padLon: x.pad?.longitude != null ? Number(x.pad.longitude) : null,
        crewed: !!(x.mission?.type && /human/i.test(x.mission.type)) || /crew/i.test(x.name),
      }));

    let people = old.people;
    const peopleAge = old.peopleUpdated ? (now - old.peopleUpdated) / 3600000 : Infinity;
    let peopleUpdated = old.peopleUpdated || 0;
    if (peopleAge >= cfg.astronautsEveryHours) {
      try {
        const a = await fetchJson(cfg.astronautsUrl);
        // humans only (the list also holds Starman and Laika)
        const humans = (a.results || []).filter((p) => !/non.?human/i.test(p.type?.name || '') && !/^(starman|laika)$/i.test(p.name.trim()));
        people = humans.map((p) => ({ name: p.name, agency: p.agency?.abbrev || '', nationality: p.nationality?.[0]?.nationality_name || '' }));
        peopleUpdated = now;
      } catch (err) {
        console.warn('[data] spaceflight: astronauts failed, keeping last list', err.message);
      }
    }
    await writeAtomic(cfg.localFile, JSON.stringify({ updated: now, launches, people, peopleUpdated }));
    return `next: ${launches[0]?.name || 'none'}; ${people ? people.length : '?'} people in space`;
  },
};
