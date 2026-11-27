import * as THREE from 'three';
import { SOURCES, PAGE_POLL_SECONDS } from '../config.js';

// Aurora: NOAA SWPC OVATION probability of visible aurora on a 1° grid,
// drawn as a soft green glow (red-violet fringe where strongest) floating a
// little above the surface, visible on the night side, with a slow ripple.

const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vObjN = normalize(position);
    vViewN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunDir;
  uniform float time;
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float p = texture2D(map, vUv).r * 255.0 / 100.0;      // probability 0..1
    float a = smoothstep(0.03, 0.5, p);
    if (a < 0.002) discard;
    // curtains: ripples drifting along longitude
    float lon = vUv.x * 360.0;
    float n1 = vnoise(vec2(lon * 0.22 + time * 0.12, vUv.y * 30.0 + time * 0.03));
    float n2 = vnoise(vec2(lon * 0.9 - time * 0.2, vUv.y * 60.0));
    float rip = 0.55 + 0.35 * n1 + 0.15 * n2;
    float night = 1.0 - smoothstep(-0.15, 0.1, dot(normalize(vObjN), sunDir));
    // brighter toward the limb (we look through more of the glowing layer)
    float limb = 1.0 + 1.2 * pow(1.0 - max(dot(normalize(vViewN), normalize(-vViewPos)), 0.0), 2.0);
    vec3 green = vec3(0.25, 1.0, 0.55);
    vec3 crimson = vec3(0.9, 0.25, 0.55);
    vec3 col = mix(green, crimson, smoothstep(0.45, 0.9, p) * 0.5);
    float alpha = a * rip * night * limb * 0.85;
    gl_FragColor = vec4(col * alpha, 1.0);
  }
`;

export function createAurora(sunDirUniform) {
  const W = 360, H = 181;
  const data = new Uint8Array(W * H);
  const tex = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  const uniforms = { map: { value: tex }, sunDir: sunDirUniform, time: { value: 0 } };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.018, 160, 96),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  mesh.renderOrder = 3;
  mesh.visible = false;
  // The grid's row 0 is 90°N; sphere UV v=1 is the north pole: flip rows on upload.
  const info = { max: 0, forecast: null };
  let lastUpdated = 0;
  async function check() {
    try {
      const res = await fetch(import.meta.env.BASE_URL + SOURCES.aurora.metaPath, { cache: 'no-store' });
      if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return;
      const meta = await res.json();
      if (meta.updated === lastUpdated) return;
      const bin = await fetch(`${import.meta.env.BASE_URL}${meta.path}?t=${meta.updated}`, { cache: 'no-store' });
      const buf = new Uint8Array(await bin.arrayBuffer());
      if (buf.length !== W * H) return;
      for (let y = 0; y < H; y++) data.set(buf.subarray(y * W, (y + 1) * W), (H - 1 - y) * W);
      tex.needsUpdate = true;
      mesh.visible = true;
      lastUpdated = meta.updated;
      info.max = meta.max;
      info.forecast = meta.forecast;
    } catch {
      /* keep the last good aurora */
    }
  }
  check();
  setInterval(check, PAGE_POLL_SECONDS.aurora * 1000);
  return {
    mesh,
    info,
    /** preview aid: fill the grid with a synthetic auroral oval of the given strength (0..100) */
    testOval(strength) {
      for (let y = 0; y < H; y++) {
        const lat = -90 + y; // rows were flipped on upload: row 0 = 90°S
        for (let x = 0; x < W; x++) {
          const lon = -180 + x;
          const centre = 67 + 4 * Math.cos(((lon + 70) * Math.PI) / 180);
          const v = Math.exp(-(((Math.abs(lat) - centre) / 3.2) ** 2)) * strength * (0.7 + 0.3 * Math.sin(lon * 0.12));
          data[y * W + x] = Math.max(0, Math.min(100, Math.round(v)));
        }
      }
      tex.needsUpdate = true;
      mesh.visible = true;
    },
    update(tSec) {
      uniforms.time.value = tSec;
    },
  };
}
