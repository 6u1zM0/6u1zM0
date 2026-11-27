import * as THREE from 'three';
import { latLonToVec } from '../astro.js';

// Soft expanding rings for recent earthquakes. A fixed pool of instanced quads
// lying flat on the globe; data changes only rewrite instance attributes.

const POOL = 64;
const RECENT_HOURS = 6;

const vert = /* glsl */ `
  attribute float strength;
  attribute float arrival;   // seconds (page clock) when the quake appeared live, -1e6 if not live
  attribute float offset;
  uniform float time;
  varying vec2 vUv;
  varying float vStrength;
  varying float vPhase;
  varying float vBoost;
  void main() {
    vUv = uv - 0.5;
    float boost = exp(-max(time - arrival, 0.0) / 90.0) * step(arrival, time);
    float period = mix(7.0, 2.5, boost);
    vPhase = fract((time + offset) / period);
    vStrength = strength;
    vBoost = boost;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  varying vec2 vUv;
  varying float vStrength;
  varying float vPhase;
  varying float vBoost;
  void main() {
    float r = length(vUv) * 2.0;           // 0 centre .. 1 edge
    float ringR = vPhase;
    float ring = exp(-pow((r - ringR) / 0.07, 2.0)) + 0.35 * exp(-r * r / 0.02) * (1.0 - vPhase);
    float a = ring * (1.0 - vPhase) * (vStrength + vBoost * 0.9) * smoothstep(1.0, 0.9, r);
    gl_FragColor = vec4(vec3(1.0, 0.62, 0.55) * a * 1.8, 1.0);
  }
`;

export function createRings() {
  const geo = new THREE.PlaneGeometry(1, 1);
  const strength = new THREE.InstancedBufferAttribute(new Float32Array(POOL), 1);
  const arrival = new THREE.InstancedBufferAttribute(new Float32Array(POOL).fill(-1e6), 1);
  const offset = new THREE.InstancedBufferAttribute(new Float32Array(POOL), 1);
  geo.setAttribute('strength', strength);
  geo.setAttribute('arrival', arrival);
  geo.setAttribute('offset', offset);
  const uniforms = { time: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, POOL);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const arrivals = new Map(); // quake id -> page time it arrived live
  let list = [];

  function rebuild(nowSec) {
    const now = Date.now();
    const recent = list.filter((x) => now - x.time < RECENT_HOURS * 3600000).slice(0, POOL);
    for (let i = 0; i < recent.length; i++) {
      const e = recent[i];
      latLonToVec(e.lat, e.lon, n);
      p.copy(n).multiplyScalar(1.005);
      q.setFromUnitVectors(Z, n);
      const sizeDeg = 2.2 + Math.max(0, e.mag - 2.5) * 1.6;       // ring reach in degrees
      const sz = ((sizeDeg * Math.PI) / 180) * 2;
      s.set(sz, sz, sz);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      const ageH = (now - e.time) / 3600000;
      strength.array[i] = Math.min(1, 0.3 + (e.mag - 2.5) * 0.15) * (0.25 + 0.75 * (1 - ageH / RECENT_HOURS));
      arrival.array[i] = arrivals.has(e.id) ? arrivals.get(e.id) : -1e6;
      offset.array[i] = (i * 2.37) % 7;
    }
    mesh.count = recent.length;
    mesh.instanceMatrix.needsUpdate = true;
    strength.needsUpdate = arrival.needsUpdate = offset.needsUpdate = true;
  }
  setInterval(() => rebuild(), 60000);

  return {
    mesh,
    /** quakes: newest first; `fresh` ids arrived live and get a stronger burst */
    setQuakes(quakes, freshIds, nowSec) {
      for (const id of freshIds) arrivals.set(id, nowSec);
      // forget old arrivals so the map can't grow
      const keep = new Set(quakes.map((x) => x.id));
      for (const id of arrivals.keys()) if (!keep.has(id)) arrivals.delete(id);
      list = quakes;
      rebuild();
    },
    update(nowSec) {
      uniforms.time.value = nowSec;
    },
  };
}
