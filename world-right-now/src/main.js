import * as THREE from 'three';
import { SCENE, AUDIO, RELIABILITY, CREDIT_LINE, TITLE, SOURCES, PAGE_POLL_SECONDS } from './config.js';
import { subSolarPoint, latLonToVec } from './astro.js';
import { createEarth } from './earth.js';
import { createSatellites } from './satellites/satellites.js';
import { createIssLabel } from './satellites/issLabel.js';
import { createSky } from './layers/sky.js';
import { createStars } from './layers/stars.js';
import { createAurora } from './layers/aurora.js';
import { createMusic } from './audio/music.js';
import { createEvents } from './events.js';
import { createMarkers } from './layers/markers.js';
import { createRings } from './layers/rings.js';
import { createPrecipitation } from './layers/precip.js';
import { createHud } from './hud.js';
import { pollJson } from './data/poll.js';
import { createFocus } from './layers/focus.js';
import { createCameraDirector } from './cameraDirector.js';
import { createDirector } from './director.js';
import { loadPlaces, stationPlace } from './places.js';
import { createTag } from './layers/tags.js';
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
// shift the view window down so the globe sits a little above centre (matches #ring in CSS)
// (setViewOffset also sets the aspect ratio, so always pass the real size)
function applyViewOffset() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  if (SCENE.globeOffsetY) camera.setViewOffset(w, h, 0, (SCENE.globeOffsetY * h) / 1080, w, h);
  camera.updateProjectionMatrix();
}
applyViewOffset();
// (camera position/tilt is owned by the camera director, created below)

// ── Earth frame: everything geographic lives in this group, which spins
const earthFrame = new THREE.Group();
scene.add(earthFrame);
const spin = new THREE.Group();
earthFrame.add(spin);

const cam = createCameraDirector(camera, spin);
const focus = createFocus();
spin.add(focus.mesh);
const hotTag = createTag();
const coldTag = createTag();
spin.add(hotTag.sprite, coldTag.sprite);

const earth = createEarth(renderer);
spin.add(earth.group);
const sunDirUniform = earth.uniforms.sunDir;

const aurora = createAurora(sunDirUniform);
spin.add(aurora.mesh);

// real stars, turned by sidereal time, in the Earth frame
const stars = createStars(renderer);
spin.add(stars.group);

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
// Keys (for setting up OBS / testing in a browser):
//   S  start the sound        ↑ / ↓  sound volume ±2 dB        M  mute / unmute
const hintEl = document.getElementById('audio-hint');
let hintTimer = null;
function hint(html, seconds = 3) {
  hintEl.innerHTML = html;
  hintEl.classList.add('on');
  clearTimeout(hintTimer);
  if (seconds) hintTimer = setTimeout(() => hintEl.classList.remove('on'), seconds * 1000);
}
window.addEventListener('keydown', async (e) => {
  const k = e.key.toLowerCase();
  if (k === AUDIO.startKey) {
    if (await music.start()) hint(`Sound on · <b>↑ ↓</b> volume · <b>M</b> mute`);
  } else if (k === 'arrowup' || k === 'arrowdown') {
    if (!music.started) return;
    const v = music.nudge(k === 'arrowup' ? 2 : -2);
    hint(`Sound volume <b>${v > 0 ? '+' : ''}${v} dB</b>`, 2);
  } else if (k === 'm') {
    if (!music.started) return;
    hint(music.toggleMute() ? 'Sound <b>muted</b>' : 'Sound <b>on</b>', 2);
  }
});
let wantsAutoStart = AUDIO.autoStart;
try {
  if (sessionStorage.getItem('twrn-audio') === '1') wantsAutoStart = true;
} catch (_) {
  /* ignore */
}
const inObs = typeof window.obsstudio !== 'undefined';
(async () => {
  const ok = wantsAutoStart ? await music.start() : false;
  // In a normal browser the sound is blocked until you interact: say so (never shown inside OBS)
  if (!ok && !inObs && AUDIO.enabled) hint('Click the page, then press <b>S</b> to start the sound', 0);
})();

