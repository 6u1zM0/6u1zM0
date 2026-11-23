// VFX EXPLAINED — ROTOSCOPING.  Deterministic renderer: window.renderFrame(t) draws the frame at time t (seconds).
import * as THREE from '/node_modules/three/build/three.module.js';
import { buildPlate, W, H, ASPECT, fovOf, mulberry } from './scene.js';

const C = { navy: '#0d1220', mint: '#4ade80', coral: '#ff6b5e', orange: '#ff9a3c', cyan: '#38d6f5', pink: '#ff4fa3', white: '#f4f7ff', dim: '#8b97b8' };
const DUR = 160, FPS = 30;
const CH = [
  { t: 0, name: 'HOOK' }, { t: 12, name: 'TITLE' },
  { t: 18, tag: '01 SHAPE', title: 'Trace it with a spline' },
  { t: 38, tag: '02 KEYFRAMES', title: 'Key it, let it fill in' },
  { t: 58, tag: '03 TRACKING', title: 'Let a tracker carry it' },
  { t: 74, tag: '04 FEATHER', title: 'Soft edges, not hard cuts' },
  { t: 94, tag: '05 MATTE', title: 'Every shape becomes a matte' },
  { t: 110, tag: '06 COMPOSITE', title: 'Put the CG behind' },
  { t: 128, tag: '07 CHECK', title: 'Check every single frame' },
  { t: 154, name: 'OUTRO' }, { t: DUR },
];

// ───────────────────────── helpers
const sat = x => Math.max(0, Math.min(1, x));
const lerp = (a, b, u) => a + (b - a) * u;
const ss = (a, b, x) => { const u = sat((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const eio = u => { u = sat(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
const eout = u => 1 - Math.pow(1 - sat(u), 3);
const eback = u => { u = sat(u); const c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const mkCanvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

const out = document.getElementById('out'); const ctx = out.getContext('2d');
const glc = document.createElement('canvas'); glc.width = W; glc.height = H;
const plate = buildPlate(glc);
const tmpCam = new THREE.PerspectiveCamera(30, ASPECT, 0.1, 1500);
const cA = mkCanvas(), cB = mkCanvas(), cM = mkCanvas(), cT = mkCanvas(), cMat = mkCanvas();
const K0 = 0.04;
const CRY_TOP = V3(plate.CRYSTAL_HOME.x, 1.95, plate.CRYSTAL_HOME.z);

// ───────────────────────── the shot camera: handheld truck past a rock, crystal half hidden behind it
const SHOT = { truck: 0.6, shake: 1.3 };
function rawShot(tp) {
  const s = Math.sin(2 * Math.PI * tp / 9) * SHOT.truck / 1.3;
  return {
    p: V3(-0.5 + 1.3 * s + 0.03 * Math.sin(tp * 2.3 + 1), 1.35 + 0.025 * Math.sin(tp * 1.3 + 1) + 0.012 * Math.sin(tp * 3.1), 7.6 + 0.05 * Math.sin(tp * 0.9 + 2)),
    g: V3(-1.3 + 0.35 * s + 0.03 * Math.sin(tp * 1.7 + 0.3) + 0.012 * Math.sin(tp * 4.1), 0.78 + 0.02 * Math.sin(tp * 1.4 + 2) + 0.01 * Math.sin(tp * 3.9), 2.9),
    roll: 0.004 * Math.sin(tp * 1.1 + 0.5),
  };
}
function lookPose(pos, target) { const m = new THREE.Matrix4().lookAt(pos, target, V3(0, 1, 0)); return { p: pos.clone(), q: new THREE.Quaternion().setFromRotationMatrix(m) }; }
// handheld: small fast rotations of the operator's hands (the part keyframes can't follow, a tracker can)
function handheld(tp) {
  const k = SHOT.shake, P = Math.PI * 2;
  return [k * (0.0080 * Math.sin(P * 1.7 * tp + 0.4) + 0.0045 * Math.sin(P * 2.3 * tp + 1.9)),
          k * (0.0060 * Math.sin(P * 1.3 * tp + 2.2) + 0.0040 * Math.sin(P * 2.1 * tp + 0.7))];
}
function shotPose(tp, shake = 0) {
  const r = rawShot(tp); r.p.x += shake; r.g.x += shake;
  const ps = lookPose(r.p, r.g), [yaw, pitch] = handheld(tp);
  ps.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, r.roll, 'YXZ'))); return ps;
}
function applyPose(cam, pose, focal = 35) { cam.position.copy(pose.p); cam.quaternion.copy(pose.q); cam.fov = fovOf(focal); cam.aspect = ASPECT; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); return cam; }
const camAt = (tp, shake = 0) => applyPose(tmpCam, shotPose(tp, shake));

// plate clock: frozen while the artist draws (01), 3x while mattes fly by (05), frame-stepping during the check (07)
const CLOCK = [[0, 1], [8.3, 0], [18, 1], [20.2, 0], [37.0, 1], [104.4, 3], [110, 1], [128.5, 'step'], [141.4, 1], [DUR + 10, 1]];
function tpOf(t) {
  let tp = 0;
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const [a, sp] = CLOCK[i], b = CLOCK[i + 1][0]; if (t <= a) break;
    const d = Math.min(t, b) - a; tp += sp === 'step' ? Math.floor(d / 0.3 + 1e-6) / 24 : sp * d;
  }
  return tp;
}
const frameOf = tp => 1001 + Math.floor(tp * 24 + 1e-4);

// ───────────────────────── projection: world → undistorted (u) → lens → zoom → pixels
const _v = new THREE.Vector3();
function projU(P, cam) { _v.copy(P).applyMatrix4(cam.matrixWorldInverse); const depth = -_v.z; if (depth < 0.15) return null; _v.applyMatrix4(cam.projectionMatrix); return { x: _v.x * ASPECT, y: _v.y, depth }; }
function lensFwd(ux, uy, k) {
  if (k <= 0) return [ux, uy]; const ru = Math.hypot(ux, uy); if (ru < 1e-9) return [ux, uy];
  let r = ru; for (let i = 0; i < 8; i++) r -= (r * (1 + k * r * r) - ru) / (1 + 3 * k * r * r); return [ux * r / ru, uy * r / ru];
}
function uToPx(ux, uy, S) { const [dx, dy] = lensFwd(ux, uy, S.k); const x = S.zdst[0] + (dx - S.zsrc[0]) * S.Z, y = S.zdst[1] + (dy - S.zsrc[1]) * S.Z; return [W / 2 + x * H / 2, H / 2 - y * H / 2]; }
function toPx(P, S, cam = S.cam) { const u = projU(P, cam); if (!u) return null; const p = uToPx(u.x, u.y, S); p.depth = u.depth; return p; }
const FLAT = { k: K0, Z: 1, zsrc: [0, 0], zdst: [0, 0] };     // plate pixels: lens applied, no zoom
const toN = p => [(p[0] - W / 2) / (H / 2), (H / 2 - p[1]) / (H / 2)];
function zoomMap(p, S) { const [nx, ny] = toN(p); const x = S.zdst[0] + (nx - S.zsrc[0]) * S.Z, y = S.zdst[1] + (ny - S.zsrc[1]) * S.Z; return [W / 2 + x * H / 2, H / 2 - y * H / 2]; }
const mapShape = (sh, S) => sh.map(p => zoomMap(p, S));

// ───────────────────────── the rock's real outline, and roto shapes built on it
function hull(P) {
  const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const centroid = P => { let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return [x / P.length, y / P.length]; };
function rotoFromPoly(poly, N = 12, phase = 0.13) {          // N points on the outline, at fixed angles from its centre: same point index = same spot on the rock
  const c = centroid(poly), res = [];
  for (let k = 0; k < N; k++) {
    const th = phase + 2 * Math.PI * k / N, dx = Math.cos(th), dy = Math.sin(th); let best = null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
      const tt = ((a[0] - c[0]) * ey - (a[1] - c[1]) * ex) / den, s = ((a[0] - c[0]) * dy - (a[1] - c[1]) * dx) / den;
      if (tt > 0 && s >= -1e-6 && s <= 1 + 1e-6 && (best === null || tt < best)) best = tt;
    }
    res.push([c[0] + dx * (best ?? 0), c[1] + dy * (best ?? 0)]);
  }
  return res;
}
function segDist(p, a, b) { const ex = b[0] - a[0], ey = b[1] - a[1]; const u = sat(((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)); return Math.hypot(p[0] - a[0] - u * ex, p[1] - a[1] - u * ey); }
const polyDist = (p, poly) => { let d = 1e9; for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length])); return d; };
const drift = (shape, poly) => Math.max(...shape.map(p => polyDist(p, poly)));
function intervalDrift(fn, tp, step, f0) {     // worst gap between the in-betweens and the rock, over the key interval containing tp
  const f = tp * 24, fa = f0 + Math.floor((f - f0) / step + 1e-9) * step; let d = 0;
  for (let i = 1; i < 8; i++) { const q = (fa + step * i / 8) / 24; d = Math.max(d, drift(fn(q), plateHull(q))); } return d;
}

