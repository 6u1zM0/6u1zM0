// One-time builders for data that never (or barely) changes. Output goes to
// public/static/ and is committed, so the stream needs no extra step.
//   node scripts/build-static.mjs
//
//  sky.json     5,000 naked-eye stars (Hipparcos/XHIP via d3-celestial) and the
//               IAU constellation lines: [ra, dec] in degrees
//  places.json cities ≥100k people, to describe positions as "near Lima, Peru"
//  popgrid.json world settlements (GeoNames via all-the-cities) summed on a 1°
//               grid: used to estimate how much of humanity is in daylight
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { writeAtomic } from './lib.mjs';

const require = createRequire(import.meta.url);
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

async function sky() {
  const dir = require.resolve('d3-celestial/package.json').replace('package.json', 'data/');
  const stars = JSON.parse(await readFile(dir + 'stars.6.json', 'utf8'));
  const lines = JSON.parse(await readFile(dir + 'constellations.lines.json', 'utf8'));
  const s = stars.features
    .filter((f) => f.properties.mag <= 6.0)
    .map((f) => [round(f.geometry.coordinates[0]), round(f.geometry.coordinates[1]), round(f.properties.mag, 1), round(parseFloat(f.properties.bv) || 0.6, 2)]);
  const segs = [];
  for (const f of lines.features) {
    for (const line of f.geometry.coordinates) {
      for (let i = 0; i < line.length - 1; i++) segs.push([round(line[i][0]), round(line[i][1]), round(line[i + 1][0]), round(line[i + 1][1])]);
    }
  }
  await writeAtomic('public/static/sky.json', JSON.stringify({ source: 'Hipparcos (XHIP) & IAU constellation lines via d3-celestial', stars: s, lines: segs }));
  console.log(`sky.json: ${s.length} stars, ${segs.length} line segments`);
}

async function popgrid() {
  const cities = require('all-the-cities');
  const cells = new Map();
  for (const c of cities) {
    const lat = Math.floor(c.loc.coordinates[1]) + 0.5;
    const lon = Math.floor(c.loc.coordinates[0]) + 0.5;
    const k = `${lat},${lon}`;
    cells.set(k, (cells.get(k) || 0) + c.population);
  }
  const out = [...cells.entries()].map(([k, p]) => [...k.split(',').map(Number), Math.round(p / 1000)]); // thousands
  await writeAtomic('public/static/popgrid.json', JSON.stringify({ source: 'GeoNames settlements ≥1,000 people (all-the-cities), thousands per 1° cell', cells: out }));
  console.log(`popgrid.json: ${out.length} cells`);
}

async function places() {
  const cities = require('all-the-cities');
  const big = cities
    .filter((c) => c.population >= 100000)
    .map((c) => [c.name, c.country, round(c.loc.coordinates[1], 2), round(c.loc.coordinates[0], 2), Math.round(c.population / 1000)]);
  await writeAtomic('public/static/places.json', JSON.stringify({ source: 'GeoNames cities ≥100,000 people (all-the-cities); [name, country code, lat, lon, population/1000]', places: big }));
  console.log(`places.json: ${big.length} cities`);
}

await sky();
await popgrid();
await places();
