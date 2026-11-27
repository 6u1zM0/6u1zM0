import * as THREE from 'three';
import { SOURCES, PAGE_POLL_SECONDS } from '../config.js';

// Live clouds: one merged grey image (0 = clear, 255 = fully cloudy) built by
// the refresher from geostationary infrared (GOES-East/West, Himawari) and the
// ECMWF model where those satellites don't look. White by day, faint blue-grey
// by night (like a moonlit infrared view), softly blurred.

const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjN;
  void main() {
    vUv = uv;
    vObjN = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunDir;
  uniform vec2 texel;
  uniform float opacity;
  varying vec2 vUv;
  varying vec3 vObjN;
  float tap(vec2 o) { return texture2D(map, vUv + o * texel).r; }
  void main() {
    float c = tap(vec2(0.0)) * 0.4 + (tap(vec2(1.2, 0.0)) + tap(vec2(-1.2, 0.0)) + tap(vec2(0.0, 1.2)) + tap(vec2(0.0, -1.2))) * 0.15;
    c = smoothstep(0.08, 0.95, c);
    float s = dot(normalize(vObjN), sunDir);
    float day = smoothstep(-0.12, 0.2, s);
    float lit = 0.25 + 0.75 * smoothstep(-0.05, 0.6, s);
    // warm tint near the terminator
    vec3 dayC = mix(vec3(1.0, 0.86, 0.72), vec3(1.0), smoothstep(0.0, 0.35, s)) * lit;
    vec3 nightC = vec3(0.10, 0.13, 0.20);
    vec3 col = mix(nightC, dayC, day);
    float a = c * opacity * mix(0.55, 0.92, day);
    gl_FragColor = vec4(col, a);
  }
`;

export function createClouds(sunDirUniform) {
  const uniforms = {
    map: { value: null },
    sunDir: sunDirUniform,
    texel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
    opacity: { value: 1.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.003, 160, 96), mat);
  mesh.renderOrder = 1;
  mesh.visible = false;

  const loader = new THREE.TextureLoader();
  let lastUpdated = 0;
  async function check() {
    try {
      const res = await fetch(import.meta.env.BASE_URL + SOURCES.clouds.metaPath, { cache: 'no-store' });
      if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return;
      const meta = await res.json();
      if (!meta.image || meta.image.updated === lastUpdated) return;
      loader.load(`${import.meta.env.BASE_URL}${meta.image.path}?t=${meta.image.updated}`, (tex) => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        const old = uniforms.map.value;
        uniforms.map.value = tex;
        uniforms.texel.value.set(1 / tex.image.width, 1 / tex.image.height);
        mesh.visible = true;
        lastUpdated = meta.image.updated;
        if (old) old.dispose();
        api.info = meta.image;
      });
    } catch {
      /* keep the last good clouds */
    }
  }
  const api = { mesh, info: null };
  check();
  setInterval(check, PAGE_POLL_SECONDS.clouds * 1000);
  return api;
}
