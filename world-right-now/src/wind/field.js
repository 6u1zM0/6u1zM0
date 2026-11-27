// Wind field: the ONE place where wind data comes from.
//
//   sampleWind(latDeg, lonDeg, tSec, out) -> writes out.u (east, m/s), out.v (north, m/s)
//
// Today it returns a plausible synthetic field. When a real grid is loaded with
// setWindGrid() (see loadWindGrid below and README "Real wind"), it bilinearly
// samples that grid instead.
//
// Grid format (data/wind.json), produced later by the ECMWF script:
// {
//   "source": "ECMWF open data", "refTime": "2026-11-27T00:00Z",
//   "nx": 360, "ny": 181,           // columns (lon), rows (lat)
//   "lo1": -180, "la1": 90,          // first point: lon, lat (row 0 = north)
//   "dx": 1, "dy": 1,                // degrees
//   "u": [...nx*ny], "v": [...nx*ny] // m/s, row-major, scaled ints allowed with "scale"
// }

const DEG = Math.PI / 180;
let grid = null;
/** What the wind layer is currently showing (read by the HUD legend). */
export const windInfo = { refTime: null };

export function setWindGrid(g) {
  if (!g || !g.nx || !g.ny || !g.u || !g.v) return false;
  const n = g.nx * g.ny;
  if (g.u.length !== n || g.v.length !== n) return false;
  const scale = g.scale || 1;
  grid = {
    nx: g.nx,
    ny: g.ny,
    lo1: g.lo1,
    la1: g.la1,
    dx: g.dx,
    dy: g.dy,
    u: Float32Array.from(g.u, (x) => x * scale),
    v: Float32Array.from(g.v, (x) => x * scale),
  };
  windInfo.refTime = g.refTime || null;
  return true;
}

function sampleGrid(lat, lon, out) {
  const g = grid;
  let x = (lon - g.lo1) / g.dx;
  x = ((x % g.nx) + g.nx) % g.nx;
  let y = (g.la1 - lat) / g.dy;
  if (y < 0) y = 0;
  if (y > g.ny - 1) y = g.ny - 1;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % g.nx;
  const y1 = Math.min(y0 + 1, g.ny - 1);
  const fx = x - x0;
  const fy = y - y0;
  const i00 = y0 * g.nx + x0;
  const i10 = y0 * g.nx + x1;
  const i01 = y1 * g.nx + x0;
  const i11 = y1 * g.nx + x1;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  out.u = g.u[i00] * w00 + g.u[i10] * w10 + g.u[i01] * w01 + g.u[i11] * w11;
  out.v = g.v[i00] * w00 + g.v[i10] * w10 + g.v[i01] * w01 + g.v[i11] * w11;
  return out;
}

// ── Synthetic field ─────────────────────────────────────────────────────────
// Zonal climatology (trades, westerlies, polar easterlies) plus slowly
// drifting vortices built from the curl of a smooth stream function, so the
// flow swirls without obvious sources/sinks.
const VORTICES = [];
(function seed() {
  let s = 1234567;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) {
    const lat = (rnd() * 2 - 1) * 70;
    VORTICES.push({
      lat,
      lon: rnd() * 360 - 180,
      r: 7 + rnd() * 12,               // radius, degrees
      k: (rnd() < 0.5 ? -1 : 1) * (9 + rnd() * 12) * (lat >= 0 ? 1 : -1), // cyclonic sense by hemisphere
      drift: (Math.abs(lat) < 30 ? -1 : 1) * (0.6 + rnd() * 0.8), // deg/hour, follows the bands
      phase: rnd() * 6.283,
    });
  }
})();

function zonal(lat) {
  const a = Math.abs(lat);
  // easterly trades (0-30), westerlies (30-60), polar easterlies (60-90)
  if (a < 30) return -6 * Math.sin((a / 30) * Math.PI) - 1.5;
  if (a < 60) return 9 * Math.sin(((a - 30) / 30) * Math.PI);
  return -3 * Math.sin(((a - 60) / 30) * Math.PI);
}

function syntheticWind(lat, lon, t, out) {
  let u = zonal(lat);
  let v = 0;
  // meridional meander of the jets
  const hours = t / 3600;
  v += 3.5 * Math.sin(lon * DEG * 5 + hours * 0.3) * Math.sin(lat * DEG * 2);
  u += 2.0 * Math.cos(lon * DEG * 3 - hours * 0.2) * Math.cos(lat * DEG * 3);
  const cl = Math.cos(lat * DEG);
  for (let i = 0; i < VORTICES.length; i++) {
    const w = VORTICES[i];
    let clon = w.lon + w.drift * hours;
    let dlon = lon - clon;
    dlon = ((dlon + 540) % 360) - 180;
    const dx = dlon * cl;
    const dy = lat - w.lat;
    const d2 = dx * dx + dy * dy;
    const r2 = w.r * w.r;
    if (d2 > r2 * 9) continue;
    const g = Math.exp(-d2 / r2) * (0.8 + 0.2 * Math.sin(hours * 0.5 + w.phase));
    // velocity = k * (-dy, dx) * g / r
    u += (-dy / w.r) * w.k * g;
    v += (dx / w.r) * w.k * g;
  }
  out.u = u;
  out.v = v;
  return out;
}

export function sampleWind(lat, lon, tSec, out) {
  return grid ? sampleGrid(lat, lon, out) : syntheticWind(lat, lon, tSec, out);
}

/** Try to load the real grid; silently keep the current field on failure. */
export async function loadWindGrid(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return false;
    const type = res.headers.get('content-type') || '';
    if (!type.includes('json')) return false; // dev server returns index.html for missing files
    return setWindGrid(await res.json());
  } catch (_) {
    return false;
  }
}
