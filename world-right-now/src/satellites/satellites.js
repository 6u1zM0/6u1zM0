import * as THREE from 'three';
import { SATELLITES, SOURCES } from '../config.js';

// Thousands of satellites as additive points (+ optional short trails).
// The worker propagates positions at two instants A and B every few seconds;
// the GPU linearly extrapolates between/after them each frame, so the CPU does
// almost nothing per frame and nothing is allocated per frame.

const pointVertex = /* glsl */ `
  attribute vec3 posA;
  attribute vec3 posB;
  attribute float kind;
  uniform float f;
  uniform float size;
  uniform float stationSize;
  uniform float issSize;
  uniform float pixelRatio;
  uniform vec3 sunDir;
  uniform float time;
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec3 p = mix(posA, posB, f);
    vKind = kind;
    // Dim satellites inside Earth's shadow cylinder
    float s = dot(p, sunDir);
    float r = length(p - s * sunDir);
    float shadow = (s < 0.0 && r < 1.0) ? 0.35 : 1.0;
    if (kind > 1.5) shadow = max(shadow, 0.75); // keep the ISS readable in Earth's shadow
    vAlpha = shadow * (kind > 0.5 ? 0.85 + 0.15 * sin(time * 2.0) : 1.0);
    if (dot(p, p) < 0.25) vAlpha = 0.0; // parked (failed propagation)
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (kind > 1.5 ? issSize : (kind > 0.5 ? stationSize : size)) * pixelRatio;
  }
`;

const pointFragment = /* glsl */ `
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c) * 4.0;
    if (d2 > 1.0) discard;
    if (vKind > 1.5) {
      // ISS: bright core, soft halo and a thin ring
      float d = sqrt(d2);
      float core = exp(-d2 * 30.0) * 2.0;
      float halo = exp(-d2 * 5.0) * 0.6;
      float ring = exp(-pow((d - 0.74) / 0.045, 2.0)) * 0.55;
      gl_FragColor = vec4(vec3(1.0, 0.9, 0.68) * (core + halo + ring) * vAlpha, 1.0);
      return;
    }
    float a = exp(-d2 * 3.0) * vAlpha;
    vec3 col = vKind > 0.5 ? vec3(1.0, 0.92, 0.75) : vec3(0.70, 0.85, 1.0);
    gl_FragColor = vec4(col * a * (vKind > 0.5 ? 1.4 : 0.7), 1.0);
  }
`;

const trailVertex = /* glsl */ `
  attribute vec3 posA;
  attribute vec3 posB;
  attribute float tail;   // 0 = head, 1 = tail
  uniform float f;
  uniform float trailF;   // trail length as a fraction of (tB - tA)
  uniform vec3 sunDir;
  varying float vAlpha;
  void main() {
    vec3 p = mix(posA, posB, f - tail * trailF);
    float s = dot(p, sunDir);
    float r = length(p - s * sunDir);
    float shadow = (s < 0.0 && r < 1.0) ? 0.35 : 1.0;
    vAlpha = (1.0 - tail) * shadow;
    if (dot(posA, posA) < 0.25) vAlpha = 0.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const trailFragment = /* glsl */ `
  uniform float opacity;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vec3(0.55, 0.72, 1.0) * vAlpha * opacity, 1.0);
  }
