import * as THREE from 'three';
import { latLonToVec } from '../astro.js';

// One soft, pulsing ring that marks the place an on-screen event is about.
// A single flat quad on the globe; only its matrix and uniforms change.

const vert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const frag = /* glsl */ `
  uniform float time;
  uniform float alpha;
  uniform vec3 color;
  varying vec2 vUv;
  void main() {
    float r = length(vUv) * 2.0;
    float a = 0.0;
    for (int k = 0; k < 3; k++) {
      float ph = fract(time * 0.33 + float(k) / 3.0);
      a += exp(-pow((r - ph) / 0.04, 2.0)) * (1.0 - ph);
    }
    a += exp(-pow((r - 0.16) / 0.025, 2.0)) * 0.9;     // steady inner ring
    a += exp(-r * r / 0.002) * 0.8;                    // centre dot
    a *= smoothstep(1.0, 0.92, r) * alpha;
    gl_FragColor = vec4(color * a, 1.0);
  }
`;

export function createFocus() {
  const uniforms = { time: { value: 0 }, alpha: { value: 0 }, color: { value: new THREE.Color(1, 0.85, 0.55) } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  mesh.renderOrder = 6;
  mesh.visible = false;
  const n = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  let target = 0;

  return {
    mesh,
    /** show at lat/lon; color as [r,g,b] 0..1; sizeDeg = outer radius in degrees */
    show(lat, lon, color = [1, 0.85, 0.55], sizeDeg = 6) {
      latLonToVec(lat, lon, n);
      mesh.position.copy(n).multiplyScalar(1.008);
      mesh.quaternion.setFromUnitVectors(Z, n);
      const s = ((sizeDeg * Math.PI) / 180) * 2;
      mesh.scale.set(s, s, s);
      uniforms.color.value.setRGB(color[0], color[1], color[2]);
      mesh.visible = true;
      target = 1;
    },
    hide() {
      target = 0;
    },
    update(tSec, dt) {
      uniforms.time.value = tSec;
      const a = uniforms.alpha.value;
      uniforms.alpha.value = a + (target - a) * Math.min(1, dt * 1.5);
      if (target === 0 && uniforms.alpha.value < 0.01) mesh.visible = false;
    },
  };
}
