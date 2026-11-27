import * as THREE from 'three';
import { latLonToVec, moonState, moonPhaseName } from '../astro.js';

// The Sun and the Moon, shown on the HUD ring around the globe in their true
// directions. As the globe turns, each body sits on the side of the ring its
// light comes from: the Sun on the day side, the Moon with its real phase,
// lit from the Sun's side. When a body points almost straight at the viewer
// or straight behind the globe it fades out (its on-screen direction is
// undefined there).
//
// Everything is created once; per frame only positions and uniforms change.

const RING_FRACTION = 0.47 * 0.92; // ring radius as a fraction of screen height (matches #ring)

function glowTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelSprite(width = 512, height = 64) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 11;
  const h = 0.024;
  sprite.scale.set((h * width) / height, h, 1);
  let last = '';
  return {
    sprite,
    set(text, color) {
      if (text === last) return;
      last = text;
      const g = c.getContext('2d');
      g.clearRect(0, 0, width, height);
      g.font = '600 28px "Space Grotesk", Helvetica, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.shadowColor = 'rgba(0,0,0,0.85)';
      g.shadowBlur = 8;
      // letter-spaced
      const chars = text.split('');
      const spacing = 4;
      const total = chars.reduce((w, ch) => w + g.measureText(ch).width + spacing, -spacing);
      let x = width / 2 - total / 2;
      g.textAlign = 'left';
      for (const ch of chars) {
        g.fillText(ch, x, height / 2 + 1);
        x += g.measureText(ch).width + spacing;
      }
      tex.needsUpdate = true;
    },
  };
}

