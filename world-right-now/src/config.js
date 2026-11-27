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
    // same imagery served by NASA GIBS, used if the image server is unreachable
    gibsUrl: 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=8192&HEIGHT=4096&FORMAT=image/jpeg&LAYERS=BlueMarble_NextGeneration',
    localFile: 'public/textures/earth_day.jpg',
    publicPath: 'textures/earth_day.jpg',
    credit: 'NASA Blue Marble',
  },
  nightTexture: {
    // NASA Black Marble 2016, 3 km (13500×6750) — the fetch script downsizes it
    url: 'https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg',
    fallbackUrl: 'https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg',
    gibsUrl: 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=8192&HEIGHT=4096&FORMAT=image/jpeg&LAYERS=VIIRS_Black_Marble',
    localFile: 'public/textures/earth_night.jpg',
    publicPath: 'textures/earth_night.jpg',
    maxWidth: 8192,
    credit: 'NASA Black Marble',
  },

  // ── Live feeds. All are fetched by the Node refresher (scripts/refresh-data.mjs,
  // also run automatically by `npm run dev` / `npm run preview`) into
  // public/data/, and the page only ever reads those local files.
  quakes: {
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    localFile: 'public/data/quakes.json',
    publicPath: 'data/quakes.json',
    refreshMinutes: 5,
    credit: 'Earthquakes: USGS',
  },
  naturalEvents: {
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30',
    localFile: 'public/data/events.json',
    publicPath: 'data/events.json',
    refreshMinutes: 60,
    credit: 'Natural events: NASA EONET',
  },
  precipitation: {
    // NASA GPM IMERG half-hourly precipitation rate via NASA GIBS WMS.
    // Near-real-time satellite product: typically 5-8 h behind now. The
    // refresher walks back in 30-min steps to the newest available image.
    url:
      'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0' +
      '&LAYERS=IMERG_Precipitation_Rate_30min&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=3600&HEIGHT=1800' + // native 0.1° grid
      '&FORMAT=image/png&TRANSPARENT=TRUE',
    localFile: 'public/data/precip.png',
    metaFile: 'public/data/precip.json',
    publicPath: 'data/precip.png',
    metaPath: 'data/precip.json',
    refreshMinutes: 30,
    credit: 'Precipitation: NASA GPM IMERG (GIBS)',
  },
  gdacs: {
    url: 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&alertlevel=Orange;Red',
    refreshMinutes: 15,
    keepDays: 3,                 // show Orange/Red alerts whose event is still recent
    skipTypes: ['DR'],           // droughts last months; leave them out of the alerts box
    credit: 'Alerts: GDACS',
  },
  spaceWeather: {
    alertsUrl: 'https://services.swpc.noaa.gov/products/alerts.json',
    kpUrl: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
    refreshMinutes: 15,
    keepHours: 24,
    credit: 'Space weather: NOAA SWPC',
  },
  aurora: {
    // NOAA SWPC OVATION model: probability of visible aurora, 1° grid, ~30-90 min ahead
    url: 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json',
    localFile: 'public/data/aurora.bin',
    metaFile: 'public/data/aurora.json',
    publicPath: 'data/aurora.bin',
    metaPath: 'data/aurora.json',
    refreshMinutes: 15,
    credit: 'Aurora: NOAA SWPC OVATION',
  },
  spaceflight: {
    // The Space Devs Launch Library 2, free tier (15 requests/hour max: we use ~2)
    launchesUrl: 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=10&mode=normal&hide_recent_previous=true',
    astronautsUrl: 'https://ll.thespacedevs.com/2.3.0/astronauts/?in_space=true&limit=100&mode=normal',
    localFile: 'public/data/spaceflight.json',
    publicPath: 'data/spaceflight.json',
    refreshMinutes: 30,
    astronautsEveryHours: 6,
    credit: 'Launches: The Space Devs',
  },
  co2: {
    url: 'https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_daily_mlo.csv',
    localFile: 'public/data/co2.json',
    publicPath: 'data/co2.json',
    refreshMinutes: 12 * 60,
    credit: 'CO₂: NOAA GML Mauna Loa',
  },
  climate: {
    // Copernicus Climate Change Service (C3S) Climate Pulse: ERA5 daily global
    // mean 2 m air temperature and anomaly vs 1991-2020 (~2 days behind)
    url: 'https://sites.ecmwf.int/data/climatepulse/data/series/era5_daily_series_2t_global.csv',
    localFile: 'public/data/climate.json',
    publicPath: 'data/climate.json',
    refreshMinutes: 6 * 60,
    credit: 'Global temperature: Copernicus C3S / ECMWF ERA5',
  },
  extremes: {
    // NOAA Aviation Weather Center: latest METAR reports from ~5,000 stations
    metarsUrl: 'https://aviationweather.gov/data/cache/metars.cache.csv.gz',
    stationsUrl: 'https://aviationweather.gov/data/cache/stations.cache.json.gz',
    localFile: 'public/data/extremes.json',
    publicPath: 'data/extremes.json',
    refreshMinutes: 20,
    credit: 'Station temperatures: NOAA Aviation Weather Center',
  },
  satelliteStats: {
    localFile: 'public/data/satellites-stats.json',
    publicPath: 'data/satellites-stats.json',
  },
  alerts: {
    // merged GDACS + NOAA SWPC output that the page reads
    localFile: 'public/data/alerts.json',
    publicPath: 'data/alerts.json',
  },
  viewers: {
    // Filled from YouTube live chat "!here <city>" by scripts/sources/viewers.mjs
    // (needs stream-settings.json with the API key and channel) or by `npm run viewer -- <city>`.
    localFile: 'public/data/viewers.json',
    stateFile: 'data-private/viewers-state.json',   // not served, not committed
    moderationFile: 'moderation.json',             // blocked users / cities
    publicPath: 'data/viewers.json',
    refreshMinutes: 1,
    credit: 'Places: GeoNames',
  },
};

