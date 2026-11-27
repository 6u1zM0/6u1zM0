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
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y);
    float b = mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  // static fine detail, fixed to the ground (no boiling): breaks up the edges
  float detail(vec3 n) {
    return vnoise(n * 110.0) * 0.55 + vnoise(n * 240.0) * 0.3 + vnoise(n * 500.0) * 0.15;
  }
  void main() {
    vec3 n = normalize(vObjN);
    float c = texture2D(map, vUv).r;
    // edge erosion / growth only where the field is partly cloudy
    float edge = clamp(c * (1.0 - c) * 4.0, 0.0, 1.0);
    float d = detail(n);
    float c2 = clamp(c + (d - 0.5) * 0.42 * edge, 0.0, 1.0);
    float cover = smoothstep(0.12, 0.85, c2);
    if (cover < 0.004) discard;

    // relief: compare with the field one step toward the Sun along the surface
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
    vec3 north = cross(n, east);
    float se = dot(sunDir, east), sn = dot(sunDir, north);
    float cl = max(length(n.xz), 0.05);
    // unit step toward the Sun along the surface, ~30 km, converted to UV
    vec2 dir = vec2(se, sn) / max(length(vec2(se, sn)), 1e-3);
    vec2 toSun = vec2(dir.x / (cl * 6.2832), dir.y / 3.1416) * 0.0047;
    float cs = texture2D(map, vUv + toSun).r;
    float relief = clamp(1.0 + (c - cs) * 0.8, 0.86, 1.1);

    float s = dot(n, sunDir);
    float day = smoothstep(-0.12, 0.2, s);
    float lit = 0.25 + 0.75 * smoothstep(-0.05, 0.6, s);
    // thick / high cloud = bright white, thin = slightly grey-blue
    vec3 thin = vec3(0.78, 0.83, 0.90);
    vec3 thick = vec3(1.0);
    vec3 base = mix(thin, thick, smoothstep(0.35, 0.95, c2));
    vec3 dayC = mix(vec3(1.0, 0.85, 0.7), vec3(1.0), smoothstep(0.0, 0.35, s)) * base * lit * relief;
    vec3 nightC = vec3(0.10, 0.13, 0.20) * (0.8 + 0.4 * c2);
    vec3 col = mix(nightC, dayC, day);
    float a = cover * opacity * mix(0.5, 0.94, day);
    gl_FragColor = vec4(col, a);
  }
`;

export function createClouds(sunDirUniform) {
  const uniforms = {
    map: { value: null },
    sunDir: sunDirUniform,
    texel: { value: new THREE.Vector2(1 / 4096, 1 / 2048) },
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
        tex.anisotropy = 8;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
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
