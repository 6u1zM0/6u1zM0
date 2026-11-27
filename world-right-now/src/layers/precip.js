import * as THREE from 'three';
import { SOURCES, PAGE_POLL_SECONDS } from '../config.js';

// NASA GPM IMERG precipitation as a soft veil on the globe. The GIBS image uses
// a radar-style palette (green -> yellow -> red for rain, blues for snow);
// the shader turns it into calm pale tones that fit the scene.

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
  uniform float opacity;
  uniform vec2 texel;
  uniform float time;
  varying vec2 vUv;
  varying vec3 vObjN;
  vec4 tap(vec2 o) { return texture2D(map, vUv + o * texel); }
  // smooth bicubic (B-spline) sampling from 4 bilinear taps: removes the
  // square 0.1° cells without blurring the whole field
  vec4 bicubic(vec2 uv) {
    vec2 st = uv / texel - 0.5;
    vec2 i = floor(st);
    vec2 f = st - i;
    vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
    vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
    vec2 w3 = f3 / 6.0;
    vec2 s0 = w0 + w1, s1 = w2 + w3;
    vec2 t0 = (i - 0.5 + w1 / s0) * texel, t1 = (i + 1.5 + w3 / s1) * texel;
    // (i is in texel units relative to st, so add the half-texel back)
    t0 += 0.5 * texel; t1 += 0.5 * texel;
    return (texture2D(map, vec2(t0.x, t0.y)) * s0.x + texture2D(map, vec2(t1.x, t0.y)) * s1.x) * s0.y +
           (texture2D(map, vec2(t0.x, t1.y)) * s0.x + texture2D(map, vec2(t1.x, t1.y)) * s1.x) * s1.y;
  }
  float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y);
    float b = mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    // small blur to soften the 0.1° pixel edges
    vec4 c = bicubic(vUv);
    // fine static detail on the edges of rain areas
    vec3 nn = normalize(vObjN);
    float dn = n3(nn * 160.0) * 0.6 + n3(nn * 340.0) * 0.4;
    c.a = clamp(c.a + (dn - 0.5) * 0.5 * c.a * (1.0 - c.a) * 4.0, 0.0, 1.0);
    if (c.a < 0.05) discard;
    vec3 rgb = c.rgb / max(c.a, 0.001);

    // Decode the GIBS palette: rain = green -> yellow -> red, snow = cyan -> blue
    float snow = step(max(rgb.r, rgb.g) * 0.85, rgb.b) * step(0.45, rgb.b);
    float rainI = clamp(rgb.r * (1.0 - 0.5 * rgb.g) * 1.15, 0.0, 1.0);
    float snowI = clamp(1.0 - rgb.g * 0.7, 0.0, 1.0);

    // Rain: teal (light) -> blue (moderate) -> violet (heavy)
    vec3 light = vec3(0.18, 0.86, 0.92);
    vec3 mid = vec3(0.24, 0.52, 1.00);
    vec3 heavy = vec3(0.82, 0.36, 1.00);
    vec3 rainC = rainI < 0.5 ? mix(light, mid, rainI * 2.0) : mix(mid, heavy, rainI * 2.0 - 1.0);
    vec3 snowC = vec3(0.96, 0.98, 1.0);
    vec3 col = mix(rainC, snowC, snow);

    // Slow, large-scale shimmer drifting through the precipitation. Kept low
    // frequency on purpose: fine animated noise compresses badly on streams.
    vec2 p = vUv * vec2(360.0, 180.0);
    float sh = vnoise(p * 0.9 + vec2(time * 0.05, -time * 0.18));
    float sh2 = vnoise(p * 2.1 + vec2(-time * 0.07, -time * 0.32));
    float shimmer = 0.78 + 0.32 * (sh * 0.6 + sh2 * 0.4);

    float s = dot(normalize(vObjN), sunDir);
    float lightAmt = 0.55 + 0.45 * smoothstep(-0.2, 0.25, s);
    float inten = mix(rainI, snowI, snow);
    float a = c.a * (0.45 + 0.45 * inten) * opacity * shimmer;
    gl_FragColor = vec4(col * lightAmt * (1.0 + 0.25 * inten), a);
  }
`;

export function createPrecipitation(sunDirUniform) {
  const uniforms = {
    map: { value: null },
    sunDir: sunDirUniform,
    opacity: { value: 0.9 },
    texel: { value: new THREE.Vector2(1 / 3600, 1 / 1800) },
    time: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.0045, 160, 96), mat);
  mesh.renderOrder = 2;
  mesh.visible = false;

  const loader = new THREE.TextureLoader();
  function load() {
    loader.load(
      `${import.meta.env.BASE_URL}${SOURCES.precipitation.publicPath}?t=${Date.now()}`,
      (tex) => {
        tex.colorSpace = THREE.NoColorSpace; // keep palette values as-is
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = 8;
        tex.wrapS = THREE.RepeatWrapping;
        const old = uniforms.map.value;
        uniforms.map.value = tex;
        uniforms.texel.value.set(1 / tex.image.width, 1 / tex.image.height);
        mesh.visible = true;
        if (old) old.dispose();
      },
      undefined,
      () => {} // keep the last good image
    );
  }
  load();
  setInterval(load, PAGE_POLL_SECONDS.precipitation * 1000);
  return {
    mesh,
    update(tSec) {
      uniforms.time.value = tSec;
    },
  };
}
