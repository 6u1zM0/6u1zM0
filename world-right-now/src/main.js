import * as THREE from 'three';
import { SCENE, AUDIO, RELIABILITY, CREDIT_LINE, TITLE } from './config.js';
import { subSolarPoint, latLonToVec } from './astro.js';
import { createEarth } from './earth.js';
import { createSatellites } from './satellites/satellites.js';
import { createWindLayer } from './wind/windLayer.js';
import { createMusic } from './audio/music.js';
import { createEvents } from './events.js';
import './style.css';

// Never show an error on screen: log only.
window.addEventListener('error', (e) => console.warn('[error]', e.message));
window.addEventListener('unhandledrejection', (e) => console.warn('[rejection]', e.reason));

// ── overlay text (from config)
document.getElementById('title').textContent = TITLE;
document.getElementById('credits').textContent = CREDIT_LINE;
const clockEl = document.getElementById('clock');
const fadeEl = document.getElementById('fade');

// ── renderer / scene / camera
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SCENE.pixelRatioCap));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SCENE.cameraFov, window.innerWidth / window.innerHeight, 0.1, 200);
{
  const el = (SCENE.cameraElevationDeg * Math.PI) / 180;
  camera.position.set(0, Math.sin(el) * SCENE.cameraDistance, Math.cos(el) * SCENE.cameraDistance);
  camera.lookAt(0, 0, 0);
  // a whisper of roll for a less "textbook" framing
  camera.rotateZ(-0.06);
  if (SCENE.globeOffsetX) camera.setViewOffset(1920, 1080, -SCENE.globeOffsetX * 960, 0, 1920, 1080);
}

// ── subtle stars
{
  const n = SCENE.starCount;
  const pos = new Float32Array(n * 3);
  const bright = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const z = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    pos.set([r * Math.cos(a) * 80, z * 80, r * Math.sin(a) * 80], i * 3);
    bright[i] = Math.pow(Math.random(), 4) * 0.8 + 0.08;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('bright', new THREE.BufferAttribute(bright, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { pr: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute float bright; varying float vB; uniform float pr;
      void main(){ vB = bright; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_PointSize = (1.0 + bright * 1.6) * pr; }`,
    fragmentShader: `varying float vB; void main(){ vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c,c)*14.0) * vB * 0.55; gl_FragColor = vec4(vec3(0.8,0.86,1.0)*a, 1.0); }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const stars = new THREE.Points(g, m);
  stars.renderOrder = -1;
  scene.add(stars);
}

// ── Earth frame: everything geographic lives in this group, which spins
const earthFrame = new THREE.Group();
scene.add(earthFrame);
const spin = new THREE.Group();
earthFrame.add(spin);

const earth = createEarth(renderer);
spin.add(earth.group);
const sunDirUniform = earth.uniforms.sunDir;

const wind = createWindLayer(renderer, sunDirUniform);
spin.add(wind.mesh);

const sats = createSatellites(renderer, sunDirUniform);
spin.add(sats.group);

// ── sun
const sub = { lat: 0, lon: 0 };
function updateSun(ms) {
  subSolarPoint(ms, sub);
  latLonToVec(sub.lat, sub.lon, sunDirUniform.value);
}

// ── audio + scene events
const music = createMusic();
const events = createEvents(music);
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === AUDIO.startKey) music.start();
});
let wantsAutoStart = AUDIO.autoStart;
try {
  if (sessionStorage.getItem('twrn-audio') === '1') wantsAutoStart = true;
} catch (_) {
  /* ignore */
}
if (wantsAutoStart) music.start();

// ── clock (once per second, no per-frame DOM work)
const pad2 = (n) => (n < 10 ? '0' : '') + n;
let lastSecond = -1;
function updateClock(ms) {
  const s = Math.floor(ms / 1000);
  if (s === lastSecond) return;
  lastSecond = s;
  const d = new Date(ms);
  clockEl.textContent = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}  ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`;
  updateSun(ms);
  events.check(sunDirUniform.value, sats.issPosition(ms));
}

// ── resize
function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);

// ── safety nets: periodic reload, WebGL context loss
function reloadSoftly() {
  fadeEl.classList.add('on');
  setTimeout(() => location.reload(), 3000);
}
const reloadMs =
  (RELIABILITY.reloadEveryHours * 60 + Math.random() * RELIABILITY.reloadJitterMinutes) * 60 * 1000;
setTimeout(reloadSoftly, reloadMs);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  setTimeout(reloadSoftly, 2000);
});

// ── loop
const spinRate = (Math.PI * 2) / SCENE.rotationPeriodSeconds;
let lastFrame = performance.now();
// ?fixedStep forces 60 fps steps (for headless previews on slow software GL)
const params = new URLSearchParams(location.search);
const fixedStep = params.has('fixedStep');
const spinOffset = ((Number(params.get('spin')) || 0) * Math.PI) / 180; // preview aid
function frame() {
  const nowPerf = performance.now();
  const dt = fixedStep ? 1 / 60 : (nowPerf - lastFrame) / 1000;
  lastFrame = nowPerf;
  const ms = Date.now();
  const tSec = ms / 1000;

  // spin angle from the wall clock, so a reload continues where it left off
  spin.rotation.y = (tSec % SCENE.rotationPeriodSeconds) * spinRate + spinOffset;

  updateClock(ms);
  sats.update(ms, nowPerf / 1000);
  wind.update(dt, tSec);
  renderer.render(scene, camera);
}
updateSun(Date.now());
renderer.setAnimationLoop(frame);
requestAnimationFrame(() => fadeEl.classList.remove('on'));

// Expose a tiny handle for debugging from the console
window.__twrn = { renderer, music, sats, scene, earth, wind };
