import { sunDot } from './astro.js';

// Watches the live scene for moments worth a soft sound:
//  - the ISS crossing the day/night line
//  - dusk reaching a big city (city lights switching on)
// Checked once a second; the audio side does its own rate limiting.

const CITIES = [
  [35.68, 139.69], [28.61, 77.21], [31.23, 121.47], [-23.55, -46.63], [19.43, -99.13],
  [30.04, 31.24], [19.08, 72.88], [39.9, 116.4], [23.81, 90.41], [34.69, 135.5],
  [40.71, -74.01], [24.86, 67.0], [-34.6, -58.38], [41.01, 28.98], [6.52, 3.38],
  [14.6, 120.98], [-22.91, -43.17], [55.76, 37.62], [-6.21, 106.85], [51.51, -0.13],
  [48.86, 2.35], [-12.05, -77.04], [13.76, 100.5], [37.57, 126.98], [41.88, -87.63],
  [34.05, -118.24], [-33.87, 151.21], [-26.2, 28.05], [1.35, 103.82], [25.2, 55.27],
  [52.52, 13.4], [40.42, -3.7], [43.65, -79.38], [-37.81, 144.96], [33.69, 73.05],
  [35.69, 51.39], [4.71, -74.07], [-1.29, 36.82], [45.5, -73.57], [59.33, 18.07],
];
const DUSK_DOT = Math.sin((-4 * Math.PI) / 180); // sun 4° below horizon

export function createEvents(music) {
  const cityWasLit = new Int8Array(CITIES.length).fill(-1); // -1 unknown, 0 dark, 1 day
  let issWasDay = -1;

  return {
    check(sun, issPos) {
      // Cities: day -> dusk transition
      for (let i = 0; i < CITIES.length; i++) {
        const d = sunDot(CITIES[i][0], CITIES[i][1], sun);
        const day = d > DUSK_DOT ? 1 : 0;
        if (cityWasLit[i] === 1 && day === 0) music.shimmer();
        cityWasLit[i] = day;
      }
      // ISS: sign of the sun on the ground point below it
      if (issPos) {
        const l = issPos.length();
        const d = (issPos.x * sun.x + issPos.y * sun.y + issPos.z * sun.z) / l;
        const day = d > 0 ? 1 : 0;
        if (issWasDay !== -1 && day !== issWasDay) music.chime();
        issWasDay = day;
      }
    },
  };
}
