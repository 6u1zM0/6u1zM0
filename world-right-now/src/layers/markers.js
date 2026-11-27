import * as THREE from 'three';
import { latLonToVec } from '../astro.js';

// One pooled point cloud for everything pinned to the surface:
// earthquake epicentres, natural events (EONET) and viewer lights.
// Rebuilt only when a data file changes; no per-frame allocation.

const CAP = 4096;
const R = 1.006;

const vert = /* glsl */ `
  attribute vec3 color;
  attribute float size;
  attribute float kind;     // 0 quake, 1 event, 2 viewer
  attribute float phase;
  uniform float time;
  uniform float pixelRatio;
  uniform vec3 sunDir;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 n = normalize(position);
    float night = 1.0 - smoothstep(-0.15, 0.15, dot(n, sunDir));
    float a = 0.85;
    float s = size;
    if (kind > 1.5) {            // viewers: warm twinkle, brighter at night
      float tw = 0.75 + 0.25 * sin(time * 1.3 + phase * 6.283);
      a = (0.55 + 0.45 * night) * tw;
      s *= 0.9 + 0.2 * tw;
    } else if (kind > 0.5) {     // natural events: slow breathing
      a = 0.65 + 0.25 * sin(time * 0.8 + phase * 6.283);
    }
    vColor = color;
    vAlpha = a;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // fade out toward the limb
    vec3 nv = normalize(normalMatrix * n);
    vAlpha *= smoothstep(0.0, 0.25, dot(nv, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
    gl_PointSize = s * pixelRatio;
  }
`;
const frag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    float core = exp(-d2 * 6.0);
    float halo = exp(-d2 * 1.6) * 0.35;
    gl_FragColor = vec4(vColor * (core + halo) * vAlpha, 1.0);
  }
`;

const EVENT_COLORS = {
  wildfires: [1.0, 0.55, 0.22],
  volcanoes: [1.0, 0.32, 0.22],
  severeStorms: [0.55, 0.85, 1.0],
  seaLakeIce: [0.78, 0.9, 1.0],
  floods: [0.4, 0.62, 1.0],
  dustHaze: [0.9, 0.8, 0.55],
  landslides: [0.85, 0.65, 0.45],
  snow: [0.9, 0.95, 1.0],
  other: [0.85, 0.85, 0.85],
};
export const eventColorCss = (cat) => {
  const c = EVENT_COLORS[cat] || EVENT_COLORS.other;
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
};

export function createMarkers(renderer, sunDirUniform) {
  const pos = new Float32Array(CAP * 3);
  const col = new Float32Array(CAP * 3);
  const size = new Float32Array(CAP);
  const kind = new Float32Array(CAP);
  const phase = new Float32Array(CAP);
  const geo = new THREE.BufferGeometry();
  const attrs = {
    position: new THREE.BufferAttribute(pos, 3),
    color: new THREE.BufferAttribute(col, 3),
    size: new THREE.BufferAttribute(size, 1),
    kind: new THREE.BufferAttribute(kind, 1),
    phase: new THREE.BufferAttribute(phase, 1),
  };
  for (const [k, a] of Object.entries(attrs)) geo.setAttribute(k, a);
  geo.setDrawRange(0, 0);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  const uniforms = { time: { value: 0 }, pixelRatio: { value: renderer.getPixelRatio() }, sunDir: sunDirUniform };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;

  const sets = { quakes: [], events: [], viewers: [] };
  const v = new THREE.Vector3();

  function rebuild() {
    let i = 0;
    const push = (lat, lon, rgb, sz, k, ph) => {
      if (i >= CAP) return;
      latLonToVec(lat, lon, v);
      pos[i * 3] = v.x * R;
      pos[i * 3 + 1] = v.y * R;
      pos[i * 3 + 2] = v.z * R;
      col[i * 3] = rgb[0];
      col[i * 3 + 1] = rgb[1];
      col[i * 3 + 2] = rgb[2];
      size[i] = sz;
      kind[i] = k;
      phase[i] = ph;
      i++;
    };
    for (const e of sets.events) {
      push(e.lat, e.lon, EVENT_COLORS[e.category] || EVENT_COLORS.other, e.category === 'wildfires' ? 4 : 6, 1, Math.random());
    }
    const now = Date.now();
    for (const q of sets.quakes) {
      const ageH = (now - q.time) / 3600000;
      const fresh = Math.max(0.35, 1 - ageH / 24);
      push(q.lat, q.lon, [1.0 * fresh, 0.5 * fresh, 0.45 * fresh], 4 + Math.max(0, q.mag - 2.5) * 2.6, 0, 0);
    }
    for (const w of sets.viewers) {
      push(w.lat, w.lon, [1.0, 0.84, 0.52], 11 + Math.log2(1 + w.n) * 3, 2, Math.random());
    }
    for (const a of Object.values(attrs)) a.needsUpdate = true;
    geo.setDrawRange(0, i);
  }
  // quake brightness depends on age: refresh once a minute
  setInterval(rebuild, 60000);

  return {
    points,
    setQuakes(q) { sets.quakes = q; rebuild(); },
    setEvents(e) { sets.events = e; rebuild(); },
    setViewers(w) { sets.viewers = w; rebuild(); },
    update(tSec) { uniforms.time.value = tSec; },
  };
}
