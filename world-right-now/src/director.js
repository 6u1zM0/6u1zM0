import { CLOCKS, POPULATION, DIRECTOR } from './config.js';
import { describePlace, bigCities } from './places.js';
import { sunDot } from './astro.js';

// Watches the live data and turns real moments into gentle on-screen events:
// a short pop-up message, a highlight ring on the globe, a sound, and now and
// then a slow "closer look" with the camera. Also the hourly summary card.
// Everything is rate-limited so the stream stays calm.

const DEG = Math.PI / 180;
function gcKm(lat1, lon1, lat2, lon2) {
  const a = Math.sin(((lat2 - lat1) * DEG) / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(((lon2 - lon1) * DEG) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}
const pad2 = (n) => (n < 10 ? '0' : '') + n;
const hhmm = (ms) => {
  const d = new Date(ms);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
};
const fmt = (n) => Math.round(n).toLocaleString('en-US');

export function createDirector({ hud, music, focus, cam, issSubpoint }) {
  const queue = [];
  let showing = null;
  let showingUntil = 0;
  let nextAllowed = 0;

  let quakes = [];
  let events = [];
  let launches = [];
  let viewers = [];
  let kp = 0;
  let auroraMax = 0;

  const seenAlerts = new Set();
  let alertsPrimed = false;
  const launched = new Set();
  const launchedThisHour = [];
  const issCityLast = new Map();
  let issCityGlobalLast = 0;
  let stormOn = false;
  let stormToastAt = 0;
  let lastHour = Math.floor(Date.now() / 3600000);
  let nextMoment = Date.now() + DIRECTOR.firstMomentMinutes * 60000;
  let momentIndex = 0;
  // sunrise watch: previous "sun up?" state per city
  const sunUp = new Map();
  let lastSunriseCheck = 0;
  let lastSunriseToast = 0;
  const SUNRISE_DOT = Math.sin((-0.833 * Math.PI) / 180); // sun's upper edge on the horizon
  const clockTz = new Map(CLOCKS.map(([n, tz]) => [n.toLowerCase(), tz]));
  const localTime = (name, now) => {
    const tz = clockTz.get(name.toLowerCase());
    if (!tz) return null;
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now));
    } catch {
      return null;
    }
  };

  /** queue a pop-up. item: {kind, label, title, sub, lat, lon, color, seconds, look, sound} */
  function push(item) {
    // keep the queue short: drop the oldest low-priority item
    if (queue.length >= 4) queue.shift();
    queue.push(item);
  }

  function startItem(item, now) {
    showing = item;
    showingUntil = now + (item.seconds || DIRECTOR.toastSeconds) * 1000;
    hud.showToast(item);
    if (item.lat != null && item.lon != null) focus.show(item.lat, item.lon, item.color, item.sizeDeg || 6);
    if (item.look && item.lat != null) cam.lookAt(item.lat, item.lon, item.look, item.follow || null);
    if (item.sound) item.sound();
  }

  function endItem(now) {
    hud.hideToast();
    focus.hide();
    showing = null;
    nextAllowed = now + DIRECTOR.gapSeconds * 1000;
  }

  // ── closer-look moments: pick the most interesting thing right now
  function pickMoment(now) {
    const c = [];
    const bigQuake = quakes.filter((q) => now - q.time < 6 * 3600000 && q.mag >= 4.5).sort((a, b) => b.mag - a.mag)[0];
    if (bigQuake) c.push({ kind: 'look', label: 'A CLOSER LOOK', title: `Magnitude ${bigQuake.mag.toFixed(1)} earthquake`, sub: `${bigQuake.place} · today at ${hhmm(bigQuake.time)} · the strongest in the last 6 hours`, lat: bigQuake.lat, lon: bigQuake.lon, color: [1, 0.55, 0.45] });
    for (const cat of ['severeStorms', 'volcanoes', 'floods']) {
      const e = events.find((x) => x.category === cat);
      if (e) c.push({ kind: 'look', label: 'A CLOSER LOOK', title: e.title, sub: `${describePlace(e.lat, e.lon).replace(/^./, (c) => c.toUpperCase())} · tracked by NASA`, lat: e.lat, lon: e.lon, color: cat === 'volcanoes' ? [1, 0.4, 0.3] : [0.55, 0.85, 1] });
    }
    const soon = launches.find((l) => l.padLat != null && Date.parse(l.net) - now < 3 * 3600000 && Date.parse(l.net) > now);
    if (soon) c.push({ kind: 'look', label: 'A CLOSER LOOK', title: `Launch site: ${String(soon.pad).replace("People's Republic of China", 'China')}`, sub: `${String(soon.name).split(' | ')[0]} rocket · liftoff planned at ${hhmm(Date.parse(soon.net))}`, lat: soon.padLat, lon: soon.padLon, color: [1, 0.85, 0.55] });
    c.push({ kind: 'look', label: 'A CLOSER LOOK', title: 'Following the International Space Station', sub: 'About 420 km up · it circles the Earth every 92 minutes', follow: issSubpoint, color: [1, 0.88, 0.6], sizeDeg: 4 });
    const pickItem = c[momentIndex % c.length];
    momentIndex++;
    if (pickItem.follow) {
      const p = pickItem.follow();
      if (!p) return null;
      pickItem.lat = p.lat;
      pickItem.lon = p.lon;
    }
    pickItem.look = DIRECTOR.momentSeconds;
    pickItem.seconds = DIRECTOR.momentSeconds;
    return pickItem;
  }

  function hourlyCard(now, hourStart) {
    const inHour = quakes.filter((q) => q.time >= hourStart && q.time < hourStart + 3600000);
    const strongest = inHour.reduce((m, q) => (q.mag > (m?.mag ?? -1) ? q : m), null);
    const perHour = (n) => (n / (365.2425 * 24));
    const launchesHour = launchedThisHour.filter((t) => t >= hourStart).length;
    return {
      kind: 'hourly',
      label: `THE LAST HOUR · ${hhmm(hourStart).slice(0, 5)}–${hhmm(hourStart + 3600000)} (UNIVERSAL TIME)`,
      title: 'The world in one hour',
      stats: [
        [fmt(perHour(POPULATION.birthsPerYear)), 'babies born (est.)'],
        [fmt(perHour(POPULATION.deathsPerYear)), 'deaths (est.)'],
        [String(inHour.length), `earthquakes${strongest ? ` · strongest ${strongest.mag.toFixed(1)}` : ''}`],
        [String(launchesHour), launchesHour === 1 ? 'rocket launch' : 'rocket launches'],
        ['27,600', 'km flown by the space station'],
      ],
      seconds: DIRECTOR.hourlySeconds,
      sound: () => music.hourly(),
    };
  }

  return {
    setQuakes(list, fresh) {
      quakes = list;
      for (const q of fresh) {
        if (q.mag < DIRECTOR.quakeToastMag) continue;
        push({
          kind: 'quake',
          label: 'EARTHQUAKE',
          title: `Magnitude ${q.mag.toFixed(1)} earthquake · ${q.place}`,
          sub: `${q.depth} km below the surface · at ${hhmm(q.time)}${q.tsunami ? ' · USGS flags a possible tsunami: follow local authorities' : ''} · source: USGS`,
          lat: q.lat,
          lon: q.lon,
          color: [1, 0.55, 0.45],
          look: q.mag >= DIRECTOR.quakeLookMag ? DIRECTOR.momentSeconds : 0,
          seconds: q.mag >= DIRECTOR.quakeLookMag ? DIRECTOR.momentSeconds : DIRECTOR.toastSeconds,
          sound: () => music.quake(q.mag),
        });
      }
      // quieter quakes still get their low note
      if (fresh.length && !fresh.some((q) => q.mag >= DIRECTOR.quakeToastMag)) music.quake(Math.max(...fresh.map((q) => q.mag)));
    },
    setEvents(list) {
      events = list;
    },
    setViewers(list) {
      viewers = list;
    },
    setSpaceflight(d) {
      launches = d.launches || [];
    },
    setAurora(info) {
      auroraMax = info?.max || 0;
    },
    setAlerts(a) {
      kp = Number(a.spaceWeather?.kp) || 0;
      for (const it of a.items || []) {
        if (seenAlerts.has(it.id)) continue;
        seenAlerts.add(it.id);
        if (!alertsPrimed) continue; // don't replay alerts that were already active at load
        push({
          kind: 'alert',
          label: `OFFICIAL ALERT · ${it.source === 'GDACS' ? 'DISASTER (GDACS)' : 'SPACE WEATHER (NOAA)'} · ${String(it.level).toUpperCase()}`,
          title: it.text,
          sub: 'Not an official warning service: follow your local authorities',
          lat: it.lat,
          lon: it.lon,
          color: [1, 0.7, 0.35],
          seconds: DIRECTOR.toastSeconds + 10,
          sound: () => music.alert(),
        });
      }
      alertsPrimed = true;
    },

    /** Console preview of each event type (setup/testing only):
     *  __twrn.director.preview('quake' | 'alert' | 'launch' | 'iss' | 'aurora' | 'hourly' | 'look') */
    preview(kind) {
      const now = Date.now();
      const samples = {
        quake: { kind: 'quake', label: 'EARTHQUAKE · PREVIEW', title: 'Magnitude 6.2 earthquake · 107 km SSE of Auki, Solomon Islands', sub: '10 km below the surface · sample event · source: USGS', lat: -9.6, lon: 161.2, color: [1, 0.55, 0.45], look: DIRECTOR.momentSeconds, seconds: 25, sound: () => music.quake(6.2) },
        alert: { kind: 'alert', label: 'OFFICIAL ALERT · DISASTER (GDACS) · ORANGE · PREVIEW', title: 'Orange Tropical Cyclone XAVIER-26 (sample text)', sub: 'Not an official warning service: follow your local authorities', lat: -15, lon: 75, color: [1, 0.7, 0.35], seconds: 20, sound: () => music.alert() },
        launch: { kind: 'launch', label: 'ROCKET LAUNCH · PREVIEW', title: `${String(launches[0]?.name || 'Falcon 9 | Sample').split(' | ')[0]} rocket: scheduled liftoff now`, sub: `from ${String(launches[0]?.pad || 'Cape Canaveral').replace("People's Republic of China", 'China')}`, lat: launches[0]?.padLat ?? 28.5, lon: launches[0]?.padLon ?? -80.6, color: [1, 0.85, 0.5], look: 30, seconds: 30, sound: () => music.launch() },
        iss: { kind: 'iss', label: 'SPACE STATION OVERHEAD · PREVIEW', title: 'The International Space Station is passing over Paris', sub: 'Hello to our viewers there! It flies about 420 km up, at 27,600 km/h', lat: 48.86, lon: 2.35, color: [1, 0.88, 0.6], sizeDeg: 4, look: 25, seconds: 25, sound: () => music.issCity() },
        aurora: { kind: 'aurora', label: 'SPACE WEATHER · SOLAR STORM · PREVIEW', title: "A solar storm is shaking Earth's magnetic field (level 2 of 5)", sub: 'Northern and southern lights likely tonight far from the equator (sample)', lat: 68, lon: 20, color: [0.4, 1, 0.6], sizeDeg: 14, look: 30, seconds: 30, sound: () => { music.storm(true); setTimeout(() => music.storm(false), 25000); } },
        hourly: hourlyCard(now, Math.floor(now / 3600000) * 3600000 - 3600000),
        sunrise: { kind: 'sunrise', label: 'SUNRISE · PREVIEW', title: 'The sun is rising over Tokyo', sub: 'It is 06:31 there · a new day begins', lat: 35.68, lon: 139.69, color: [1, 0.78, 0.45], sizeDeg: 5, look: 25, seconds: 25, sound: () => music.sunrise() },
        look: pickMoment(now),
      };
      const it = samples[kind];
      if (!it) return Object.keys(samples);
      queue.length = 0;
      if (showing) endItem(now);
      nextAllowed = 0;
      push(it);
      return kind;
    },

    /** once per second */
    tick(now, sun) {
      // launch time reached
      for (const l of launches) {
        const t = Date.parse(l.net);
        if (launched.has(l.name + l.net)) continue;
        if (now >= t && now - t < 90000 && /go/i.test(l.status)) {
          launched.add(l.name + l.net);
          launchedThisHour.push(t);
          push({
            kind: 'launch',
            label: 'ROCKET LAUNCH',
            title: `${String(l.name).split(' | ')[0]} rocket: scheduled liftoff now`,
            sub: `${String(l.name).split(' | ')[1] && !/unknown/i.test(String(l.name).split(' | ')[1]) ? String(l.name).split(' | ')[1] + ' · ' : ''}from ${String(l.pad).replace("People's Republic of China", 'China')}`,
            lat: l.padLat,
            lon: l.padLon,
            color: [1, 0.85, 0.5],
            look: l.padLat != null ? DIRECTOR.momentSeconds : 0,
            seconds: DIRECTOR.momentSeconds,
            sound: () => music.launch(),
          });
        }
      }
      while (launchedThisHour.length && now - launchedThisHour[0] > 2 * 3600000) launchedThisHour.shift();

      // geomagnetic storm: drone while Kp >= 5, one pop-up per 6 h
      const storm = kp >= 5 || auroraMax >= 50;
      if (storm !== stormOn) {
        stormOn = storm;
        music.storm(storm);
        if (storm && now - stormToastAt > 6 * 3600000) {
          stormToastAt = now;
          const g = kp >= 9 ? 'G5' : kp >= 8 ? 'G4' : kp >= 7 ? 'G3' : kp >= 6 ? 'G2' : 'G1';
          push({
            kind: 'aurora',
            label: 'SPACE WEATHER · SOLAR STORM',
            title: `A solar storm is shaking Earth's magnetic field (level ${g.slice(1)} of 5)`,
            sub: `Northern and southern lights likely tonight far from the equator · up to ${auroraMax}% chance · source: NOAA`,
            lat: 68,
            lon: ((Math.atan2(-sun.z, sun.x) / DEG + 180 + 540) % 360) - 180, // the night side
            color: [0.4, 1, 0.6],
            sizeDeg: 14,
            look: DIRECTOR.momentSeconds,
            seconds: DIRECTOR.momentSeconds,
          });
        }
      }

      // the ISS passing over a viewer's city or a world-clock city
      const iss = issSubpoint();
      if (iss && now - issCityGlobalLast > DIRECTOR.issCityGapMinutes * 60000) {
        const places = [...viewers.map((v) => [v.name, v.lat, v.lon, true]), ...CLOCKS.map(([n, , lat, lon]) => [n.charAt(0) + n.slice(1).toLowerCase(), lat, lon, false])];
        for (const [name, lat, lon, isViewer] of places) {
          if (gcKm(iss.lat, iss.lon, lat, lon) > DIRECTOR.issCityKm) continue;
          if (now - (issCityLast.get(name) || 0) < 6 * 3600000) continue;
          issCityLast.set(name, now);
          issCityGlobalLast = now;
          push({
            kind: 'iss',
            label: 'SPACE STATION OVERHEAD',
            title: `The International Space Station is passing over ${name.replace(/\b\w/g, (c) => c.toUpperCase())}`,
            sub: isViewer ? 'Hello to our viewers there! It flies about 420 km up, at 27,600 km/h' : 'It flies about 420 km up, at 27,600 km/h, with people on board',
            lat,
            lon,
            color: [1, 0.88, 0.6],
            sizeDeg: 4,
            look: 25,
            seconds: 25,
            sound: () => music.issCity(),
          });
          break;
        }
      }

      // sunrise over a city (viewers' cities first, then clock cities, then the biggest cities)
      if (now - lastSunriseCheck > 30000) {
        lastSunriseCheck = now;
        const candidates = [
          ...viewers.map((v) => [v.name, v.lat, v.lon, 'viewer']),
          ...CLOCKS.map(([n, , lat, lon]) => [n.charAt(0) + n.slice(1).toLowerCase(), lat, lon, 'clock']),
          ...bigCities(150).map(([n, cn, lat, lon]) => [`${n}, ${cn}`, lat, lon, 'city']),
        ];
        const rising = [];
        for (const [name, lat, lon, type] of candidates) {
          const up = sunDot(lat, lon, sun) > SUNRISE_DOT;
          const was = sunUp.get(name);
          sunUp.set(name, up);
          if (was === false && up) rising.push([name, lat, lon, type]);
        }
        if (rising.length && now - lastSunriseToast > DIRECTOR.sunriseGapMinutes * 60000) {
          const order = { viewer: 0, clock: 1, city: 2 };
          rising.sort((a, b) => order[a[3]] - order[b[3]]);
          const [name, lat, lon, type] = rising[0];
          lastSunriseToast = now;
          const pretty = name.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/, (\w)/, (m) => m);
          const lt = localTime(name, now);
          push({
            kind: 'sunrise',
            label: 'SUNRISE',
            title: `The sun is rising over ${type === 'city' ? name : pretty}`,
            sub: type === 'viewer' ? 'Good morning to our viewers there!' : lt ? `It is ${lt} there · a new day begins` : 'A new day begins along the line between night and day',
            lat,
            lon,
            color: [1, 0.78, 0.45],
            sizeDeg: 5,
            look: 25,
            seconds: 25,
            sound: () => music.sunrise(),
          });
        }
        // forget cities that are no longer candidates (viewer list changes)
        if (sunUp.size > candidates.length + 50) {
          const keep = new Set(candidates.map((c) => c[0]));
          for (const k of sunUp.keys()) if (!keep.has(k)) sunUp.delete(k);
        }
      }

      // top of the hour summary
      const hour = Math.floor(now / 3600000);
      if (hour !== lastHour) {
        lastHour = hour;
        push(hourlyCard(now, (hour - 1) * 3600000));
      }

      // a closer look every so often
      if (now >= nextMoment && !showing && !cam.active) {
        nextMoment = now + (DIRECTOR.momentEveryMinutes + Math.random() * 6) * 60000;
        const m = pickMoment(now);
        if (m) push(m);
      }

      // run the queue
      if (showing && now >= showingUntil) endItem(now);
      if (!showing && queue.length && now >= nextAllowed) startItem(queue.shift(), now);
      // keep the highlight on a moving target
      if (showing && showing.follow) {
        const p = showing.follow();
        if (p) focus.show(p.lat, p.lon, showing.color, showing.sizeDeg || 4);
      }
    },
  };
}
