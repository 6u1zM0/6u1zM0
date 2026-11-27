// Small astronomy helpers. No allocations: results are written into `out`.

const DEG = Math.PI / 180;

/**
 * Sub-solar point (latitude, longitude in degrees) for a UTC timestamp (ms).
 * NOAA-style low-precision solar position, accurate to ~0.1°, plenty here.
 */
export function subSolarPoint(ms, out) {
  const jd = ms / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * DEG;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const eps = (23.439 - 0.0000004 * n) * DEG;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  // Greenwich mean sidereal time (radians)
  const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * DEG;
  let lon = (ra - gmst) / DEG;
  lon = ((lon + 540) % 360) - 180;
  out.lat = decl / DEG;
  out.lon = lon;
  return out;
}

/**
 * Converts geographic lat/lon (degrees) to a unit vector in the scene's Earth
 * frame. Mapping: ECEF (x→lon 0, y→lon 90E, z→north) ⇒ scene (x, z, -y).
 * This matches the UV layout of THREE.SphereGeometry with an equirectangular map.
 */
export function latLonToVec(latDeg, lonDeg, out) {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  const c = Math.cos(lat);
  out.x = c * Math.cos(lon);
  out.y = Math.sin(lat);
  out.z = -c * Math.sin(lon);
  return out;
}

/** Sine of the sun elevation at a point (unit vector · sun direction). */
export function sunDot(lat, lon, sun) {
  const la = lat * DEG;
  const lo = lon * DEG;
  const c = Math.cos(la);
  return c * Math.cos(lo) * sun.x + Math.sin(la) * sun.y - c * Math.sin(lo) * sun.z;
}

/**
 * Sub-lunar point and phase for a UTC timestamp (ms). Low-precision lunar
 * theory (main periodic terms), good to a few tenths of a degree.
 * out: { lat, lon, illum (0..1), waxing (bool), age (deg, 0 = new) }
 */
export function moonState(ms, out) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;
  const L = 218.316 + 13.176396 * d;
  const M = (134.963 + 13.064993 * d) * DEG;
  const F = (93.272 + 13.22935 * d) * DEG;
  const D = (297.85 + 12.190749 * d) * DEG;
  const Ms = (357.529 + 0.98560028 * d) * DEG;
  const lambda =
    (L + 6.289 * Math.sin(M) - 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F)) * DEG;
  const beta = (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) + 0.173 * Math.sin(2 * D - F)) * DEG;
  const eps = (23.439 - 0.0000004 * d) * DEG;
  const ra = Math.atan2(Math.sin(lambda) * Math.cos(eps) - Math.tan(beta) * Math.sin(eps), Math.cos(lambda));
  const dec = Math.asin(Math.sin(beta) * Math.cos(eps) + Math.cos(beta) * Math.sin(eps) * Math.sin(lambda));
  const gmst = ((280.46061837 + 360.98564736629 * d) % 360) * DEG;
  let lon = (ra - gmst) / DEG;
  lon = ((lon % 360) + 540) % 360 - 180;
  // Sun's ecliptic longitude for the phase
  const g = ((357.528 + 0.9856003 * d) % 360) * DEG;
  const sunLambda = ((280.46 + 0.9856474 * d) % 360 + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const cosElong = Math.cos(beta) * Math.cos(lambda - sunLambda);
  let age = ((lambda - sunLambda) / DEG) % 360;
  if (age < 0) age += 360;
  out.lat = dec / DEG;
  out.lon = lon;
  out.illum = (1 - cosElong) / 2;
  out.waxing = age < 180;
  out.age = age;
  return out;
}

export function moonPhaseName(age) {
  const names = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
  return names[Math.floor(((age + 22.5) % 360) / 45)];
}