const hullCache = new Map();
function plateHull(tp, shake = 0) {
  const key = tp.toFixed(5) + '|' + shake.toFixed(5); let h = hullCache.get(key); if (h) return h;
  const cam = camAt(tp, shake); h = hull(plate.rockVerts.map(v => toPx(v, FLAT, cam)).filter(Boolean));
  if (hullCache.size > 6000) hullCache.clear(); hullCache.set(key, h); return h;
}
const plateShape = (tp, shake = 0, N = 12) => rotoFromPoly(plateHull(tp, shake), N);
let TV = 0; const track = tp => toPx(plate.rockVerts[TV], FLAT, camAt(tp));
function keyedShape(tp, step, f0) {          // linear in-betweens between keys every `step` frames
  const f = tp * 24, m = Math.floor((f - f0) / step + 1e-9), fa = f0 + m * step, fb = fa + step, u = (f - fa) / step;
  const A = plateShape(fa / 24), B = plateShape(fb / 24); return A.map((p, i) => [lerp(p[0], B[i][0], u), lerp(p[1], B[i][1], u)]);
}
function linkedShape(tp, step, f0) {         // keys + the tracker's offset since each key
  const f = tp * 24, T = track(tp);
  const shifted = fk => { const A = plateShape(fk / 24), Tk = track(fk / 24); return A.map(p => [p[0] + T[0] - Tk[0], p[1] + T[1] - Tk[1]]); };
  if (!step) return shifted(f0);
  const m = Math.floor((f - f0) / step + 1e-9), fa = f0 + m * step, u = (f - fa) / step, A = shifted(fa), B = shifted(fa + step);
  return A.map((p, i) => [lerp(p[0], B[i][0], u), lerp(p[1], B[i][1], u)]);
}
const KEY0 = Math.round(tpOf(20.2) * 24);       // the frame the artist draws on
const KEYT = Math.round(tpOf(65.2) * 24);       // the frame the shape is linked to the tracker

// ───────────────────────── per-frame state
function wipeHook(t) {
  if (t < 5.7) return lerp(-30, W + 30, eio((t - 4.6) / 1.0));
  if (t < 6.95) return lerp(W + 30, -30, eio((t - 6.2) / 0.7));
  return lerp(-30, W + 30, eio((t - 7.2) / 0.8));
}
function wipeEnd(t) {
  if (t < 145.0) return lerp(-30, W + 30, eio((t - 143.6) / 1.0));
  if (t < 146.4) return lerp(W + 30, -30, eio((t - 145.4) / 0.7));
  return lerp(-30, W + 30, eio((t - 146.6) / 0.8));
}
let ROCK_N = [0, 0], EDGE_N = [0, 0];
const FLIP = [120.6, 122.2, 123.8, 125.4];

function buildState(t) {
  const tp = tpOf(t);
  const S = { t, tp, k: K0, Z: 1, zsrc: [0, 0], zdst: [0, 0], dim: 1, desat: 0, bright: 1, grain: 1, vig: 1, wipe: null, cryA: 'none', cryB: null, drop: 0,
    seed: Math.round(t * FPS) % 997, shake: 0, nSub: 1, shutter: 1 / 30, comp: null, cgOnly: false, matte: 0, pix: 0 };
  if (t < 12) {
    if (t < 4.6) S.cryA = 'ontop';
    else if (t < 8.0) { S.cryA = 'behind'; S.cryB = 'ontop'; S.wipe = wipeHook(t); }
    else S.cryA = 'behind';
    S.desat = ss(8.3, 8.8, t); S.bright = 1 - 0.45 * ss(8.3, 8.8, t); S.dim = 1 - ss(11.75, 12.05, t);
  } else if (t < 18) S.dim = 0;
  else if (t < 38) {
    S.dim = ss(18, 18.5, t);
    const z = eio((t - 18.4) / 1.6) * (1 - eio((t - 36.2) / 1.4));
    S.Z = 1 + 0.75 * z; S.zsrc = [ROCK_N[0] * z, ROCK_N[1] * z]; S.zdst = [0, 0.1 * z];
  } else if (t < 74) {
    const z = eio((t - 73.4) / 0.6); S.Z = 1 + 0.15 * z; S.dim = 1 - 0.0 * z;
  } else if (t < 94) {
    const z = eio((t - 74.2) / 1.4) * (1 - eio((t - 93.0) / 0.9));
    S.Z = 1 + 1.3 * z; S.zsrc = [EDGE_N[0] * z, EDGE_N[1] * z]; S.zdst = [0, 0.04 * z];
    const a = ss(77.4, 78.2, t) * (1 - ss(92.4, 93.2, t));
    S.shake = 0.55 * a * Math.sin(2 * Math.PI * (t - 77.4) / 1.1); S.shutter = 1 / 20;
    if (a > 0.001) S.nSub = 8;
    if (t >= 80.4) S.comp = { kind: 'edge', feather: 34 * eio((t - 85.6) / 1.8), amount: ss(80.4, 80.75, t) };
  } else if (t < 110) {
    S.matte = ss(94.5, 95.4, t) * (1 - ss(109.5, 110.0, t));
    S.pix = eio((t - 101.6) / 1.0) * (1 - eio((t - 103.9) / 0.9));
  } else if (t < 128) {
    if (t < 112.4) S.cryA = 'none';
    else if (t < 116.6) { S.cryA = 'ontop'; const a = t - 112.4; S.drop = a < 0.4 ? 7 * Math.pow(1 - a / 0.4, 2) : a < 0.9 ? 0.22 * Math.abs(Math.sin((a - 0.4) / 0.5 * Math.PI * 2)) * (1 - (a - 0.4) / 0.5) : 0; }
    else if (t < 117.0) { S.cryA = 'ontop'; S.comp = { kind: 'cut', feather: 4, amount: ss(116.6, 117.0, t) }; }
    else S.cryA = 'behind';
    if (t >= FLIP[0]) {
      const st = FLIP.filter(f => t >= f).length - 1, a = t - FLIP[st];
      S.cryA = st === 0 ? 'none' : 'behind'; S.cgOnly = st === 1; S.matte = st === 2 ? 1 : 0;
      S.Z = 1.05 - 0.05 * eout(a / 0.4); S.flip = st;
    }
  } else if (t < 154) {
    S.cryA = 'behind';
    if (t >= 136.8 && t < 139.5) S.comp = { kind: 'boil', feather: 0, amount: 1 };
    if (t >= 141.4 && t < 143.6) S.cryA = 'ontop';
    else if (t >= 143.6 && t < 147.4) { S.cryA = 'behind'; S.cryB = 'ontop'; S.wipe = wipeEnd(t); }
    S.dim = 1 - ss(153.7, 154.15, t); S.Z = 1 + 0.06 * ss(153.6, 154.15, t);
  } else S.dim = 0;
  S.cam = applyPose(new THREE.PerspectiveCamera(30, ASPECT, 0.1, 1500), shotPose(tp, S.shake));
  return S;
}

