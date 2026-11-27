import * as THREE from 'three';
import { latLonToVec } from '../astro.js';

// Small text tags pinned to places on the globe (hottest / coldest station).
// One canvas per tag, redrawn only when its text changes; hidden behind the
// globe by the depth test.
export function createTag() {
  const W = 512;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false }));
  sprite.center.set(-0.02, 0.5);
  const h = 0.026;
  sprite.scale.set((h * W) / H, h, 1);
  sprite.renderOrder = 7;
  sprite.visible = false;
  const v = new THREE.Vector3();
  let last = '';
  return {
    sprite,
    set(lat, lon, text, color) {
      latLonToVec(lat, lon, v).multiplyScalar(1.012);
      sprite.position.copy(v);
      sprite.visible = true;
      const key = text + color;
      if (key === last) return;
      last = key;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.font = '600 26px "Space Grotesk", Helvetica, Arial, sans-serif';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.9)';
      g.shadowBlur = 8;
      g.fillStyle = color;
      g.beginPath();
      g.arc(12, H / 2, 7, 0, Math.PI * 2);
      g.fill();
      g.fillRect(19, H / 2 - 1, 14, 2);
      g.fillText(text, 40, H / 2 + 1);
      tex.needsUpdate = true;
    },
    hide() {
      sprite.visible = false;
    },
  };
}
