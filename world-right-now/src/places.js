// Turns a latitude/longitude into words a viewer understands:
// "near Lima, Peru", "over the Pacific Ocean", "over the Sahara".
// Uses public/static/places.json (cities ≥100k people) loaded once.

const DEG = Math.PI / 180;
let places = null;
let regionNames = null;
try {
  regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  /* very old browser: country codes stay as codes */
}

export function loadPlaces() {
  return fetch(import.meta.env.BASE_URL + 'static/places.json')
    .then((r) => r.json())
    .then((d) => {
      places = d.places;
    })
    .catch(() => {});
}

function country(cc) {
  let n = cc;
  try {
    n = regionNames ? regionNames.of(cc) : cc;
  } catch {
    /* keep code */
  }
  return n.replace(/^People’s Republic of China$/, 'China');
}

function gcKm(lat1, lon1, lat2, lon2) {
  const a = Math.sin(((lat2 - lat1) * DEG) / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(((lon2 - lon1) * DEG) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Big empty regions and oceans, checked when no city is close
const REGIONS = [
  ['Antarctica', (la) => la < -64],
  ['the Southern Ocean', (la) => la < -50],
  ['the Arctic Ocean', (la, lo) => la > 75 && !(lo > -75 && lo < -10)],
  ['Greenland', (la, lo) => la > 60 && lo > -73 && lo < -12],
  ['the Sahara', (la, lo) => la > 15 && la < 32 && lo > -15 && lo < 32],
  ['the Arabian Desert', (la, lo) => la > 15 && la < 30 && lo > 38 && lo < 56],
  ['Siberia', (la, lo) => la > 50 && lo > 60 && lo < 180],
  ['central Australia', (la, lo) => la > -35 && la < -15 && lo > 115 && lo < 150],
  ['the Amazon rainforest', (la, lo) => la > -15 && la < 5 && lo > -75 && lo < -50],
  ['northern Canada', (la, lo) => la > 55 && lo > -140 && lo < -60],
  ['the Tibetan Plateau', (la, lo) => la > 28 && la < 38 && lo > 78 && lo < 100],
  ['Central Asia', (la, lo) => la > 35 && la < 55 && lo > 50 && lo < 90],
  ['Africa', (la, lo) => la > -35 && la < 15 && lo > 10 && lo < 42],
  ['the Indian Ocean', (la, lo) => la < 25 && lo >= 40 && lo < 115],
  ['the Atlantic Ocean', (la, lo) => (la >= 0 ? lo > -80 && lo < -5 : lo > -60 && lo < 20)],
  ['the Mediterranean Sea', (la, lo) => la > 31 && la < 45 && lo > -5 && lo < 36],
  ['the Pacific Ocean', () => true],
];

/** "near Lima, Peru" (within 600 km of a big city) or "over the Pacific Ocean" */
export function describePlace(lat, lon) {
  if (places) {
    let best = null;
    let bestScore = Infinity;
    for (const p of places) {
      if (Math.abs(p[2] - lat) > 7) continue;
      const d = gcKm(lat, lon, p[2], p[3]);
      if (d > 600) continue;
      // prefer bigger cities a little: a 5M city at 300 km beats a 120k town at 200 km
      const score = d / Math.log10(10 + p[4]);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) return `near ${best[0]}, ${country(best[1])}`;
  }
  const lo = ((lon + 540) % 360) - 180;
  for (const [name, test] of REGIONS) if (test(lat, lo)) return `over ${name}`;
  return 'over the ocean';
}

/** for tests / preloaded data */
export function setPlaces(list) {
  places = list;
}

/** the n most populous cities: [name, countryName, lat, lon, population/1000] */
export function bigCities(n = 150) {
  if (!places) return [];
  return [...places].sort((a, b) => b[4] - a[4]).slice(0, n).map((p) => [p[0], country(p[1]), p[2], p[3], p[4]]);
}

/** "Teresina Arpt" + "BR" -> "Teresina, Brazil" */
export function stationPlace(name, cc) {
  const clean = String(name || '')
    .replace(/\b(Intl|Int'l|International|Arpt|Airport|Aprt|AP|AB|AFB|Rgnl|Regional|Muni|Municipal|Airfield|Apt|Aero|Aeroporto|Aeropuerto)\b.*$/i, '')
    .replace(/[\s/,-]+$/, '')
    .trim();
  return cc ? `${clean || name}, ${country(cc)}` : clean || name;
}