// ───────────────────────── 2D drawing primitives
const FONT = { mono: '"JetBrains Mono"', sans: 'Inter', disp: '"Inter Display"' };
function setFont(size, font = 'mono', weight = 600, ls = 0) { ctx.font = `${weight} ${size}px ${FONT[font]}`; ctx.letterSpacing = ls + 'px'; }
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function T(str, x, y, o = {}) {
  const { size = 40, font = 'mono', weight = 600, color = C.white, align = 'left', alpha = 1, ls = 0, bg = 0, glow = 0 } = o;
  if (alpha <= 0.003) return 0;
  ctx.save(); ctx.globalAlpha *= alpha; setFont(size, font, weight, ls); ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  const w = ctx.measureText(str).width - ls;
  if (bg) { const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; ctx.fillStyle = `rgba(9,13,24,${bg})`; rrect(x0 - size * 0.32, y - size * 0.98, w + size * 0.64, size * 1.36, size * 0.2); ctx.fill(); }
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.restore(); return w;
}
function tw(str, size, font = 'mono', weight = 600, ls = 0) { ctx.save(); setFont(size, font, weight, ls); const w = ctx.measureText(str).width - ls; ctx.restore(); return w; }
function line(pts, color, lw = 3, alpha = 1, dash = null, glow = 0) {
  if (alpha <= 0.003 || pts.length < 2) return;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; if (dash) ctx.setLineDash(dash);
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); ctx.restore();
}
function dot(x, y, r, color, alpha = 1, glow = 0) { if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; } ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore(); }
function ring(x, y, r, color, lw = 3, alpha = 1) { if (alpha <= 0.003 || r <= 0) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.restore(); }
function tracker(x, y, s, color, alpha = 1, lw = 4) {
  if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
  ctx.strokeRect(x - s / 2, y - s / 2, s, s); const c = s * 0.16; ctx.beginPath(); ctx.moveTo(x - c, y); ctx.lineTo(x + c, y); ctx.moveTo(x, y - c); ctx.lineTo(x, y + c); ctx.stroke(); ctx.restore();
}
function xmark(x, y, s, color, alpha = 1, lw = 5) {
  if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - s / 2, y - s / 2); ctx.lineTo(x + s / 2, y + s / 2); ctx.moveTo(x + s / 2, y - s / 2); ctx.lineTo(x - s / 2, y + s / 2); ctx.stroke(); ctx.restore();
}
function check(x, y, s, color, alpha = 1, lw = 6) {
  if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x - s * 0.5, y + s * 0.02); ctx.lineTo(x - s * 0.14, y + s * 0.38); ctx.lineTo(x + s * 0.5, y - s * 0.38); ctx.stroke(); ctx.restore();
}
function badge(x, y, r, ok, alpha = 1) {
  if (alpha <= 0.003) return; const col = ok ? C.mint : C.coral;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = 'rgba(9,13,24,0.82)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = r * 0.13; ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.stroke(); ctx.restore();
  ctx.save(); ctx.globalAlpha *= alpha; if (ok) check(x, y, r * 0.95, col, 1, r * 0.2); else xmark(x, y, r * 0.8, col, 1, r * 0.2); ctx.restore();
}
function labelMark(str, mark, x, y, o = {}) {
  const { size = 64, color = C.white, alpha = 1, align = 'center', bg = 0.6, weight = 700 } = o; if (alpha <= 0.003) return;
  const w = tw(str, size, 'mono', weight), gap = size * 0.35, mw = mark ? size * 0.7 : 0, total = w + (mark ? gap + mw : 0);
  const x0 = align === 'center' ? x - total / 2 : x;
  ctx.save(); ctx.globalAlpha *= alpha;
  if (bg) { ctx.fillStyle = `rgba(9,13,24,${bg})`; rrect(x0 - size * 0.4, y - size * 1.02, total + size * 0.8, size * 1.42, size * 0.22); ctx.fill(); }
  T(str, x0, y, { size, color, weight });
  const mx = x0 + w + gap + mw / 2, my = y - size * 0.34;
  if (mark === 'ok') check(mx, my, mw, color, 1, size * 0.11); else if (mark === 'x') xmark(mx, my, mw * 0.8, color, 1, size * 0.11);
  ctx.restore();
}
// roto splines: Catmull-Rom through the points, drawn as cubic Béziers; tension 0 = straight segments
function splinePath(pts, tension = 1, closed = true) {
  const n = pts.length, P = new Path2D(); if (n < 2) return P;
  P.moveTo(pts[0][0], pts[0][1]); const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p1 = pts[i], p2 = pts[(i + 1) % n], p0 = closed || i > 0 ? pts[(i - 1 + n) % n] : p1, p3 = closed || i < n - 2 ? pts[(i + 2) % n] : p2;
    P.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6 * tension, p1[1] + (p2[1] - p0[1]) / 6 * tension, p2[0] - (p3[0] - p1[0]) / 6 * tension, p2[1] - (p3[1] - p1[1]) / 6 * tension, p2[0], p2[1]);
  }
  if (closed) P.closePath(); return P;
}
function strokeP(P, color, lw = 4, alpha = 1, dash = null, glow = 10) {
  if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash); if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; } ctx.stroke(P); ctx.restore();
}
function fillP(P, color, alpha) { if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.fill(P); ctx.restore(); }
function cvs(pts, alpha = 1, color = C.mint, s = 16) {       // roto control points
  if (alpha <= 0.003) return; ctx.save(); ctx.globalAlpha *= alpha;
  for (const p of pts) { ctx.fillStyle = C.navy; ctx.strokeStyle = color; ctx.lineWidth = 3.5; ctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); ctx.strokeRect(p[0] - s / 2, p[1] - s / 2, s, s); }
  ctx.restore();
}
function rotoShape(pts, color = C.mint, alpha = 1, o = {}) {
  const { fill = 0.1, lw = 5, tension = 1, points = true } = o; const P = splinePath(pts, tension);
  fillP(P, color, fill * alpha); strokeP(P, color, lw, alpha); if (points) cvs(pts, alpha, color); return P;
}

