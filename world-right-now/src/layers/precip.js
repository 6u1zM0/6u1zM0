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
  varying vec2 vUv;
  varying vec3 vObjN;
  vec4 tap(vec2 o) { return texture2D(map, vUv + o * texel); }
  void main() {
    // small blur to soften the 0.1° pixel edges
    vec4 c = tap(vec2(0.0)) * 0.36 + (tap(vec2(1.5, 0.0)) + tap(vec2(-1.5, 0.0)) + tap(vec2(0.0, 1.5)) + tap(vec2(0.0, -1.5))) * 0.16;
    if (c.a < 0.01) discard;
    vec3 rgb = c.rgb / max(c.a, 0.001);
    float snow = step(max(rgb.r, rgb.g) * 0.85, rgb.b) * step(0.45, rgb.b);
    float rainI = clamp(rgb.r * (1.0 - 0.5 * rgb.g), 0.0, 1.0);
    float snowI = clamp(1.0 - rgb.g * 0.7, 0.0, 1.0);
    float inten = mix(rainI, snowI, snow);
    vec3 rainC = mix(vec3(0.42, 0.62, 0.95), vec3(0.85, 0.92, 1.0), rainI);
    vec3 snowC = vec3(0.92, 0.96, 1.0);
    vec3 col = mix(rainC, snowC, snow);
    float s = dot(normalize(vObjN), sunDir);
    float light = 0.35 + 0.65 * smoothstep(-0.2, 0.25, s);
    float a = c.a * (0.22 + 0.5 * inten) * opacity;
    gl_FragColor = vec4(col * light, a);
  }
`;

export function createPrecipitation(sunDirUniform) {
  const uniforms = {
    map: { value: null },
    sunDir: sunDirUniform,
    opacity: { value: 0.85 },
    texel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.0025, 160, 96), mat);
  mesh.renderOrder = 1;
  mesh.visible = false;

  const loader = new THREE.TextureLoader();
  function load() {
    loader.load(
      `${import.meta.env.BASE_URL}${SOURCES.precipitation.publicPath}?t=${Date.now()}`,
      (tex) => {
        tex.colorSpace = THREE.NoColorSpace; // keep palette values as-is
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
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
  return { mesh };
}
