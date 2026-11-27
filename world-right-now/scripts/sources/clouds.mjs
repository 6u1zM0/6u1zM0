// Clouds, two parts:
//  1. Geostationary infrared (GOES-East, GOES-West, Himawari) from NASA GIBS,
//     10-minute imagery: real observed clouds over the Americas, Pacific, Asia
//     and Australia. Newest available slot, found by stepping back.
//  2. ECMWF open-data total cloud cover (model, CC BY 4.0) for the step closest
//     to now: fills Europe, Africa and the Middle East, which those satellites
//     don't see. Needs the Python tools from `npm run setup:clouds`.
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { SOURCES } from '../../src/config.js';
import { abs, fetchWithTimeout, writeAtomic } from '../lib.mjs';

const cfg = SOURCES.clouds;
const SLOT = 10 * 60000;

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(abs(file), 'utf8'));
  } catch {
    return fallback;
  }
}

async function fetchIr(sat, have) {
  const start = Math.floor((Date.now() - 20 * 60000) / SLOT) * SLOT;
  for (let t = start; t > start - 4 * 3600000; t -= SLOT) {
    if (have && t <= have) return null; // nothing newer than what we have
    const iso = new Date(t).toISOString().replace('.000', '');
    const res = await fetchWithTimeout(`${cfg.irUrl}&LAYERS=${sat.layer}&TIME=${iso}`, { timeoutMs: 120000 });
    const buf = Buffer.from(await res.arrayBuffer());
    const png = (res.headers.get('content-type') || '').includes('png') && buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47;
    // slots not published yet come back as blank PNGs of a few KB
    if (png && buf.length > 600 * 1024) return { buf, time: iso };
  }
  throw new Error(`no ${sat.id} image in the last 4 h`);
}

async function pythonPath() {
  for (const p of ['.venv/bin/python', '.venv/Scripts/python.exe']) {
    try {
      await stat(abs(p));
      return abs(p);
    } catch {
      /* next */
    }
  }
  return null;
}

async function model(meta) {
  const py = await pythonPath();
  if (!py) return 'model skipped (run `npm run setup:clouds` once)';
  const have = meta.model ? `${meta.model.validTime}|${meta.model.refTime}` : '';
  const out = await new Promise((resolve, reject) => {
    execFile(py, [abs('scripts/fetch_clouds_ecmwf.py'), '--have', have], { maxBuffer: 32 * 1024 * 1024, timeout: 300000 }, (err, stdout, stderr) =>
      err ? reject(new Error((stderr || err.message).trim().split('\n').pop())) : resolve(stdout),
    );
  });
  const j = JSON.parse(out);
  if (j.unchanged) return `model ${j.unchanged.split('|')[0]} unchanged`;
  const bytes = Buffer.from(j.data, 'base64');
  if (bytes.length !== j.nx * j.ny) throw new Error('bad cloud grid');
  await writeAtomic(cfg.modelFile, bytes);
  meta.model = { refTime: j.refTime, validTime: j.validTime, nx: j.nx, ny: j.ny, path: cfg.modelPath };
  return `model valid ${j.validTime}`;
}

// ── Infrared palette -> brightness temperature (°C), from GIBS's own colour map.
// Exact colours are looked up; greys produced by map reprojection are
// interpolated between the palette's grey entries; other colours use the
// nearest palette colour.
let palette = null;
async function loadPalette() {
  if (palette) return palette;
  const xml = await (await fetchWithTimeout(SOURCES.clouds.colormapUrl)).text();
  const exact = new Map();
  const entries = [];
  const re = /<ColorMapEntry rgb="(\d+),(\d+),(\d+)"[^>]*value="[\[(]([-\d.]+),([-\d.]+)[\])]"/g;
  let m;
  while ((m = re.exec(xml))) {
    const r = +m[1], g = +m[2], b = +m[3], t = (+m[4] + +m[5]) / 2;
    exact.set((r << 16) | (g << 8) | b, t);
    entries.push([r, g, b, t]);
  }
  if (entries.length < 50) throw new Error('could not read the infrared colour map');
  // grey ramp: grey level -> temperature, linearly interpolated
  const greys = entries.filter(([r, g, b]) => r === g && g === b).sort((a, b) => a[0] - b[0]);
  const greyT = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let lo = greys[0], hi = greys[greys.length - 1];
    for (const e of greys) {
      if (e[0] <= v) lo = e;
      if (e[0] >= v) { hi = e; break; }
    }
    greyT[v] = hi[0] === lo[0] ? lo[3] : lo[3] + ((v - lo[0]) / (hi[0] - lo[0])) * (hi[3] - lo[3]);
  }
  const nearest = new Map();
  palette = {
    temp(r, g, b) {
      const key = (r << 16) | (g << 8) | b;
      const t = exact.get(key);
      if (t !== undefined) return t;
      if (Math.abs(r - g) < 3 && Math.abs(g - b) < 3) return greyT[(r + g + b) / 3 | 0];
      let n = nearest.get(key);
      if (n === undefined) {
        let best = 1e9;
        for (const [er, eg, eb, et] of entries) {
          const d = (er - r) ** 2 + (eg - g) ** 2 + (eb - b) ** 2;
          if (d < best) { best = d; n = et; }
        }
        nearest.set(key, n);
      }
      return n;
    },
  };
  return palette;
}