// ───────────────────────── plate images: motion-blurred, and composited through a roto matte
function plateInto(c, S, mode) {
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const n = S.nSub;
  for (let k = 0; k < n; k++) {
    const Sk = n > 1 ? buildState(S.t + ((k + 0.5) / n - 0.5) * S.shutter) : { ...S };
    Object.assign(Sk, { cryA: mode, cryB: null, wipe: null, seed: S.seed, Z: S.Z, zsrc: S.zsrc, zdst: S.zdst, dim: S.dim, desat: S.desat, bright: S.bright, cgOnly: S.cgOnly, drop: S.drop, grain: S.grain * Math.min(3, Math.sqrt(n)) });
    plate.render(Sk); g.globalAlpha = 1 / (k + 1); g.drawImage(glc, 0, 0);
  }
  g.globalAlpha = 1;
}
function buildMask(c, shape, feather, bg = null) {
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); } else g.clearRect(0, 0, W, H);
  const P = splinePath(shape, 1); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round';
  if (feather > 0.5) { g.filter = `blur(${(feather * 0.5).toFixed(1)}px)`; g.fill(P); g.lineWidth = feather * 0.9; g.stroke(P); g.filter = 'none'; } else g.fill(P);
}
// "ontop" render everywhere, the correct (rock in front) render only inside the matte: the holdout composite. Result in cA.
function compositeInto(S, shape, feather) {
  plateInto(cA, S, 'ontop'); plateInto(cB, S, 'behind');
  buildMask(cM, shape, feather);
  const g = cT.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.drawImage(cB, 0, 0);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(cM, 0, 0); g.globalCompositeOperation = 'source-over';
  cA.getContext('2d').drawImage(cT, 0, 0); return cA;
}
function drawPlain(S) {
  if (S.nSub > 1) { plateInto(cB, S, S.cryA); ctx.drawImage(cB, 0, 0); }
  else { plate.render(S); ctx.drawImage(glc, 0, 0); }
}
function boilShape(S) {
  const fi = frameOf(S.tp), base = plateShape(S.tp), c = centroid(base);
  return mapShape(base.map((p, k) => { const r = 11 * (hash(fi, k) * 2 - 1), dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * r, p[1] + dy / l * r]; }), S);
}
function compShape(S) {
  if (S.comp.kind === 'boil') return boilShape(S);
  return mapShape(plateShape(S.tp, S.shake), S);
}

