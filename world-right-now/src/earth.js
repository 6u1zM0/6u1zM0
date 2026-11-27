import * as THREE from 'three';
import { SOURCES } from './config.js';

// Day/night Earth with a soft twilight band, city lights fading in at dusk,
// and a thin glowing atmosphere rim. All lighting comes from `sunDir`, a unit
// vector in the Earth's own frame computed from the real UTC sun position.

const earthVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vObjN = normalize(position);
    vViewN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const earthFragment = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform vec3 sunDir;        // Earth frame
  uniform vec3 sunDirView;    // view space
  uniform float lightsGain;
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;

  void main() {
    vec3 n = normalize(vObjN);
    float cosZ = dot(n, sunDir);

    // Day side: Blue Marble with a soft falloff toward the terminator
    vec3 day = texture2D(dayMap, vUv).rgb;
    float lit = smoothstep(-0.06, 0.40, cosZ);
    vec3 dayCol = day * (0.10 + 1.0 * lit);

    // Narrow, faint warm twilight band (sun ~0-6 degrees below the horizon)
    float tw = exp(-pow((cosZ + 0.035) / 0.055, 2.0));
    dayCol += vec3(0.40, 0.14, 0.04) * tw * 0.06;

    // Night side: Black Marble (textures are sampled in linear space).
    vec3 night = texture2D(nightMap, vUv).rgb;
    float lum = dot(night, vec3(0.2126, 0.7152, 0.0722));
    float city = smoothstep(0.015, 0.30, lum);
    vec3 lights = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.88, 0.66), city) * city * lightsGain;
    vec3 nightBase = night * 0.035 + vec3(0.0008, 0.0016, 0.0042);

    // Lights fade in gently after sunset (sun ~2 to ~12 degrees below the horizon)
    float lightsAmt = 1.0 - smoothstep(-0.21, -0.03, cosZ);
    float dayAmt = smoothstep(-0.10, 0.07, cosZ);

    vec3 col = mix(nightBase, dayCol, dayAmt) + lights * lightsAmt * (1.0 - dayAmt);

    // Atmospheric haze toward the limb, blue on the day side only
    vec3 V = normalize(-vViewPos);
    float rim = 1.0 - max(dot(normalize(vViewN), V), 0.0);
    float haze = pow(rim, 3.0);
    float hazeLight = smoothstep(-0.15, 0.4, cosZ);
    col = mix(col, vec3(0.30, 0.55, 1.0), haze * 0.5 * hazeLight);
    col += vec3(0.02, 0.04, 0.10) * haze * (1.0 - hazeLight) * 0.4;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmoVertex = /* glsl */ `
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;
  void main() {
    vObjN = normalize(position);
    vViewN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const atmoFragment = /* glsl */ `
  uniform vec3 sunDir;
  varying vec3 vObjN;
  varying vec3 vViewN;
  varying vec3 vViewPos;
  void main() {
    vec3 V = normalize(-vViewPos);
    // Back faces of a slightly larger sphere: glow peaks just outside the limb
    // d is 0 at the shell's outer silhouette and about -0.29 just above the
    // Earth's limb, so the glow peaks at the limb and fades to 0 outward.
    float d = dot(normalize(vViewN), V);
    float glow = pow(smoothstep(0.0, 0.30, -d), 2.2);
    float s = dot(normalize(vObjN), sunDir);
    float light = smoothstep(-0.35, 0.35, s);
    vec3 dayC = vec3(0.32, 0.60, 1.0);
    vec3 duskC = vec3(1.0, 0.50, 0.25);
    vec3 c = mix(duskC, dayC, smoothstep(-0.05, 0.3, s));
    c = mix(vec3(0.05, 0.09, 0.22), c, light);
    float a = glow * (0.12 + 0.88 * light);
    gl_FragColor = vec4(c * a, 1.0);
    #include <colorspace_fragment>
  }
`;

function fallbackTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 32);
  grad.addColorStop(0, top);
  grad.addColorStop(0.5, bottom);
  grad.addColorStop(1, top);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createEarth(renderer) {
  const group = new THREE.Group();

  const uniforms = {
    dayMap: { value: fallbackTexture('#1b2d44', '#0d2238') },
    nightMap: { value: fallbackTexture('#000000', '#020306') },
    sunDir: { value: new THREE.Vector3(1, 0, 0) },
    sunDirView: { value: new THREE.Vector3(1, 0, 0) },
    lightsGain: { value: 1.35 },
  };

  const geo = new THREE.SphereGeometry(1, 160, 96);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: earthVertex,
    fragmentShader: earthFragment,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 0;
  group.add(mesh);

  const atmoGeo = new THREE.SphereGeometry(1.045, 96, 64);
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: uniforms.sunDir },
    vertexShader: atmoVertex,
    fragmentShader: atmoFragment,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const atmo = new THREE.Mesh(atmoGeo, atmoMat);
  atmo.renderOrder = 3;
  group.add(atmo);

  // Load the NASA textures; on failure keep the fallback and retry later.
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  function load(path, uniform) {
    loader.load(
      import.meta.env.BASE_URL + path,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, maxAniso);
        tex.generateMipmaps = true;
        const old = uniform.value;
        uniform.value = tex;
        if (old) old.dispose();
      },
      undefined,
      () => setTimeout(() => load(path, uniform), 10 * 60 * 1000),
    );
  }
  load(SOURCES.dayTexture.publicPath, uniforms.dayMap);
  load(SOURCES.nightTexture.publicPath, uniforms.nightMap);

  return { group, mesh, uniforms };
}
