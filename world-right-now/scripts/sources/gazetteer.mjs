// City lookup for "!here <city>": GeoNames places (via the all-the-cities
// package) with population >= VIEWERS.minPopulation. Viewers are always placed
// on the city centre from this list, never on a user-supplied coordinate.
import { createRequire } from 'node:module';
import { VIEWERS } from '../../src/config.js';

const require = createRequire(import.meta.url);
let index = null;

export const normalize = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function build() {
  const all = require('all-the-cities');
  index = new Map();
  const put = (key, c) => {
    if (!key) return;
    const prev = index.get(key);
    if (!prev || prev.pop < c.pop) index.set(key, c);
  };
  for (const r of all) {
    if (r.population < VIEWERS.minPopulation) continue;
    const c = {
      name: r.name,
      cc: r.country,
      lat: Math.round(r.loc.coordinates[1] * 100) / 100,
      lon: Math.round(r.loc.coordinates[0] * 100) / 100,
      pop: r.population,
    };
    for (const n of new Set([normalize(r.name), normalize(r.altName)])) {
      put(n, c);
      put(`${n} ${r.country.toLowerCase()}`, c);
    }
  }
}

/** "paris", "Paris, FR", "são paulo" -> city or null */
export function findCity(text) {
  if (!index) build();
  const q = normalize(text).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!q || q.length > 60) return null;
  return index.get(q) || null;
}
