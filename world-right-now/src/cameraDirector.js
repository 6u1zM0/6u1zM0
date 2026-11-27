import { SCENE } from './config.js';

// Owns the camera and the globe's display rotation.
// Normally: the globe turns once every SCENE.rotationPeriodSeconds, camera
// tilted SCENE.cameraElevationDeg. During a "closer look" the globe turns so a
// place faces the camera, the camera tilts toward its latitude and moves
// closer, then everything eases back to the clock-driven rotation.

const DEG = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createCameraDirector(camera, spin) {
  let w = 0; // 0 = normal, 1 = fully on target
  let goal = 0;
  let targetLat = 0;
  let targetLon = 0;
  let follow = null; // optional function returning {lat, lon} each frame (ISS)
  let until = 0;
  const closeDistance = SCENE.cameraDistance * 0.8;

  function place(elevDeg, dist) {
    const el = elevDeg * DEG;
    camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(-0.06);
  }
  place(SCENE.cameraElevationDeg, SCENE.cameraDistance);

  return {
    /** look at a place for `seconds`; `followFn` keeps the target moving */
    lookAt(lat, lon, seconds = 60, followFn = null) {
      targetLat = lat;
      targetLon = lon;
      follow = followFn;
      until = performance.now() + seconds * 1000;
      goal = 1;
    },
    get active() {
      return goal === 1 || w > 0.02;
    },
    /** 0..1: how far into a closer look we are (the HUD ring fades with it) */
    get amount() {
      return w;
    },
    update(clockAngle, dt) {
      if (goal === 1 && performance.now() > until) goal = 0;
      if (follow) {
        const p = follow();
        if (p) {
          targetLat = p.lat;
          targetLon = p.lon;
        }
      }
      // ease with a ~3 s time constant, smoothstep-shaped
      w += (goal - w) * Math.min(1, dt / 3);
      if (goal === 0 && w < 0.001) {
        w = 0;
        follow = null;
      }
      const e = w * w * (3 - 2 * w);
      const want = -Math.PI / 2 - targetLon * DEG; // spin that puts targetLon facing the camera
      spin.rotation.y = clockAngle + wrap(want - clockAngle) * e;
      const lat = Math.max(-45, Math.min(55, targetLat));
      place(SCENE.cameraElevationDeg + (lat - SCENE.cameraElevationDeg) * e * 0.85, SCENE.cameraDistance + (closeDistance - SCENE.cameraDistance) * e);
    },
  };
}