// ───────────────────────── shared overlays
function plateLabel(S, alpha) {
  if (alpha <= 0.003) return;
  T('PLATE SHOT_042  24 fps', W - 56, 70, { size: 36, align: 'right', color: C.white, alpha: alpha * 0.92, bg: 0.5, weight: 500 });
  T('F ' + frameOf(S.tp), W - 56, 126, { size: 36, align: 'right', color: C.mint, alpha, bg: 0.5, weight: 700 });
}
function chapterCard(t) {
  const ci = CH.findIndex((c, i) => t >= c.t && t < CH[i + 1].t); const c = CH[ci]; if (!c || !c.tag) return;
  const a = t - c.t, end = CH[ci + 1].t; const inn = eout(a / 0.45), mv = eio((a - 3.0) / 0.6), fade = 1 - ss(end - 0.3, end - 0.02, t);
  let ts = 112; const maxW = 1560; const w0 = tw(c.title, ts, 'disp', 800, -1); if (w0 > maxW) ts *= maxW / w0;
  const wT = tw(c.title, ts, 'disp', 800, -1), wG = tw(c.tag, 46, 'mono', 700, 6);
  ctx.save(); ctx.globalAlpha = inn * fade;
  if (mv < 1) { const g = ctx.createLinearGradient(0, 300, 0, 700); const al = 0.72 * (1 - mv); g.addColorStop(0, 'rgba(9,13,24,0)'); g.addColorStop(0.25, `rgba(9,13,24,${al})`); g.addColorStop(0.75, `rgba(9,13,24,${al})`); g.addColorStop(1, 'rgba(9,13,24,0)'); ctx.fillStyle = g; ctx.fillRect(0, 300, W, 400); }
  const sT = lerp(1, 40 / ts, mv), sG = lerp(1, 34 / 46, mv);
  if (mv > 0) { ctx.fillStyle = `rgba(9,13,24,${0.55 * mv})`; rrect(36, 26, Math.max(wT * 40 / ts, wG * 34 / 46) + 44, 112, 12); ctx.fill(); }
  const yo = (1 - inn) * 30;
  ctx.save(); ctx.translate(lerp(W / 2 - wG / 2, 58, mv), lerp(452, 68, mv) + yo); ctx.scale(sG, sG); T(c.tag, 0, 0, { size: 46, weight: 700, color: C.mint, ls: 6 }); ctx.restore();
  ctx.save(); ctx.translate(lerp(W / 2 - wT / 2, 58, mv), lerp(578, 120, mv) + yo); ctx.scale(sT, sT); T(c.title, 0, 0, { size: ts, font: 'disp', weight: 800, ls: -1 }); ctx.restore();
  ctx.restore();
}
function progressBar(t) {
  const x0 = 40, x1 = W - 40, y = 1064, h = 7, gap = 6;
  for (let i = 0; i < CH.length - 1; i++) {
    const a = x0 + (x1 - x0) * CH[i].t / DUR + (i ? gap / 2 : 0), b = x0 + (x1 - x0) * CH[i + 1].t / DUR - gap / 2;
    ctx.fillStyle = 'rgba(244,247,255,0.16)'; rrect(a, y, b - a, h, 3); ctx.fill();
    const u = sat((t - CH[i].t) / (CH[i + 1].t - CH[i].t)); if (u > 0) { ctx.fillStyle = C.mint; ctx.globalAlpha = u < 1 ? 1 : 0.6; rrect(a, y, Math.max(h, (b - a) * u), h, 3); ctx.fill(); ctx.globalAlpha = 1; }
  }
}
let TL = [];
function captions(t) {
  for (const l of TL) for (const c of l.caps) if (t >= c.s - 0.03 && t < c.hold) {
    const a = Math.min(sat((t - c.s + 0.03) / 0.1), sat((c.hold - t) / 0.1));
    ctx.save(); ctx.globalAlpha = a; setFont(50, 'sans', 600); const w = ctx.measureText(c.text).width;
    ctx.fillStyle = 'rgba(6,9,18,0.66)'; rrect(W / 2 - w / 2 - 30, 950, w + 60, 78, 14); ctx.fill();
    T(c.text, W / 2, 1006, { size: 50, font: 'sans', weight: 600, align: 'center' }); ctx.restore(); return;
  }
}
function wipeLine(x, alpha = 1) {
  if (x < -10 || x > W + 10) return;
  line([[x, 0], [x, H]], '#ffffff', 5, alpha, null, 22);
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#fff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 16; rrect(x - 9, 470, 18, 110, 9); ctx.fill(); ctx.restore();
}
function crystalBadges(S, t, pulse = 1) {
  const p = toPx(CRY_TOP, S); if (!p) return; const r = 50 * (1 + 0.1 * Math.sin(t * 7) * pulse);
  const draw = (mode, x0, x1) => { if (!mode || mode === 'none') return; ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, H); ctx.clip(); badge(p[0], p[1] - 30, r, mode === 'behind'); ctx.restore(); };
  if (S.wipe != null && S.cryB) { draw(S.cryA, 0, S.wipe); draw(S.cryB, S.wipe, W); } else draw(S.cryA, 0, W);
}
function topLabel(str, mark, color, alpha, y = 210, size = 72) { labelMark(str, mark, W / 2, y, { size, color, alpha, bg: 0.7, weight: 800 }); }
function driftReadout(d, alpha, y = 210) { const ok = d < 8; topLabel(`DRIFT ${Math.round(d)} px`, ok ? 'ok' : null, ok ? C.mint : C.coral, alpha, y); }
// key timeline, above the caption zone
function timeline(S, keys, alpha, newSince = {}) {
  if (alpha <= 0.003) return; const f = S.tp * 24, y = 858, x0 = 160, x1 = 1760, span = 120, px = (x1 - x0) / span, X = fr => (x0 + x1) / 2 + (fr - f) * px;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(9,13,24,0.72)'; rrect(x0 - 24, y - 44, x1 - x0 + 48, 88, 14); ctx.fill();
  ctx.beginPath(); ctx.rect(x0 - 10, y - 50, x1 - x0 + 20, 100); ctx.clip();
  for (let fr = Math.ceil(f - span / 2); fr <= f + span / 2; fr++) { const big = fr % 12 === 0; line([[X(fr), y + (big ? 6 : 18)], [X(fr), y + 30]], C.white, big ? 3 : 2, big ? 0.6 : 0.28); }
  for (const k of keys) { const x = X(k.f); if (x < x0 - 30 || x > x1 + 30) continue; const p = k.born != null ? eback((S.t - k.born) / 0.3) : 1;
    ctx.save(); ctx.translate(x, y - 8); ctx.rotate(Math.PI / 4); ctx.scale(p, p); ctx.fillStyle = C.white; ctx.strokeStyle = C.mint; ctx.lineWidth = 4; ctx.fillRect(-11, -11, 22, 22); ctx.strokeRect(-11, -11, 22, 22); ctx.restore();
    if (k.born != null && S.t - k.born < 0.6) ring(x, y - 8, 16 + 60 * (S.t - k.born), C.mint, 4, 1 - (S.t - k.born) / 0.6); }
  line([[(x0 + x1) / 2, y - 40], [(x0 + x1) / 2, y + 40]], C.white, 4, 0.95, null, 10);
  ctx.restore();
}
function keyList(S, step, f0, born) { const f = S.tp * 24, res = []; const m0 = Math.floor((f - 70 - f0) / step), m1 = Math.ceil((f + 70 - f0) / step); for (let m = m0; m <= m1; m++) res.push({ f: f0 + m * step, born: born && born(m) }); return res; }