`;

export function createSatellites(renderer, sunDirUniform) {
  const cap = SATELLITES.maxCount;
  const group = new THREE.Group();

  // ── points
  const posA = new Float32Array(cap * 3);
  const posB = new Float32Array(cap * 3);
  const kind = new Float32Array(cap);
  const pGeo = new THREE.BufferGeometry();
  const attrA = new THREE.BufferAttribute(posA, 3).setUsage(THREE.DynamicDrawUsage);
  const attrB = new THREE.BufferAttribute(posB, 3).setUsage(THREE.DynamicDrawUsage);
  const attrK = new THREE.BufferAttribute(kind, 1);
  pGeo.setAttribute('position', attrA); // needed by three for draw count
  pGeo.setAttribute('posA', attrA);
  pGeo.setAttribute('posB', attrB);
  pGeo.setAttribute('kind', attrK);
  pGeo.setDrawRange(0, 0);
  pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);

  const uniforms = {
    f: { value: 0 },
    trailF: { value: 0 },
    size: { value: SATELLITES.pointSize },
    stationSize: { value: SATELLITES.stationPointSize },
    issSize: { value: SATELLITES.issPointSize },
    pixelRatio: { value: renderer.getPixelRatio() },
    sunDir: sunDirUniform,
    time: { value: 0 },
    opacity: { value: 0.08 },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  group.add(points);

  // ── trails (2 vertices per satellite)
  let trails = null;
  let tA2, tB2, tAttrA, tAttrB;
  if (SATELLITES.trailSeconds > 0) {
    tA2 = new Float32Array(cap * 6);
    tB2 = new Float32Array(cap * 6);
    const tail = new Float32Array(cap * 2);
    for (let i = 0; i < cap; i++) tail[i * 2 + 1] = 1;
    const tGeo = new THREE.BufferGeometry();
    tAttrA = new THREE.BufferAttribute(tA2, 3).setUsage(THREE.DynamicDrawUsage);
    tAttrB = new THREE.BufferAttribute(tB2, 3).setUsage(THREE.DynamicDrawUsage);
    tGeo.setAttribute('position', tAttrA);
    tGeo.setAttribute('posA', tAttrA);
    tGeo.setAttribute('posB', tAttrB);
    tGeo.setAttribute('tail', new THREE.BufferAttribute(tail, 1));
    tGeo.setDrawRange(0, 0);
    tGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
    const tMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: trailVertex,
      fragmentShader: trailFragment,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    trails = new THREE.LineSegments(tGeo, tMat);
    trails.frustumCulled = false;
    trails.renderOrder = 1;
    group.add(trails);
  }

  // ── worker plumbing
  const worker = new Worker(new URL('./satWorker.js', import.meta.url), { type: 'module' });
  let bufA = new Float32Array(cap * 3); // shuttled to/from the worker
  let bufB = new Float32Array(cap * 3);
  let busy = false;
  let loaded = false;
  let count = 0;
  let tA = 0;
  let tB = 1;
  let issIndex = -1;
  const stationSet = new Set(SATELLITES.stationIds);

  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'loaded') {
      count = m.ids.length;
      issIndex = -1;
      kind.fill(0);
      for (let i = 0; i < count; i++) {
        const id = m.ids[i];
        if (stationSet.has(id)) kind[i] = 1;
        if (id === SATELLITES.issId) {
          issIndex = i;
          kind[i] = 2;
        }
      }
      attrK.needsUpdate = true;
      loaded = true;
      requestTick();
      setTimeout(() => requestTrack(), 500);
    } else if (m.type === 'tick') {
      bufA = m.a;
      bufB = m.b;
      const n = m.count * 3;
      posA.set(n === bufA.length ? bufA : bufA.subarray(0, n));
      posB.set(n === bufB.length ? bufB : bufB.subarray(0, n));
      attrA.clearUpdateRanges();
      attrA.addUpdateRange(0, n);
      attrA.needsUpdate = true;
      attrB.clearUpdateRanges();
      attrB.addUpdateRange(0, n);
      attrB.needsUpdate = true;
      if (trails) {
        for (let i = 0; i < m.count; i++) {
          const s = i * 3;
          const d = i * 6;
          tA2[d] = tA2[d + 3] = bufA[s];
          tA2[d + 1] = tA2[d + 4] = bufA[s + 1];
          tA2[d + 2] = tA2[d + 5] = bufA[s + 2];
          tB2[d] = tB2[d + 3] = bufB[s];
          tB2[d + 1] = tB2[d + 4] = bufB[s + 1];
          tB2[d + 2] = tB2[d + 5] = bufB[s + 2];
        }
        tAttrA.clearUpdateRanges();
        tAttrA.addUpdateRange(0, m.count * 6);
        tAttrA.needsUpdate = true;
        tAttrB.clearUpdateRanges();
        tAttrB.addUpdateRange(0, m.count * 6);
        tAttrB.needsUpdate = true;
        trails.geometry.setDrawRange(0, m.count * 2);
      }
      tA = m.t0;
      tB = m.t1;
      pGeo.setDrawRange(0, m.count);
      busy = false;
    }
  };
  worker.onerror = () => {
    busy = false;
  };

  function requestTick() {
    if (!loaded || busy || count === 0) return;
    busy = true;
    const now = Date.now();
    const span = SATELLITES.updateIntervalSeconds * 2000;
    worker.postMessage({ type: 'tick', t0: now, t1: now + span, a: bufA, b: bufB }, [bufA.buffer, bufB.buffer]);
  }
  setInterval(requestTick, SATELLITES.updateIntervalSeconds * 1000);

  // ── data: read the locally cached CelesTrak file; keep last good on failure
  async function loadData() {
    try {
      const res = await fetch(import.meta.env.BASE_URL + SOURCES.satellites.publicPath, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const omms = await res.json();
      if (!Array.isArray(omms) || omms.length < 10) throw new Error('bad data');
      // Put stations first so they are never cut by the cap.
      omms.sort((a, b) => (stationSet.has(Number(b.NORAD_CAT_ID)) ? 1 : 0) - (stationSet.has(Number(a.NORAD_CAT_ID)) ? 1 : 0));
      worker.postMessage({ type: 'load', omms, maxCount: cap });
      return true;
    } catch (err) {
      console.warn('[satellites] load failed, keeping last good data', err);
      return false;
    }
  }
  async function loadLoop() {
    const ok = await loadData();
    const hours = ok ? SOURCES.satellites.pageReloadHours : 0.25;
    setTimeout(loadLoop, hours * 3600 * 1000);
  }
  loadLoop();

  // ── ISS orbit path: next ~95 minutes, fading out ahead
  const TRACK_N = 191;
  let trackBuf = new Float32Array(TRACK_N * 3);
  const trackPos = new Float32Array(TRACK_N * 3);
  const trackFade = new Float32Array(TRACK_N);
  for (let k = 0; k < TRACK_N; k++) trackFade[k] = Math.pow(1 - k / (TRACK_N - 1), 1.6);
  const trackGeo = new THREE.BufferGeometry();
  const trackAttr = new THREE.BufferAttribute(trackPos, 3).setUsage(THREE.DynamicDrawUsage);
  trackGeo.setAttribute('position', trackAttr);
  trackGeo.setAttribute('fade', new THREE.BufferAttribute(trackFade, 1));
  trackGeo.setDrawRange(0, 0);
  trackGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  const track = new THREE.Line(
    trackGeo,
    new THREE.ShaderMaterial({
      uniforms: { sunDir: sunDirUniform },
      vertexShader: `attribute float fade; uniform vec3 sunDir; varying float vA;
        void main(){ float lit = dot(normalize(position), sunDir) > 0.0 ? 1.0 : 0.6;
          vA = fade * lit * step(0.25, dot(position, position));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * vA * 0.55, 1.0); }`,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  track.frustumCulled = false;
  track.renderOrder = 2;
  if (SATELLITES.issTrackMinutes > 0) group.add(track);
  let trackBusy = false;
  function requestTrack() {
    if (!loaded || trackBusy || issIndex < 0 || SATELLITES.issTrackMinutes <= 0) return;
    trackBusy = true;
    worker.postMessage(
      { type: 'track', index: issIndex, t0: Date.now(), stepMs: (SATELLITES.issTrackMinutes * 60000) / (TRACK_N - 1), buf: trackBuf },
      [trackBuf.buffer],
    );
  }
  setInterval(requestTrack, 10000);
  worker.addEventListener('message', (e) => {
    if (e.data.type !== 'track') return;
    trackBuf = e.data.buf;
    trackPos.set(trackBuf);
    trackAttr.needsUpdate = true;
    trackGeo.setDrawRange(0, TRACK_N);
    trackBusy = false;
  });

  const issOut = new THREE.Vector3();
  return {
    group,
    uniforms,
    update(nowMs, timeSec) {
      const span = tB - tA;
      const f = (nowMs - tA) / span;
      uniforms.f.value = f;
      uniforms.trailF.value = (SATELLITES.trailSeconds * 1000) / span;
      uniforms.time.value = timeSec;
    },
    /** Current ISS position in the Earth frame, or null. */
    issPosition(nowMs) {
      if (issIndex < 0 || count === 0) return null;
      const f = (nowMs - tA) / (tB - tA);
      const o = issIndex * 3;
      issOut.set(
        posA[o] + (posB[o] - posA[o]) * f,
        posA[o + 1] + (posB[o + 1] - posA[o + 1]) * f,
        posA[o + 2] + (posB[o + 2] - posA[o + 2]) * f,
      );
      return issOut.lengthSq() > 0.25 ? issOut : null;
    },
    get count() {
      return count;
    },
  };
}