const moonVert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vLocal;
  void main() {
    vLocal = normalize(position);
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const moonFrag = /* glsl */ `
  uniform vec3 lightView;   // light direction in view space, built to give the true phase
  uniform float alpha;
  varying vec3 vN;
  varying vec3 vLocal;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash(i), n100 = hash(i + vec3(1,0,0)), n010 = hash(i + vec3(0,1,0)), n110 = hash(i + vec3(1,1,0));
    float n001 = hash(i + vec3(0,0,1)), n101 = hash(i + vec3(1,0,1)), n011 = hash(i + vec3(0,1,1)), n111 = hash(i + vec3(1,1,1));
    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
  }
  void main() {
    // simple lunar albedo: dark maria + brighter highlands
    float m = noise(vLocal * 2.2) * 0.6 + noise(vLocal * 5.0) * 0.3 + noise(vLocal * 11.0) * 0.1;
    float albedo = mix(0.55, 0.95, smoothstep(0.38, 0.62, m));
    float d = dot(normalize(vN), normalize(lightView));
    float lit = smoothstep(-0.04, 0.12, d);
    vec3 col = vec3(0.93, 0.92, 0.88) * albedo * (0.2 + 0.8 * lit) * lit + vec3(0.03, 0.04, 0.06) * (1.0 - lit); // earthshine
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export function createSky(camera, spin) {
  const group = new THREE.Group();

  // Sun: layered glow sprites
  const sunCore = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([[0, 'rgba(255,255,250,1)'], [0.12, 'rgba(255,246,220,1)'], [0.22, 'rgba(255,214,140,0.55)'], [0.5, 'rgba(255,170,80,0.12)'], [1, 'rgba(255,150,60,0)']]),
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  const sunHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([[0, 'rgba(255,220,160,0.35)'], [0.35, 'rgba(255,190,110,0.10)'], [1, 'rgba(255,170,90,0)']]),
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  sunCore.renderOrder = sunHalo.renderOrder = 10;
  group.add(sunHalo, sunCore);

  // Moon: small lit sphere + faint halo
  const moonUniforms = { lightView: { value: new THREE.Vector3(1, 0, 0) }, alpha: { value: 1 } };
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.ShaderMaterial({ uniforms: moonUniforms, vertexShader: moonVert, fragmentShader: moonFrag, transparent: true, depthTest: false, depthWrite: false }),
  );
  moon.renderOrder = 10;
  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([[0, 'rgba(200,215,255,0.28)'], [0.4, 'rgba(180,200,255,0.06)'], [1, 'rgba(180,200,255,0)']]),
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  moonHalo.renderOrder = 9;
  group.add(moonHalo, moon);

  const sunLabel = labelSprite();
  const moonLabel = labelSprite();
  group.add(sunLabel.sprite, moonLabel.sprite);

  // scratch objects, reused every frame
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const d = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const moonEarth = new THREE.Vector3();
  const sunWorld = new THREE.Vector3();
  const moonWorld = new THREE.Vector3();
  const ms = { lat: 0, lon: 0, illum: 1, waxing: true, age: 180 };
  const info = { moonIllum: 1, moonPhase: '', moonLat: 0, moonLon: 0 };
  let lastMoonCalc = 0;

  /** world-space radius at the globe's depth that matches the ring on screen */
  function ringRadius() {
    const dist = camera.position.length();
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * dist;
    return RING_FRACTION * 2 * halfH;
  }

  /** Put `out` on the ring in the on-screen direction of `dir` (world). Returns its opacity 0..1. */
  function placeOnRing(dir, R, out) {
    const x = dir.dot(right);
    const y = dir.dot(up);
    const inPlane = Math.hypot(x, y);
    // fade out when the body is behind the viewer (we face its lit side)
    const toward = dir.dot(toCam);
    const behindViewer = 1 - Math.min(1, Math.max(0, (toward - 0.35) / 0.3));
    const a = Math.min(1, Math.max(0, (inPlane - 0.12) / 0.25)) * behindViewer;
    const nx = inPlane > 1e-6 ? x / inPlane : 1;
    const ny = inPlane > 1e-6 ? y / inPlane : 0;
    out.copy(right).multiplyScalar(nx * R).addScaledVector(up, ny * R);
    tmp.set(nx, ny, 0);
    return a;
  }

  let fade = 1;
  return {
    group,
    info,
    setFade(f) {
      fade = f;
      group.visible = f > 0.01;
    },
    /** sunEarth: sun direction in the Earth frame (same vector the shaders use) */
    update(nowMs, sunEarth) {
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      right.set(e[0], e[1], e[2]).normalize();
      up.set(e[4], e[5], e[6]).normalize();
      toCam.copy(camera.position).normalize();
      const R = ringRadius();
      const pxPerUnit = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.length()); // fraction of screen height per world unit

      // Earth frame -> world: rotate by the display spin
      sunWorld.copy(sunEarth).applyAxisAngle(Y, spin.rotation.y);

      // Sun
      const sa = placeOnRing(sunWorld, R, pos);
      sunCore.position.copy(pos);
      sunHalo.position.copy(pos);
      const sunSize = 0.085 / pxPerUnit;
      sunCore.scale.setScalar(sunSize);
      sunHalo.scale.setScalar(sunSize * 3.2);
      sunCore.material.opacity = sa * fade;
      sunHalo.material.opacity = sa * 0.9 * fade;
      sunLabel.set('SUN', 'rgba(255,226,170,0.95)');
      sunLabel.sprite.position.copy(pos).addScaledVector(up, -0.05 / pxPerUnit);
      sunLabel.sprite.material.opacity = sa * fade;

      // Moon (recomputed every 10 s: it moves ~0.005° per second)
      if (nowMs - lastMoonCalc > 10000) {
        lastMoonCalc = nowMs;
        moonState(nowMs, ms);
        latLonToVec(ms.lat, ms.lon, moonEarth);
        info.moonIllum = ms.illum;
        info.moonPhase = moonPhaseName(ms.age);
        info.moonLat = ms.lat;
        info.moonLon = ms.lon;
        moonLabel.set(`MOON · ${Math.round(ms.illum * 100)}% LIT`, 'rgba(214,226,255,0.95)');
      }
      moonWorld.copy(moonEarth).applyAxisAngle(Y, spin.rotation.y);
      const ma = placeOnRing(moonWorld, R, pos);
      moon.position.copy(pos);
      moon.scale.setScalar(0.016 / pxPerUnit);
      moonHalo.position.copy(pos);
      moonHalo.scale.setScalar(0.09 / pxPerUnit);
      moonUniforms.alpha.value = ma * fade;
      moonHalo.material.opacity = ma * fade;
      moonLabel.sprite.position.copy(pos).addScaledVector(up, -0.04 / pxPerUnit);
      moonLabel.sprite.material.opacity = ma * fade;

      // Phase lighting in view space: angle between "towards viewer" and the
      // light equals the true phase angle; the lit limb faces the Sun's
      // on-screen direction from the Moon.
      const phaseAngle = Math.acos(Math.min(1, Math.max(-1, 1 - 2 * (1 - ms.illum)))); // illum = (1+cos i)/2
      // on-screen direction from the moon towards the sun marker
      placeOnRing(sunWorld, R, d);
      let tx = d.dot(right) - pos.dot(right);
      let ty = d.dot(up) - pos.dot(up);
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      // view space: x right, y up, z towards the viewer
      moonUniforms.lightView.value.set(Math.sin(phaseAngle) * tx, Math.sin(phaseAngle) * ty, Math.cos(phaseAngle));
    },
  };
}
