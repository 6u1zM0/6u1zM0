// Web Worker: owns the SGP4 records and propagates every satellite with
// satellite.js. The main thread sends two reusable Float32Arrays (transferred,
// not copied); the worker fills them with Earth-frame positions at two
// instants and transfers them back. No per-tick array allocation.
import { json2satrec, propagate, gstime, eciToEcf } from 'satellite.js';

const EARTH_RADIUS_KM = 6371;
let recs = [];
const dateA = new Date();
const dateB = new Date();

function fill(arr, date, count) {
  const gmst = gstime(date);
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    let ok = false;
    try {
      const pv = propagate(recs[i], date);
      const p = pv && pv.position;
      if (p && Number.isFinite(p.x)) {
        const e = eciToEcf(p, gmst);
        // ECEF (x, y, z-north) -> scene (x, z, -y), in Earth radii
        arr[o] = e.x / EARTH_RADIUS_KM;
        arr[o + 1] = e.z / EARTH_RADIUS_KM;
        arr[o + 2] = -e.y / EARTH_RADIUS_KM;
        ok = true;
      }
    } catch (_) {
      /* decayed or bad elements */
    }
    if (!ok) {
      // Park inside the opaque Earth: hidden by the depth test.
      arr[o] = 0;
      arr[o + 1] = 0;
      arr[o + 2] = 0;
    }
  }
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') {
    const next = [];
    const ids = [];
    for (const omm of m.omms) {
      if (next.length >= m.maxCount) break;
      try {
        const rec = json2satrec(omm);
        if (rec && rec.error === 0) {
          next.push(rec);
          ids.push(Number(omm.NORAD_CAT_ID));
        }
      } catch (_) {
        /* skip malformed record */
      }
    }
    recs = next;
    self.postMessage({ type: 'loaded', ids: Int32Array.from(ids) });
  } else if (m.type === 'track') {
    // Future path of one satellite (the ISS), in the rotating Earth frame
    const rec = recs[m.index];
    const n = m.buf.length / 3;
    const d = new Date();
    for (let k = 0; k < n; k++) {
      d.setTime(m.t0 + k * m.stepMs);
      let ok = false;
      if (rec) {
        try {
          const pv = propagate(rec, d);
          if (pv && pv.position && Number.isFinite(pv.position.x)) {
            const e = eciToEcf(pv.position, gstime(d));
            m.buf[k * 3] = e.x / EARTH_RADIUS_KM;
            m.buf[k * 3 + 1] = e.z / EARTH_RADIUS_KM;
            m.buf[k * 3 + 2] = -e.y / EARTH_RADIUS_KM;
            ok = true;
          }
        } catch (_) {
          /* ignore */
        }
      }
      if (!ok) m.buf[k * 3] = m.buf[k * 3 + 1] = m.buf[k * 3 + 2] = 0;
    }
    self.postMessage({ type: 'track', buf: m.buf }, [m.buf.buffer]);
  } else if (m.type === 'tick') {
    const count = Math.min(recs.length, m.a.length / 3);
    dateA.setTime(m.t0);
    dateB.setTime(m.t1);
    fill(m.a, dateA, count);
    fill(m.b, dateB, count);
    self.postMessage({ type: 'tick', t0: m.t0, t1: m.t1, count, a: m.a, b: m.b }, [m.a.buffer, m.b.buffer]);
  }
};
