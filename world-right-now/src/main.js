import * as THREE from 'three';
import { SCENE, AUDIO, RELIABILITY, CREDIT_LINE, TITLE, SOURCES, PAGE_POLL_SECONDS } from './config.js';
import { subSolarPoint, latLonToVec } from './astro.js';
import { createEarth } from './earth.js';
import { createSatellites } from './satellites/satellites.js';
import { createIssLabel } from './satellites/issLabel.js';
import { createClouds } from './layers/clouds.js';
import { createSky } from './layers/sky.js';
import { createMusic } from './audio/music.js';
import { createEvents } from './events.js';
import { createMarkers } from './layers/markers.js';
import { createRings } from './layers/rings.js';
import { createPrecipitation } from './layers/precip.js';
import { createHud } from './hud.js';
import { pollJson } from './data/poll.js';
import './style.css';

// Never show an error on screen: log only.
window.addEventListener('error', (e) => console.warn('[error]', e.message));
window.addEventListener('unhandledrejection', (e) => console.warn('[rejection]', e.reason));

// ── overlay text (from config)
document.getElementById('title').textContent = TITLE;
document.getElementById('credits').textContent = CREDIT_LINE;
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
  // shift the view window down so the globe sits a little above centre (matches #ring in CSS)
  if (SCENE.globeOffsetY) camera.setViewOffset(1920, 1080, 0, SCENE.globeOffsetY, 1920, 1080);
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

const clouds = createClouds(sunDirUniform);
spin.add(clouds.mesh);

const precip = createPrecipitation(sunDirUniform);
spin.add(precip.mesh);

const sats = createSatellites(renderer, sunDirUniform);
spin.add(sats.group);
const issLabel = createIssLabel();
spin.add(issLabel.sprite);

// Sun & Moon on the ring (scene root: they don't spin with the globe)
const sky = createSky(camera, spin);
scene.add(sky.group);

const markers = createMarkers(renderer, sunDirUniform);
spin.add(markers.points);
const rings = createRings();
spin.add(rings.mesh);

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

// ── live feeds (local files kept fresh by the Node refresher)
const hud = createHud();
const pageStart = performance.now();
const pageSec = () => (performance.now() - pageStart) / 1000;
const seenQuakes = new Set();
let quakesLoaded = false;
pollJson(SOURCES.quakes.publicPath, PAGE_POLL_SECONDS.quakes, (d) => {
  const list = Array.isArray(d.quakes) ? d.quakes : [];
  const fresh = [];
  for (const q of list) {
    if (seenQuakes.has(q.id)) continue;
    seenQuakes.add(q.id);
    // only quakes that show up while we are live (and are recent) get a burst + sound
    if (quakesLoaded && Date.now() - q.time < 3 * 3600000) fresh.push(q);
  }
  // bound the memory of seen ids to what the feed still contains
  if (seenQuakes.size > 4 * list.length + 100) {
    seenQuakes.clear();
    for (const q of list) seenQuakes.add(q.id);
  }
  quakesLoaded = true;
  markers.setQuakes(list);
  rings.setQuakes(list, fresh.map((q) => q.id), pageSec());
  hud.setQuakes(list);
  if (fresh.length) music.quake(Math.max(...fresh.map((q) => q.mag)));
});
pollJson(SOURCES.naturalEvents.publicPath, PAGE_POLL_SECONDS.naturalEvents, (d) => {
  const list = Array.isArray(d.events) ? d.events : [];
  markers.setEvents(list);
  hud.setEvents(list);
});
pollJson(SOURCES.precipitation.metaPath, PAGE_POLL_SECONDS.precipitation, (d) => hud.setPrecipTime(d.time));
pollJson(SOURCES.alerts.publicPath, PAGE_POLL_SECONDS.alerts, (d) => hud.setAlerts(d));
pollJson(SOURCES.viewers.publicPath, PAGE_POLL_SECONDS.viewers, (d) => {
  const list = Array.isArray(d.viewers) ? d.viewers : [];
  markers.setViewers(list);
  hud.setViewers(list);
});

// ── clock (once per second, no per-frame DOM work)
const pad2 = (n) => (n < 10 ? '0' : '') + n;
let lastSecond = -1;
let shownClouds = null;
function updateClock(ms) {
  const s = Math.floor(ms / 1000);
  if (s === lastSecond) return;
  lastSecond = s;
  updateSun(ms);
  hud.tick(ms, sunDirUniform.value);
  hud.setIss(sats.issPosition(ms), sunDirUniform.value);
  hud.setSky(sub, sky.info);
  if (clouds.info !== shownClouds) {
    shownClouds = clouds.info;
    hud.setCloudInfo(shownClouds);
  }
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
const debug = { spinOffsetRad: 0 }; // adjustable from the console for previews
function frame() {
  const nowPerf = performance.now();
  const dt = fixedStep ? 1 / 60 : (nowPerf - lastFrame) / 1000;
  lastFrame = nowPerf;
  const ms = Date.now();
  const tSec = ms / 1000;

  // spin angle from the wall clock, so a reload continues where it left off
  spin.rotation.y = (tSec % SCENE.rotationPeriodSeconds) * spinRate + spinOffset + debug.spinOffsetRad;

  updateClock(ms);
  sats.update(ms, nowPerf / 1000);
  issLabel.update(sats.issPosition(ms));
  sky.update(ms, sunDirUniform.value);
  markers.update(nowPerf / 1000);
  precip.update(pageSec());
  rings.update(pageSec());
  renderer.render(scene, camera);
}
updateSun(Date.now());
renderer.setAnimationLoop(frame);
requestAnimationFrame(() => fadeEl.classList.remove('on'));

// Expose a tiny handle for debugging from the console
window.__twrn = { renderer, music, sats, scene, earth, clouds, sky, markers, rings, hud, debug, spin };
