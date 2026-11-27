// ─────────────────────────────────────────────────────────────────────────────
// The World Right Now — single place for data sources, credits and tunables.
// This file is plain data (no browser APIs) so the Node fetch scripts can
// import it too.
// ─────────────────────────────────────────────────────────────────────────────

export const SOURCES = {
  satellites: {
    // CelesTrak general perturbations, OMM in JSON (not TLE).
    url: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json',
    localFile: 'public/data/satellites.json', // written by scripts/fetch-satellites.mjs
    publicPath: 'data/satellites.json',       // what the page reads
    minFetchIntervalHours: 4,                 // never hit CelesTrak more often than this
    pageReloadHours: 3,                       // page re-reads the local file this often
    credit: 'Orbits: CelesTrak',
  },
  dayTexture: {
    // NASA Blue Marble Next Generation, December, 5400×2700
    url: 'https://eoimages.gsfc.nasa.gov/images/imagerecords/74000/74092/world.200412.3x5400x2700.jpg',
    localFile: 'public/textures/earth_day.jpg',
    publicPath: 'textures/earth_day.jpg',
    credit: 'NASA Blue Marble',
  },
  nightTexture: {
    // NASA Black Marble 2016, 3 km (13500×6750) — the fetch script downsizes it
    url: 'https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg',
    fallbackUrl: 'https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg',
    localFile: 'public/textures/earth_night.jpg',
    publicPath: 'textures/earth_night.jpg',
    maxWidth: 8192,
    credit: 'NASA Black Marble',
  },
  wind: {
    // Real data comes later (ECMWF open data, 10 m u/v). Until this file exists
    // the page uses the synthetic field in src/wind/field.js.
    publicPath: 'data/wind.json',
    pageReloadHours: 1,
    credit: 'Wind: ECMWF open data (CC BY 4.0)',
  },
};

export const CREDIT_LINE =
  'Imagery: NASA Blue Marble & Black Marble · Orbits: CelesTrak · Wind: ECMWF open data (CC BY 4.0)';

export const TITLE = 'THE WORLD RIGHT NOW · LIVE';

export const SCENE = {
  rotationPeriodSeconds: 240,   // one full turn of the globe every 4 minutes
  cameraDistance: 4.6,          // in Earth radii
  cameraElevationDeg: 18,       // camera tilt above the equator
  cameraFov: 34,
  globeOffsetX: 0.0,            // shift globe on screen (NDC-ish units), 0 = centered
  starCount: 2600,
  pixelRatioCap: 1.5,
};

export const SATELLITES = {
  maxCount: 15000,
  updateIntervalSeconds: 2,      // worker re-propagates this often; GPU extrapolates in between
  pointSize: 1.9,                // px at 1080p
  stationPointSize: 6.0,
  trailSeconds: 30,              // short fading trail behind each satellite (0 = off)
  stationIds: [25544, 48274],    // ISS, Tiangong (CSS)
  issId: 25544,
};

export const WIND = {
  particleCount: 7000,
  textureWidth: 2048,
  speedDegPerSecPerMs: 0.24,     // visual speed: degrees/second per m/s of wind
  trailHalfLifeSeconds: 1.1,
  lifeSeconds: [4, 12],
  opacity: 0.7,
};

export const RELIABILITY = {
  reloadEveryHours: 6,           // full page reload as a safety net
  reloadJitterMinutes: 10,
};

export const AUDIO = {
  enabled: true,
  autoStart: true,               // works in OBS (no autoplay block); else press S once
  startKey: 's',
  masterDb: -10,                 // master level of the generative layer
  limiterDb: -6,
  // Calm, fixed key: D major pentatonic-ish palette
  root: 'D',
  scale: [0, 2, 4, 7, 9, 11],    // semitones from root (major without the 4th)
  chordChangeSeconds: [30, 60],
  sparseNoteEverySeconds: [5, 14],
  minSecondsBetween: { chime: 180, quake: 60, shimmer: 150 },
};
