import * as THREE from 'three';
import { SATELLITES } from '../config.js';

// A small "ISS" tag that rides next to the station. Drawn once into a canvas
// texture; each frame only its position is copied (no allocation). It is
// depth-tested, so it hides behind the globe with the station.
export function createIssLabel() {
  const W = 256;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.font = '500 30px Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255, 236, 205, 0.92)';
  g.shadowColor = 'rgba(0, 0, 0, 0.8)';
  g.shadowBlur = 6;
  // letter-spaced text, left aligned with a short leader line
  g.fillRect(4, H / 2 - 1, 22, 2);
  let x = 36;
  for (const ch of SATELLITES.issLabel) {
    g.fillText(ch, x, H / 2 + 1);
    x += g.measureText(ch).width + 7;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false });
  const sprite = new THREE.Sprite(mat);
  // anchor at the left edge so the tag sits to the right of the dot
  sprite.center.set(-0.035, 0.5);
  const h = 0.027; // fraction of viewport height (sizeAttenuation off)
  sprite.scale.set((h * W) / H, h, 1);
  sprite.renderOrder = 5;
  sprite.visible = false;

  return {
    sprite,
    update(issPos) {
      if (!issPos) {
        sprite.visible = false;
        return;
      }
      sprite.visible = true;
      sprite.position.copy(issPos);
    },
  };
}
