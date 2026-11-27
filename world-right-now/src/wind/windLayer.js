import * as THREE from 'three';
import { WIND, SOURCES } from '../config.js';
import { sampleWind, loadWindGrid } from './field.js';

// earth.nullschool-style flow lines. Particles live in lat/lon on the CPU
// (cheap math, fixed arrays). Each frame their short movement segments are
// drawn into an equirectangular render target that also fades its previous
// content, entirely on the GPU (ping-pong). A sphere just above the surface
// samples that texture. Nothing is allocated per frame.

const fadeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const fadeFragment = /* glsl */ `
  uniform sampler2D prev;
  uniform float keep;
  varying vec2 vUv;
  void main() {
    float v = texture2D(prev, vUv).r;
    v = max(v * keep - 0.004, 0.0); // subtractive term prevents 8-bit ghosting
    gl_FragColor = vec4(v, 0.0, 0.0, 1.0);
  }
`;
const lineVertex = /* glsl */ `
  attribute float bright;
  varying float vB;
  void main() { vB = bright; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const lineFragment = /* glsl */ `
  varying float vB;
  void main() { gl_FragColor = vec4(vB, 0.0, 0.0, 1.0); }
`;
const sphereVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjN;
  void main() {
    vUv = uv;
    vObjN = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const sphereFragment = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunDir;
  uniform float opacity;
  varying vec2 vUv;
  varying vec3 vObjN;
  void main() {
    float v = texture2D(map, vUv).r;
    float s = dot(normalize(vObjN), sunDir);
    float light = 0.30 + 0.70 * smoothstep(-0.2, 0.3, s);
    float a = clamp(v, 0.0, 1.0) * opacity * light;
    gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * a, 1.0);
  }
`;

export function createWindLayer(renderer, sunDirUniform) {
  const W = WIND.textureWidth;
  const H = W / 2;
  const rtOpts = {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  };
  let rtRead = new THREE.WebGLRenderTarget(W, H, rtOpts);
  let rtWrite = new THREE.WebGLRenderTarget(W, H, rtOpts);
  rtRead.texture.wrapS = rtWrite.texture.wrapS = THREE.RepeatWrapping;

  const cam = new THREE.Camera();
  const fadeScene = new THREE.Scene();
  const fadeMat = new THREE.ShaderMaterial({
    uniforms: { prev: { value: rtRead.texture }, keep: { value: 0.97 } },
    vertexShader: fadeVertex,
    fragmentShader: fadeFragment,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fadeMat);
  quad.frustumCulled = false;
  fadeScene.add(quad);

  // Particles
  const N = WIND.particleCount;
  const lat = new Float32Array(N);
  const lon = new Float32Array(N);
  const age = new Float32Array(N);
  const life = new Float32Array(N);
  const linePos = new Float32Array(N * 2 * 3);
  const lineBright = new Float32Array(N * 2);
  const lineGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage);
  const brAttr = new THREE.BufferAttribute(lineBright, 1).setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('position', posAttr);
  lineGeo.setAttribute('bright', brAttr);
  const lineMat = new THREE.ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  const lineScene = new THREE.Scene();
  lineScene.add(lines);

  const [lifeMin, lifeMax] = WIND.lifeSeconds;
  function respawn(i, randomAge) {
    lat[i] = (Math.asin(Math.random() * 2 - 1) * 180) / Math.PI;
    lon[i] = Math.random() * 360 - 180;
    life[i] = lifeMin + Math.random() * (lifeMax - lifeMin);
    age[i] = randomAge ? Math.random() * life[i] : 0;
  }
  for (let i = 0; i < N; i++) respawn(i, true);

  // Display sphere
  const sphereMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: rtWrite.texture }, sunDir: sunDirUniform, opacity: { value: WIND.opacity } },
    vertexShader: sphereVertex,
    fragmentShader: sphereFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.004, 160, 96), sphereMat);
  sphere.renderOrder = 1;

  const wind = { u: 0, v: 0 };
  const DEG = Math.PI / 180;

  function step(dt, tSec) {
    const k = WIND.speedDegPerSecPerMs * dt;
    for (let i = 0; i < N; i++) {
      const o = i * 6;
      const b = i * 2;
      age[i] += dt;
      if (age[i] > life[i]) {
        respawn(i, false);
        lineBright[b] = lineBright[b + 1] = 0;
        linePos[o] = linePos[o + 3] = 0;
        linePos[o + 1] = linePos[o + 4] = 0;
        continue;
      }
      const la = lat[i];
      const lo = lon[i];
      sampleWind(la, lo, tSec, wind);
      const cl = Math.max(Math.cos(la * DEG), 0.05);
      let nla = la + wind.v * k;
      let nlo = lo + (wind.u * k) / cl;
      if (nla > 89 || nla < -89) {
        respawn(i, false);
        lineBright[b] = lineBright[b + 1] = 0;
        continue;
      }
      if (nlo > 180) nlo -= 360;
      else if (nlo < -180) nlo += 360;
      lat[i] = nla;
      lon[i] = nlo;
      // Segment in clip space of the equirect target (x = lon/180, y = lat/90)
      linePos[o] = lo / 180;
      linePos[o + 1] = la / 90;
      linePos[o + 3] = nlo / 180;
      linePos[o + 4] = nla / 90;
      const speed = Math.sqrt(wind.u * wind.u + wind.v * wind.v);
      // fade in/out over the particle's life; skip segments that wrap the dateline
      const env = Math.min(1, age[i] / 0.8, (life[i] - age[i]) / 0.8);
      const br = Math.abs(nlo - lo) > 90 ? 0 : env * Math.min(1, 0.25 + speed / 14);
      lineBright[b] = lineBright[b + 1] = br;
    }
    posAttr.needsUpdate = true;
    brAttr.needsUpdate = true;
  }

  // Real grid, if/when it exists; otherwise the synthetic field stays.
  async function gridLoop() {
    await loadWindGrid(import.meta.env.BASE_URL + SOURCES.wind.publicPath);
    setTimeout(gridLoop, SOURCES.wind.pageReloadHours * 3600 * 1000);
  }
  gridLoop();

  return {
    mesh: sphere,
    update(dt, tSec) {
      dt = Math.min(dt, 0.1);
      step(dt, tSec);
      fadeMat.uniforms.keep.value = Math.pow(0.5, dt / WIND.trailHalfLifeSeconds);
      fadeMat.uniforms.prev.value = rtRead.texture;
      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(rtWrite);
      renderer.render(fadeScene, cam);
      renderer.render(lineScene, cam);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      sphereMat.uniforms.map.value = rtWrite.texture;
      const t = rtRead;
      rtRead = rtWrite;
      rtWrite = t;
    },
  };
}