// Files the page polls (seconds). Reading a local file is cheap; the network
// fetches above are what is rate-limited.
export const PAGE_POLL_SECONDS = {
  quakes: 60,
  naturalEvents: 300,
  precipitation: 600,
  alerts: 120,
  viewers: 30,
  aurora: 300,
  spaceflight: 300,
  co2: 3600,
  satelliteStats: 1800,
  climate: 3600,
  extremes: 600,
};

// World population estimate (UN World Population Prospects 2024, medium variant).
// The counters are computed from these rates, not live measurements.
export const POPULATION = {
  reference: Date.UTC(2026, 6, 1),   // 1 July 2026
  atReference: 8_300_000_000,        // ≈ WPP 2024 estimate for mid-2026
  birthsPerYear: 132_000_000,
  deathsPerYear: 62_000_000,
};

export const CREDIT_LINE =
  'Imagery: NASA Blue Marble & Black Marble · Rain: NASA IMERG · Orbits: CelesTrak · Quakes: USGS · Events: NASA EONET, GDACS · ' +
  'Weather, space weather & CO₂: NOAA · Global temperature: Copernicus C3S · Launches: The Space Devs · Stars: Hipparcos · People: UN, GeoNames';

export const DISCLAIMER = 'Not an official warning service: follow your local authorities';

// World clocks shown in the corner (IANA time zones)
export const CLOCKS = [
  // [label, IANA time zone, lat, lon] — lat/lon drive the day/night marker
  ['LOS ANGELES', 'America/Los_Angeles', 34.05, -118.24],
  ['NEW YORK', 'America/New_York', 40.71, -74.01],
  ['SÃO PAULO', 'America/Sao_Paulo', -23.55, -46.63],
  ['LONDON', 'Europe/London', 51.51, -0.13],
  ['PARIS', 'Europe/Paris', 48.86, 2.35],
  ['DUBAI', 'Asia/Dubai', 25.2, 55.27],
  ['MUMBAI', 'Asia/Kolkata', 19.08, 72.88],
  ['SHANGHAI', 'Asia/Shanghai', 31.23, 121.47],
  ['TOKYO', 'Asia/Tokyo', 35.68, 139.69],
  ['SYDNEY', 'Australia/Sydney', -33.87, 151.21],
];