// ───────────────────────── chapter overlays
function ovHook(t, S) {
  plateLabel(S, 1 - ss(8.3, 8.7, t));
  if (t < 8.3) { crystalBadges(S, t); if (S.wipe != null) wipeLine(S.wipe); return; }
  const fade = 1 - ss(11.6, 11.95, t); const sh = mapShape(plateShape(S.tp), S); const n = Math.min(12, Math.floor((t - 8.8) / 0.19) + 1);
  if (n <= 0) return;
  const closeU = eio((t - 11.0) / 0.4);
  ctx.save(); ctx.globalAlpha = fade;
  if (closeU <= 0) { line(sh.slice(0, n), C.mint, 5, 1, null, 10); }
  else rotoShape(sh, C.mint, 1, { tension: closeU, fill: 0.12 * closeU, points: false });
  cvs(sh.slice(0, n));
  const last = sh[n - 1], a = (t - 8.8) / 0.19 - (n - 1); if (n <= 12 && a < 1) ring(last[0], last[1], 12 + 34 * a, C.white, 3, 1 - a);
  ctx.restore();
  topLabel('BY HAND', null, C.mint, ss(9.4, 9.8, t) * fade);
}
function ovTitle(t) {
  const a = t - 12, fade = 1 - ss(17.6, 18.0, t);
  const rnd = mulberry(2000 + Math.floor(a * 30 / 5));
  for (let i = 0; i < 4; i++) {
    const cx = 160 + rnd() * 1600, cy = 140 + rnd() * 660, R = 70 + rnd() * 120, n = 6 + Math.floor(rnd() * 4), pts = [];
    for (let k = 0; k < n; k++) { const th = k / n * Math.PI * 2, r = R * (0.65 + 0.5 * rnd()); pts.push([cx + Math.cos(th) * r * 1.3, cy + Math.sin(th) * r]); }
    const al = (0.18 + rnd() * 0.18) * fade * sat(a / 0.3); strokeP(splinePath(pts), C.mint, 3, al, null, 0); cvs(pts, al, C.mint, 12);
  }
  T('F ' + (1001 + Math.floor(Math.max(0, a - 0.5) * 30 * 1.6)), W / 2, 800, { size: 96, weight: 700, align: 'center', color: C.mint, alpha: 0.85 * fade * sat((a - 0.5) / 0.3) });
  const s = lerp(3.2, 1, eout((a - 0.15) / 0.22)); const al = sat((a - 0.15) / 0.08) * fade;
  const sh = a > 0.37 && a < 0.7 ? Math.sin(a * 90) * 9 * (1 - (a - 0.37) / 0.33) : 0;
  ctx.save(); ctx.translate(W / 2 + sh, 560); ctx.scale(s, s);
  let sz = 250; const w = tw('ROTOSCOPING', sz, 'disp', 900, -4); if (w > 1640) sz *= 1640 / w;
  T('ROTOSCOPING', 0, 70, { size: sz, font: 'disp', weight: 900, align: 'center', ls: -4, alpha: al }); ctx.restore();
  T('VFX EXPLAINED', W / 2, 395, { size: 44, weight: 700, align: 'center', color: C.mint, ls: 14, alpha: fade * eout((a - 0.5) / 0.4) });
}
function ovShape(t, S) {
  plateLabel(S, S.dim);
  const poly = plateHull(S.tp), sh = mapShape(rotoFromPoly(poly, 12), S), fade = 1 - ss(37.6, 38.0, t) * 0;
  if (t < 20.4) return;
  if (t < 30.3) {
    const n = Math.min(12, Math.floor((t - 20.6) / 0.33) + 1); if (n <= 0) return;
    const tens = eio((t - 25.2) / 1.1), closeA = ss(24.6, 25.0, t);
    if (closeA <= 0) line(sh.slice(0, n), C.mint, 5, 1, [14, 10], 8);
    else if (tens <= 0) { line(sh.concat([sh[0]]), C.mint, 5, 1, [14, 10], 8); }
    else rotoShape(sh, C.mint, 1, { tension: tens, fill: 0.12 * tens, points: false });
    // bezier handles on two points
    const ha = ss(26.3, 26.7, t) * (1 - ss(29.9, 30.3, t));
    if (ha > 0) for (const i of [2, 8]) { const p = sh[i], a = sh[(i + 11) % 12], b = sh[(i + 1) % 12], hx = (b[0] - a[0]) / 6 * 2.4, hy = (b[1] - a[1]) / 6 * 2.4;
      line([[p[0] - hx, p[1] - hy], [p[0] + hx, p[1] + hy]], C.white, 4, ha, null, 8); dot(p[0] - hx, p[1] - hy, 11, C.white, ha); dot(p[0] + hx, p[1] + hy, 11, C.white, ha); }
    cvs(sh.slice(0, n));
    const last = sh[n - 1], a = (t - 20.6) / 0.33 - (n - 1); if (a < 1 && t < 24.7) ring(last[0], last[1], 12 + 40 * a, C.white, 3, 1 - a);
    topLabel(`${n} POINTS`, null, C.white, ss(21.4, 21.7, t) * (1 - ss(25.8, 26.1, t)));
    topLabel('BEZIER CURVES', null, C.mint, ss(26.2, 26.5, t) * (1 - ss(29.9, 30.2, t)));
    return;
  }
  // sloppy versus clean
  const bad = ss(30.3, 30.6, t) * (1 - ss(33.3, 33.6, t)), good = ss(33.4, 33.7, t);
  if (bad > 0) {
    const many = mapShape(rotoFromPoly(poly, 36).map((p, k) => { const c = centroid(poly), dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy); const r = 9 * (hash(7, k) * 2 - 1); return [p[0] + dx / l * r, p[1] + dy / l * r]; }), S);
    rotoShape(many, C.coral, bad, { tension: 0.35, fill: 0.08 }); topLabel('36 POINTS', 'x', C.coral, bad);
  }
  if (good > 0) { rotoShape(sh, C.mint, good * (1 - ss(37.5, 37.9, t) * 0)); topLabel('12 POINTS', 'ok', C.mint, good * (1 - ss(37.4, 37.8, t))); }
  if (bad <= 0 && good <= 0) rotoShape(sh, C.mint, 1);
}
function ovKeys(t, S) {
  plateLabel(S, 1);
  const poly = plateHull(S.tp); let shapeP, keys = [], step = 0;
  if (t < 42.8) shapeP = plateShape(KEY0 / 24);
  else {
    step = t < 50.9 ? 48 : t < 52.9 ? 12 : 4;
    shapeP = keyedShape(S.tp, step, KEY0);
    keys = keyList(S, step, KEY0, m => { if (step === 12 && m % 4 !== 0) return 50.9 + (((m % 4) + 4) % 4) * 0.08; if (step === 4 && m % 3 !== 0) return 52.9 + (((m % 3) + 3) % 3) * 0.08; return null; });
  }
  const d = drift(shapeP, poly), sh = mapShape(shapeP, S), col = d < 8 ? C.mint : C.coral;
  const dShow = step ? intervalDrift(q => keyedShape(q, step, KEY0), S.tp, step, KEY0) : d;
  rotoShape(sh, col, 1, { fill: 0.1 });
  const ta = ss(42.8, 43.2, t) * (1 - ss(57.5, 57.9, t));
  timeline(S, keys, ta);
  if (step) T(`KEY EVERY ${step} FRAMES`, 160, 790, { size: 40, weight: 700, color: C.white, alpha: ta, bg: 0.7 });
  if (t > 42.8 && t < 46.4 && step) { const f = S.tp * 24, u = ((f - KEY0) % step + step) % step; T(u < 0.5 ? 'KEY' : 'IN-BETWEEN', 1760, 790, { size: 40, weight: 700, align: 'right', color: u < 0.5 ? C.mint : C.white, alpha: ta * ss(43.6, 43.9, t), bg: 0.7 }); }
  driftReadout(dShow, ss(39.0, 39.4, t) * (1 - ss(57.5, 57.9, t)));
}
function ovTrack(t, S) {
  plateLabel(S, 1);
  const poly = plateHull(S.tp); let shapeP, keys = [];
  const linked = t >= 65.2, sparse = t >= 69.6;
  if (!linked) shapeP = keyedShape(S.tp, 4, KEY0);
  else shapeP = linkedShape(S.tp, sparse ? 24 : 0, KEYT);
  const d = drift(shapeP, poly), sh = mapShape(shapeP, S);
  rotoShape(sh, d < 8 ? C.mint : C.coral, 1 - ss(73.5, 73.9, t), { fill: 0.1 });
  window._trkDrift = d;
  // the tracker
  const ta = ss(62.4, 62.7, t) * (1 - ss(73.5, 73.9, t));
  if (ta > 0) {
    const T0 = zoomMap(track(S.tp), S);
    let prev = null; for (let i = 0; i <= 24; i++) { const tt = Math.max(62.4, t - 0.8 + i / 30); const q = zoomMap(track(tpOf(tt)), S); if (prev) line([prev, q], C.mint, 4, ta * i / 24 * 0.9); prev = q; }
    ctx.save(); ctx.globalAlpha = ta; ctx.strokeStyle = C.mint; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.strokeRect(T0[0] - 75, T0[1] - 75, 150, 150); ctx.restore();
    tracker(T0[0], T0[1], 56 * (1 + 1.2 * (1 - eout((t - 62.4) / 0.35))), C.mint, ta, 5);
    if (linked) { const c = centroid(sh), la = ss(65.2, 65.6, t) * ta; line([T0, c], C.white, 3, la, [10, 8]); dot(c[0], c[1], 9, C.white, la); T('LINKED', (T0[0] + c[0]) / 2 + 24, (T0[1] + c[1]) / 2 - 18, { size: 40, weight: 700, color: C.white, alpha: la, bg: 0.6 }); }
  }
  timeline(S, sparse ? keyList(S, 24, KEYT, m => (m > 0 ? 69.6 + Math.min(m, 6) * 0.08 : null)) : keyList(S, 4, KEY0), (1 - ss(58.8, 59.3, t)) + ss(69.6, 70.0, t) * (1 - ss(73.5, 73.9, t)));
  topLabel('120 KEYS', null, C.white, ss(59.0, 59.3, t) * (1 - ss(62.0, 62.3, t)));
  driftReadout(d, ss(65.6, 66.0, t) * (1 - ss(69.4, 69.7, t)));
  topLabel('120 KEYS → 20 KEYS', 'ok', C.mint, ss(69.9, 70.2, t) * (1 - ss(73.5, 73.9, t)));
}
function ovFeather(t, S) {
  plateLabel(S, 1);
  const sh = mapShape(plateShape(S.tp, S.shake), S), la = 1 - ss(93.3, 93.8, t);
  const lineA = ss(75.2, 75.6, t) * la * (1 - ss(80.5, 80.9, t) + ss(85.6, 86.0, t) * 0.65);
  strokeP(splinePath(sh), C.mint, 4, lineA, null, 8);
  if (S.comp && S.comp.feather > 0.5) {                     // feather band: outer edge dashed
    const c = centroid(sh), f = S.comp.feather * 0.9;
    const outer = sh.map(p => { const dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * f, p[1] + dy / l * f]; });
    strokeP(splinePath(outer), C.mint, 4, la * ss(85.6, 86.2, t), [16, 12], 6);
  }
  topLabel('EDGE', null, C.white, ss(75.6, 75.9, t) * (1 - ss(77.2, 77.5, t)));
  topLabel('MOTION BLUR', null, C.white, ss(77.9, 78.2, t) * (1 - ss(80.1, 80.4, t)));
  topLabel('HARD EDGE', 'x', C.coral, ss(81.0, 81.3, t) * (1 - ss(85.2, 85.5, t)));
  topLabel('FEATHER', null, C.mint, ss(85.7, 86.0, t) * (1 - ss(89.1, 89.4, t)));
  topLabel('SOFT EDGE', 'ok', C.mint, ss(89.5, 89.8, t) * la);
}
function drawMatte(S, alpha) {
  if (alpha <= 0.003) return;
  buildMask(cMat, mapShape(plateShape(S.tp), { ...S, Z: 1, zsrc: [0, 0], zdst: [0, 0] }), 7, '#000');
  ctx.save(); ctx.globalAlpha = alpha;
  if (S.pix > 0.001) {
    const hh = plateHull(S.tp), E = hh.reduce((a, b) => (b[0] > a[0] ? b : a)), w = Math.exp(lerp(Math.log(W), Math.log(44), S.pix)), h = w * H / W, cx = lerp(W / 2, E[0], eio(S.pix * 1.3)), cy = lerp(H / 2, E[1], eio(S.pix * 1.3));
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.drawImage(cMat, cx - w / 2, cy - h / 2, w, h, 0, 0, W, H); ctx.imageSmoothingEnabled = true;
    const cell = W / w; if (cell > 12) { const ox = ((-(cx - w / 2)) % 1 + 1) % 1 * cell, oy = ((-(cy - h / 2)) % 1 + 1) % 1 * cell; ctx.globalAlpha = alpha * ss(12, 30, cell) * 0.35;
      ctx.strokeStyle = '#6f86c9'; ctx.lineWidth = 2; ctx.beginPath(); for (let x = ox; x < W; x += cell) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = oy; y < H; y += cell) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); }
  } else ctx.drawImage(cMat, 0, 0);
  ctx.restore();
}
let PIX_E = [W / 2, H / 2];
function ovMatte(t, S) {
  plateLabel(S, 1 - S.matte);
  if (S.matte < 1) strokeP(splinePath(mapShape(plateShape(S.tp), S)), C.mint, 4, (1 - S.matte) * ss(94.2, 94.5, t), null, 8);
  // where to put the numbers: on the rock, and in the empty black above-right of it
  const sh = mapShape(plateShape(S.tp), S), c = centroid(sh), pz = S.pix;
  const lab = (str, x, y, a) => labelMark(str, null, x, y, { size: 72, color: C.white, alpha: a, bg: 0.75, weight: 800 });
  topLabel('MATTE', null, C.white, ss(95.4, 95.7, t) * (1 - ss(97.1, 97.4, t)));
  lab('1.0', c[0], c[1] + 26, ss(97.5, 97.8, t) * (1 - pz) * (1 - ss(104.2, 104.5, t)));
  lab('0.0', 1460, 330, ss(99.7, 100.0, t) * (1 - pz) * (1 - ss(104.2, 104.5, t)));
  const zl = ss(0.85, 1, pz);
  lab('1.0', W * 0.2, 560, zl); lab('0.5', W * 0.5, 560, zl * ss(101.6, 102.6, t)); lab('0.0', W * 0.8, 560, zl);
  topLabel('SOFT EDGE', null, C.white, zl * ss(102.6, 102.9, t));
  if (t > 104.4) T('F ' + frameOf(S.tp), W / 2, 860, { size: 84, weight: 800, align: 'center', color: C.mint, alpha: ss(104.5, 104.8, t) * (1 - ss(109.2, 109.5, t)), bg: 0.6 });
}
function ovComp(t, S) {
  plateLabel(S, S.matte || S.cgOnly ? 0 : 1);
  if (t < FLIP[0]) {
    const sh = mapShape(plateShape(S.tp), S), mo = ss(115.8, 116.3, t) * (1 - ss(116.8, 117.4, t));
    if (mo > 0) { const P = splinePath(sh); fillP(P, '#ffffff', 0.55 * mo); strokeP(P, C.white, 5, mo); }
    if (t >= 116.6 && t < 117.6) strokeP(splinePath(sh), C.mint, 6, 1 - sat((t - 116.6) / 1.0), null, 18);
    topLabel('CG ON TOP', 'x', C.coral, ss(113.0, 113.3, t) * (1 - ss(115.6, 115.8, t)));
    topLabel('MATTE', null, C.white, ss(115.9, 116.1, t) * (1 - ss(116.9, 117.1, t)));
    topLabel('ROCK IN FRONT', 'ok', C.mint, ss(118.6, 118.9, t) * (1 - ss(120.2, 120.5, t)));
    return;
  }
  const st = S.flip, a = t - FLIP[st], al = ss(0, 0.2, a) * (1 - ss(127.6, 127.95, t) * (st === 3 ? 1 : 0));
  const labs = [['PLATE', C.white], ['+ CG', C.pink], ['× MATTE', C.white], ['= RESULT', C.mint]];
  const p = eback(a / 0.35); ctx.save(); ctx.translate(W / 2, 210); ctx.scale(p, p); labelMark(labs[st][0], st === 3 ? 'ok' : null, 0, 0, { size: 84, color: labs[st][1], alpha: al, bg: 0.7, weight: 800 }); ctx.restore();
}
function ovCheck(t, S) {
  plateLabel(S, S.dim);
  if (t < 141.4) {
    const sh = S.comp ? compShape(S) : mapShape(plateShape(S.tp), S), boil = !!S.comp, fixed = t >= 139.5;
    // onion skin: the two previous frames
    if (t > 134.4 && t < 136.8) for (const [k, a] of [[1, 0.45], [2, 0.22]]) strokeP(splinePath(mapShape(plateShape(S.tp - k / 24), S)), C.mint, 3, a * ss(134.4, 134.7, t), null, 0);
    const on = t >= 131.6 && t < 134.4 && Math.floor((t - 131.6) / 0.5) % 2 === 0;
    if (on) fillP(splinePath(sh), C.mint, 0.42);
    strokeP(splinePath(sh), boil ? C.coral : C.mint, 5, ss(128.6, 129.0, t), null, 10);
    cvs(sh, ss(128.6, 129.0, t), boil ? C.coral : C.mint, 14);
    topLabel('F ' + frameOf(S.tp), null, C.mint, ss(128.7, 129.0, t) * (1 - ss(141.1, 141.4, t)), 210, 80);
    if (t >= 131.6 && t < 134.4) topLabel(on ? 'MATTE ON' : 'MATTE OFF', null, C.white, 1, 330, 60);
    if (t >= 134.4 && t < 136.8) topLabel('ONION SKIN', null, C.white, ss(134.5, 134.8, t), 330, 60);
    if (boil) topLabel('BOIL', 'x', C.coral, ss(137.0, 137.2, t), 330, 60);
    if (fixed) topLabel('SMOOTH', 'ok', C.mint, ss(139.5, 139.7, t) * (1 - ss(141.1, 141.4, t)), 330, 60);
    return;
  }
  const pa = sat((t - 141.4) / 0.3) * S.dim * (1 - ss(147.3, 147.6, t));
  ctx.save(); ctx.globalAlpha = pa; crystalBadges(S, t, 0.6); ctx.restore();
  if (S.wipe != null) wipeLine(S.wipe);
  topLabel('BEHIND', 'ok', C.mint, ss(147.6, 147.9, t) * (1 - ss(153.5, 153.8, t)));
}
function ovOutro(t) {
  const a = t - 154; const al = ss(0.1, 0.6, a);
  T('VFX EXPLAINED', 130, 330, { size: 44, weight: 700, color: C.mint, ls: 12, alpha: al });
  ctx.save(); ctx.translate((1 - eout((a - 0.2) / 0.6)) * -60, 0);
  T('NEXT', 130, 470, { size: 60, weight: 700, color: C.dim, alpha: ss(0.3, 0.8, a), ls: 6 });
  T('KEYING', 126, 590, { size: 118, font: 'disp', weight: 900, alpha: ss(0.4, 0.9, a), ls: -2 }); ctx.restore();
  // teaser: a green backing dissolving to transparency, leaving the crystal
  const ra = ss(0.8, 1.4, a); if (ra <= 0) return;
  const x0 = 130, y0 = 650, w = 600, h = 240, wipe = x0 + w * eio((a - 1.8) / 2.6);
  ctx.save(); ctx.globalAlpha = ra; rrect(x0, y0, w, h, 12); ctx.clip();
  for (let y = y0; y < y0 + h; y += 24) for (let x = x0; x < x0 + w; x += 24) { ctx.fillStyle = ((x - x0) / 24 + (y - y0) / 24) % 2 ? '#2a3350' : '#1b2238'; ctx.fillRect(x, y, 24, 24); }
  ctx.fillStyle = '#22c35a'; ctx.fillRect(wipe, y0, x0 + w - wipe, h);
  const bx = 430, by = 880, k = 0.62; ctx.fillStyle = C.pink;
  for (const poly of [[[-62, 0], [-70, -195], [0, -262], [70, -195], [62, 0]], [[-150, 0], [-168, -66], [-112, -92], [-70, 0]], [[150, 0], [172, -74], [116, -92], [70, 0]]]) { ctx.beginPath(); poly.forEach(([x, y], i) => i ? ctx.lineTo(bx + x * k, by + y * k) : ctx.moveTo(bx + x * k, by + y * k)); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  ctx.save(); ctx.globalAlpha = ra; ctx.strokeStyle = C.white; ctx.lineWidth = 3; rrect(x0, y0, w, h, 12); ctx.stroke(); ctx.restore();
  if (wipe > x0 + 2 && wipe < x0 + w - 2) line([[wipe, y0], [wipe, y0 + h]], C.white, 4, ra, null, 12);
}

// ───────────────────────── frame
function renderFrame(t) {
  const S = buildState(t);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.clearRect(0, 0, W, H);
  if (!S.comp || S.comp.amount < 1) drawPlain(S);
  if (S.comp) { const R = compositeInto(S, compShape(S), S.comp.feather); ctx.save(); ctx.globalAlpha = S.comp.amount; ctx.drawImage(R, 0, 0); ctx.restore(); }
  if (S.matte > 0) drawMatte(S, S.matte);
  if (S.dim < 0.999 && ((t >= 12 && t < 18) || t >= 154)) {
    const g = ctx.createRadialGradient(W / 2, 470, 60, W / 2, 470, 1100); g.addColorStop(0, `rgba(42,58,110,${0.34 * (1 - S.dim)})`); g.addColorStop(1, 'rgba(13,18,32,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (t < 12) ovHook(t, S); else if (t < 18) ovTitle(t); else if (t < 38) ovShape(t, S); else if (t < 58) ovKeys(t, S); else if (t < 74) ovTrack(t, S);
  else if (t < 94) ovFeather(t, S); else if (t < 110) ovMatte(t, S); else if (t < 128) ovComp(t, S); else if (t < 154) ovCheck(t, S); else ovOutro(t);
  chapterCard(t); progressBar(t); captions(t);
}

async function init() {
  TL = await (await fetch('./timeline.json')).json();
  await Promise.all(['900 100px "Inter Display"', '800 100px "Inter Display"', '600 50px Inter', '500 40px "JetBrains Mono"', '600 40px "JetBrains Mono"', '700 40px "JetBrains Mono"', '800 40px "JetBrains Mono"'].map(f => document.fonts.load(f)));
  // framing anchors
  const hA = plateHull(KEY0 / 24); ROCK_N = toN(centroid(hA));
  const hE = plateHull(tpOf(85)); const right = hE.reduce((a, b) => (b[0] > a[0] ? b : a)); EDGE_N = toN([right[0], right[1] - 40]);
  const hP = plateHull(tpOf(102)); PIX_E = hP.reduce((a, b) => (b[0] > a[0] ? b : a));
  // tracker: the front-most rock vertex near mid height
  let best = -1e9; plate.rockVerts.forEach((v, i) => { const s = v.y - 2 * Math.abs(v.z - plate.ROCK_C.z) - 0.5 * Math.abs(v.x - plate.ROCK_C.x); if (s > best) { best = s; TV = i; } });
  window.renderFrame = renderFrame;
  window.grab = (q = 0.96) => out.toDataURL('image/jpeg', q);
  window.INFO = { ROCK_N, EDGE_N, KEY0, KEYT, TV };
  window.READY = true;
}
init().catch(e => { window.ERR = String(e.stack || e); });