// cloudiness 0..1 from cloud-top temperature. Infrared can't tell low warm
// clouds from the ground, so the ramp starts at +10 °C and is full by -25 °C.
const cloudFromTemp = (t) => Math.min(1, Math.max(0, (10 - t) / 35)) ** 0.9;
// model total cloud cover counts thin cirrus as cloud: scale it to look alike
const cloudFromModel = (v) => (v / 255) ** 1.6 * 0.85;

/** Merge the satellites (best viewing angle wins) and the model into one image. */
async function composite(meta) {
  const W = 4096, H = 2048;
  const pal = await loadPalette();
  const sats = [];
  for (const sat of cfg.satellites) {
    if (!meta.sats[sat.id]) continue;
    try {
      const png = PNG.sync.read(await readFile(abs(sat.file)));
      if (png.width !== W || png.height !== H) continue;
      sats.push({ data: png.data, lon: (sat.lon * Math.PI) / 180 });
    } catch {
      /* skip unreadable */
    }
  }
  let model = null;
  if (meta.model) {
    try {
      model = { data: await readFile(abs(cfg.modelFile)), nx: meta.model.nx, ny: meta.model.ny };
    } catch {
      /* none */
    }
  }
  if (!sats.length && !model) throw new Error('nothing to composite');
  const out = new PNG({ width: W, height: H, colorType: 0, inputColorType: 0, bitDepth: 8 });
  const gray = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) {
    const lat = (90 - ((y + 0.5) * 180) / H) * (Math.PI / 180);
    const cl = Math.cos(lat);
    for (let x = 0; x < W; x++) {
      const lon = (((x + 0.5) * 360) / W - 180) * (Math.PI / 180);
      let sw = 0, sc = 0;
      for (const s of sats) {
        const i = (y * W + x) * 4;
        if (s.data[i + 3] < 128) continue;
        const z = cl * Math.cos(lon - s.lon); // cosine of the satellite viewing angle
        if (z <= 0.12) continue;
        const t = pal.temp(s.data[i], s.data[i + 1], s.data[i + 2]);
        const w = (z - 0.12) ** 2;
        sw += w;
        sc += w * cloudFromTemp(t);
      }
      if (model) {
        // bilinear sample of the model grid (columns wrap around the globe)
        const fx = ((x + 0.5) / W) * model.nx - 0.5;
        const fy = ((y + 0.5) / H) * (model.ny - 1);
        const x0 = Math.floor(fx), y0 = Math.min(model.ny - 2, Math.floor(fy));
        const tx = fx - x0, ty = fy - y0;
        const xa = (x0 + model.nx) % model.nx, xb = (x0 + 1) % model.nx;
        const d = model.data, nx = model.nx;
        const v =
          (d[y0 * nx + xa] * (1 - tx) + d[y0 * nx + xb] * tx) * (1 - ty) +
          (d[(y0 + 1) * nx + xa] * (1 - tx) + d[(y0 + 1) * nx + xb] * tx) * ty;
        const w = 0.03;
        sw += w;
        sc += w * cloudFromModel(v);
      }
      gray[y * W + x] = sw > 0 ? Math.round((sc / sw) * 255) : 0;
    }
  }
  out.data = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = gray[i];
    out.data[i * 4 + 3] = 255;
  }
  await writeAtomic(cfg.imageFile, PNG.sync.write(out, { colorType: 0 }));
  const times = Object.values(meta.sats).map((s) => s.time).sort();
  meta.image = { path: cfg.imagePath, satTime: times[0] || null, modelValid: meta.model?.validTime || null, updated: Date.now() };
}

export const clouds = {
  name: 'clouds',
  file: cfg.metaFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const meta = await readJson(cfg.metaFile, { sats: {}, model: null });
    meta.sats = meta.sats || {};
    const notes = [];
    for (const sat of cfg.satellites) {
      try {
        const have = meta.sats[sat.id] ? Date.parse(meta.sats[sat.id].time) : 0;
        const r = await fetchIr(sat, have);
        if (r) {
          await writeAtomic(sat.file, r.buf);
          meta.sats[sat.id] = { time: r.time, lon: sat.lon, path: sat.path };
          notes.push(`${sat.id} ${r.time.slice(11, 16)}`);
        }
      } catch (err) {
        notes.push(`${sat.id} failed (${err.message})`);
      }
    }
    try {
      notes.push(await model(meta));
    } catch (err) {
      notes.push(`model failed (${err.message})`);
    }
    await composite(meta);
    await writeAtomic(cfg.metaFile, JSON.stringify(meta));
    return notes.join(', ');
  },
};