export const VIEWERS = {
  enabled: true,                 // kill switch for the whole viewer-lights feature
  command: '!here',
  minPopulation: 50000,          // gazetteer: only places at least this big
  perUserCooldownMinutes: 30,    // one placement per viewer per 30 min
  showHours: 24,                 // lights fade out over this window
  pollSeconds: 60,               // YouTube API quota (10,000 units/day): chat reads cost ~5 units each
};

export const TITLE = 'THE WORLD RIGHT NOW';

export const SCENE = {
  rotationPeriodSeconds: 240,   // one full turn of the globe every 4 minutes
  cameraDistance: 4.6,          // in Earth radii
  cameraElevationDeg: 18,       // camera tilt above the equator
  cameraFov: 34,
  globeOffsetY: 20,             // lift the globe this many pixels (at 1080p) above the footer
  starCount: 2600,
  pixelRatioCap: 1.5,
};

export const SATELLITES = {
  maxCount: 20000,
  updateIntervalSeconds: 2,      // worker re-propagates this often; GPU extrapolates in between
  pointSize: 1.9,                // px at 1080p
  stationPointSize: 6.0,         // Tiangong
  issPointSize: 24.0,            // the ISS: bigger, with a halo and a label
  issLabel: 'ISS',
  issTrackMinutes: 95,           // thin line showing roughly the next orbit (0 = off)
  trailSeconds: 30,              // short fading trail behind each satellite (0 = off)
  stationIds: [25544, 48274],    // ISS, Tiangong (CSS)
  issId: 25544,
};


export const RELIABILITY = {
  reloadEveryHours: 6,           // full page reload as a safety net
  reloadJitterMinutes: 10,
};

export const AUDIO = {
  enabled: true,
  autoStart: true,               // works in OBS (no autoplay block); else press S once
  startKey: 's',
  masterDb: 0,                   // master level (the limiter keeps peaks under limiterDb); ↑/↓ adjust live
  limiterDb: -6,
  // Calm, fixed key: D major pentatonic-ish palette
  root: 'D',
  scale: [0, 2, 4, 7, 9, 11],    // semitones from root (major without the 4th)
  chordChangeSeconds: [30, 60],
  sparseNoteEverySeconds: [5, 14],
  minSecondsBetween: { chime: 180, quake: 60, shimmer: 150, launch: 600, issCity: 300, alert: 120, hourly: 1800, sunrise: 600 },
};

// On-screen events: pop-ups, highlight ring, "closer look" camera moments
export const DIRECTOR = {
  toastSeconds: 20,              // how long a pop-up stays
  gapSeconds: 6,                 // pause between two pop-ups
  quakeToastMag: 5.0,            // new earthquakes at or above this get a pop-up
  quakeLookMag: 6.0,             // ...and at or above this, a closer look with the camera
  issCityKm: 500,                // "ISS overhead" when the ground track is this close to a city
  issCityGapMinutes: 20,         // at most one ISS-overhead pop-up per this many minutes
  firstMomentMinutes: 4,         // first closer look this long after the page loads
  momentEveryMinutes: 18,        // then roughly every 18-24 minutes
  momentSeconds: 50,             // how long a closer look holds
  hourlySeconds: 25,             // the top-of-the-hour summary card
  sunriseGapMinutes: 30,         // at most one sunrise pop-up per this many minutes
};

// Side panels take turns so there is less text on screen at once
export const PANELS = {
  rotateSeconds: 45,             // each column switches page this often (right column offset by half)
};