// ── live feeds (local files kept fresh by the Node refresher)
loadPlaces();
const hud = createHud();
const issSub = { lat: 0, lon: 0 };
function issSubpoint() {
  const p = sats.issPosition(Date.now());
  if (!p) return null;
  const r = p.length();
  issSub.lat = (Math.asin(p.y / r) * 180) / Math.PI;
  issSub.lon = (Math.atan2(-p.z, p.x) * 180) / Math.PI;
  return issSub;
}
const director = createDirector({ hud, music, focus, cam, issSubpoint });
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
  director.setQuakes(list, fresh);
});
pollJson(SOURCES.naturalEvents.publicPath, PAGE_POLL_SECONDS.naturalEvents, (d) => {
  const list = Array.isArray(d.events) ? d.events : [];
  markers.setEvents(list);
  director.setEvents(list);
  hud.setEvents(list);
});
pollJson(SOURCES.precipitation.metaPath, PAGE_POLL_SECONDS.precipitation, (d) => hud.setPrecipTime(d.time));
pollJson(SOURCES.satelliteStats.publicPath, PAGE_POLL_SECONDS.satelliteStats, (d) => hud.setSatStats(d));
pollJson(SOURCES.spaceflight.publicPath, PAGE_POLL_SECONDS.spaceflight, (d) => {
  hud.setSpaceflight(d);
  director.setSpaceflight(d);
});
pollJson(SOURCES.co2.publicPath, PAGE_POLL_SECONDS.co2, (d) => hud.setCo2(d));
pollJson(SOURCES.climate.publicPath, PAGE_POLL_SECONDS.climate, (d) => hud.setClimate(d));
pollJson(SOURCES.extremes.publicPath, PAGE_POLL_SECONDS.extremes, (d) => {
  hud.setExtremes(d);
  const label = (x) => `${x.temp > 0 ? '+' : x.temp < 0 ? '−' : ''}${Math.abs(Math.round(x.temp))} °C · ${stationPlace(x.name, '')}`;
  if (d.hottest) hotTag.set(d.hottest.lat, d.hottest.lon, `${label(d.hottest)} · hottest now`, '#ff9a6e');
  if (d.coldest) coldTag.set(d.coldest.lat, d.coldest.lon, `${label(d.coldest)} · coldest now`, '#8fd0ff');
});
fetch(import.meta.env.BASE_URL + 'static/popgrid.json')
  .then((r) => r.json())
  .then((d) => hud.setPopCells(d.cells))
  .catch(() => {});
pollJson(SOURCES.alerts.publicPath, PAGE_POLL_SECONDS.alerts, (d) => {
  hud.setAlerts(d);
  director.setAlerts(d);
});
pollJson(SOURCES.viewers.publicPath, PAGE_POLL_SECONDS.viewers, (d) => {
  const list = Array.isArray(d.viewers) ? d.viewers : [];
  markers.setViewers(list);
  hud.setViewers(list);
  director.setViewers(list);
});

// ── clock (once per second, no per-frame DOM work)
const pad2 = (n) => (n < 10 ? '0' : '') + n;
let lastSecond = -1;
function updateClock(ms) {
  const s = Math.floor(ms / 1000);
  if (s === lastSecond) return;
  lastSecond = s;
  updateSun(ms);
  hud.tick(ms, sunDirUniform.value);
  hud.setIss(sats.issPosition(ms), sunDirUniform.value);
  hud.setAurora(aurora.info);
  director.setAurora(aurora.info);
  director.tick(ms, sunDirUniform.value);
  hud.setSky(sub, sky.info);
  events.check(sunDirUniform.value, sats.issPosition(ms));
}

// ── resize
function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  applyViewOffset();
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
const ringEl = document.getElementById('ring');
let lastRingFade = 1;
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
  const clockAngle = (tSec % SCENE.rotationPeriodSeconds) * spinRate + spinOffset + debug.spinOffsetRad;
  cam.update(clockAngle, Math.min(dt, 0.1));
  // the HUD ring, Sun and Moon step aside during a closer look
  const ringFade = 1 - cam.amount;
  if (Math.abs(ringFade - lastRingFade) > 0.01) {
    lastRingFade = ringFade;
    ringEl.style.opacity = (0.9 * ringFade).toFixed(2);
  }
  sky.setFade(ringFade);
  focus.update(nowPerf / 1000, Math.min(dt, 0.1));

  updateClock(ms);
  sats.update(ms, nowPerf / 1000);
  issLabel.update(sats.issPosition(ms));
  sky.update(ms, sunDirUniform.value);
  stars.update(ms, nowPerf / 1000);
  aurora.update(pageSec());
  markers.update(nowPerf / 1000);
  precip.update(pageSec());
  rings.update(pageSec());
  renderer.render(scene, camera);
}
updateSun(Date.now());
renderer.setAnimationLoop(frame);
requestAnimationFrame(() => fadeEl.classList.remove('on'));

// Expose a tiny handle for debugging from the console
window.__twrn = { renderer, music, sats, scene, earth, sky, stars, aurora, cam, focus, director, markers, rings, hud, debug, spin };
