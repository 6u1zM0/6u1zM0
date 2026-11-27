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
