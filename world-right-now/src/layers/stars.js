import * as THREE from 'three';
import { latLonToVec } from '../astro.js';

// The real night sky: ~5,000 naked-eye stars (Hipparcos) and the IAU
// constellation lines, placed by right ascension / declination and turned by
// Greenwich sidereal time so they sit where they really are relative to the
// Earth below (the group lives in the spinning Earth frame).

const R = 90;
const DEG = Math.PI / 180;

// B-V colour index -> approximate star colour
function bvToRgb(bv) {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  if (t < 0) return [0.66, 0.78, 1.0];
  if (t < 0.4) return [0.8 + t * 0.4, 0.86 + t * 0.2, 1.0];
  if (t < 0.8) return [1.0, 0.95, 0.88 - (t - 0.4) * 0.3];
  if (t < 1.4) return [1.0, 0.86 - (t - 0.8) * 0.25, 0.72 - (t - 0.8) * 0.4];
  return [1.0, 0.7, 0.45];
}

export function createStars(renderer) {
  const group = new THREE.Group();
  const v = new THREE.Vector3();
  const pr = renderer.getPixelRatio();

  fetch(import.meta.env.BASE_URL + 'static/sky.json')
    .then((r) => r.json())
    .then((sky) => {
      const n = sky.stars.length;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const size = new Float32Array(n);
      sky.stars.forEach(([ra, dec, mag, bv], i) => {
        latLonToVec(dec, ra, v).multiplyScalar(R);
        pos.set([v.x, v.y, v.z], i * 3);
        const b = Math.pow(10, -0.4 * (mag - 1.0)); // relative brightness
        const c = bvToRgb(bv);
        const k = Math.min(1, 0.25 + b * 0.75);
        col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
        size[i] = Math.max(1.2, Math.min(5.5, 1.6 + Math.sqrt(b) * 2.4));
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('size', new THREE.BufferAttribute(size, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { pr: { value: pr }, time: { value: 0 } },
        vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float pr; uniform float time;
          void main(){ vC = color * (0.85 + 0.15 * sin(time * 1.7 + position.x * 0.37 + position.y * 0.11));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * pr; }`,
        fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard;
          float a = exp(-d * 5.0) + exp(-d * 1.5) * 0.15; gl_FragColor = vec4(vC * a * 0.9, 1.0); }`,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      });
      const pts = new THREE.Points(g, m);
      pts.renderOrder = -2;
      pts.frustumCulled = false;
      group.add(pts);
      api.starMat = m;

      const segs = new Float32Array(sky.lines.length * 6);
      sky.lines.forEach(([ra1, d1, ra2, d2], i) => {
        latLonToVec(d1, ra1, v).multiplyScalar(R * 0.999);
        segs.set([v.x, v.y, v.z], i * 6);
        latLonToVec(d2, ra2, v).multiplyScalar(R * 0.999);
        segs.set([v.x, v.y, v.z], i * 6 + 3);
      });
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(segs, 3));
      const lines = new THREE.LineSegments(
        lg,
        new THREE.LineBasicMaterial({ color: 0x74dcff, transparent: true, opacity: 0.11, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      lines.renderOrder = -2;
      lines.frustumCulled = false;
      group.add(lines);
    })
    .catch((err) => console.warn('[stars]', err.message));

  const api = {
    group,
    starMat: null,
    /** turn the sky by Greenwich mean sidereal time (stars fixed in RA/Dec) */
    update(ms, tSec) {
      const d = ms / 86400000 + 2440587.5 - 2451545.0;
      const gmst = ((280.46061837 + 360.98564736629 * d) % 360) * DEG;
      group.rotation.y = -gmst;
      if (api.starMat) api.starMat.uniforms.time.value = tSec;
    },
  };
  return api;
}
