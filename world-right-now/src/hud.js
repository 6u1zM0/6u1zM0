import { CLOCKS, DISCLAIMER, VIEWERS, POPULATION, PANELS } from './config.js';
import { eventColorCss } from './layers/markers.js';
import { sunDot } from './astro.js';
import { describePlace, stationPlace } from './places.js';

// Text panels around the globe, built for reading on a TV from the sofa.
// DOM is touched only when data changes, once a second (UTC clock, ISS line)
// or once a minute (relative times, world clocks) — never per frame.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function ago(ms, now) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
const pad2 = (n) => (n < 10 ? '0' : '') + n;
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const CATEGORY_LABEL = {
  wildfires: ['wildfire', 'wildfires'],
  volcanoes: ['erupting volcano', 'erupting volcanoes'],
  severeStorms: ['big storm', 'big storms'],
  seaLakeIce: ['giant iceberg', 'giant icebergs'],
  floods: ['flood', 'floods'],
  dustHaze: ['dust/haze', 'dust/haze'],
  landslides: ['landslide', 'landslides'],
  snow: ['snow event', 'snow events'],
  drought: ['drought', 'droughts'],
};

function kpLabel(kp) {
  if (kp >= 9) return 'extreme storm';
  if (kp >= 8) return 'severe storm';
  if (kp >= 7) return 'strong storm';
  if (kp >= 6) return 'moderate storm';
  if (kp >= 5) return 'minor storm';
  if (kp >= 4) return 'unsettled';
  return 'quiet';
}

// Thin rotating bezel around the globe (static SVG, animated by CSS)
function buildRing(svg) {
  const R = 470;
  let ticks = '';
  for (let d = 0; d < 360; d += 2) {
    const long = d % 30 === 0;
    const mid = d % 10 === 0;
    const r1 = R - (long ? 16 : mid ? 9 : 5);
    const a = (d * Math.PI) / 180;
    ticks += `<line x1="${(Math.cos(a) * r1).toFixed(1)}" y1="${(Math.sin(a) * r1).toFixed(1)}" x2="${(Math.cos(a) * R).toFixed(1)}" y2="${(Math.sin(a) * R).toFixed(1)}" stroke-opacity="${long ? 0.5 : mid ? 0.28 : 0.14}"/>`;
  }
  svg.innerHTML =
    `<g stroke="#74dcff" fill="none" stroke-width="1.2">` +
    `<circle r="${R}" stroke-opacity="0.16"/>` +
    `<g class="rot">${ticks}</g>` +
    `<circle r="${R + 14}" stroke-opacity="0.08" stroke-dasharray="2 10"/>` +
    `</g>`;
}

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const els = {
    utcTime: $('utc-time'),
    utcDate: $('utc-date'),
    clocks: $('clocks'),
    sky: $('sky'),
    quakes: $('quakes'),
    events: $('events'),
    alerts: $('alerts'),
    iss: $('iss'),
    orbit: $('orbit'),
    world: $('world'),
    viewers: $('viewers'),
    spaceflight: $('spaceflight'),
    climate: $('climate'),
    legend: $('legend'),
    toast: $('toast'),
  };
  buildRing($('ring'));
  $('disclaimer').textContent = DISCLAIMER;

  // ── rotating pages (each column alternates; the right one is offset by half)
  const columns = ['left', 'right'].map((col) => ({
    pages: [...document.querySelectorAll(`.pages[data-col="${col}"] .page`)],
    dots: [...document.querySelectorAll(`#dots-${col} i`)],
    current: 0,
    offset: col === 'right' ? PANELS.rotateSeconds / 2 : 0,
  }));
  function showPage(c, i) {
    if (c.current === i) return;
    c.current = i;
    c.pages.forEach((p, k) => p.classList.toggle('on', k === i));
    c.dots.forEach((d, k) => d.classList.toggle('on', k === i));
  }
  function rotatePages(now) {
    const sec = now / 1000;
    for (const c of columns) {
      // the left column stays on the alerts page while an official alert is active
      if (c === columns[0] && alerts.items.length) {
        showPage(c, 0);
        continue;
      }
      showPage(c, Math.floor((sec + c.offset) / PANELS.rotateSeconds) % c.pages.length);
    }
  }

  // ── event pop-up
  const KIND_COLOR = { sunrise: '#ffc773', quake: '#ff8a7a', alert: '#ffb46e', launch: '#ffd98f', iss: '#ffd98f', aurora: '#5dffa0', hourly: '#74dcff', look: '#74dcff' };
  function showToast(item) {
    const el = els.toast;
    el.style.setProperty('--tc', KIND_COLOR[item.kind] || '#74dcff');
    let html = `<div class="tl">${esc(item.label)}</div><div class="tt">${esc(item.title)}</div>`;
    if (item.stats) html += `<div class="stats">${item.stats.map(([v, k]) => `<span><b>${esc(v)}</b>${esc(k)}</span>`).join('')}</div>`;
    if (item.sub) html += `<div class="ts">${esc(item.sub)}</div>`;
    html += `<div class="progress"><i style="animation-duration:${item.seconds || 20}s"></i></div>`;
    el.innerHTML = html;
    el.classList.add('on');
  }
  function hideToast() {
    els.toast.classList.remove('on');
  }

  let quakes = [];
  let events = [];
  let alerts = { items: [], spaceWeather: null };
  let viewers = [];
  let precipTime = null;
  let satStats = null;
  let launches = [];
  let people = null;
  let co2 = null;
  let popCells = null;
  let daylightShare = null;
  let auroraInfo = null;
  let climate = null;
  let extremes = null;
  let sun = { x: 1, y: 0, z: 0 };

  const fmts = CLOCKS.map(([name, tz, lat, lon]) => {
    try {
      return { name, lat, lon, f: new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) };
    } catch {
      return null;
    }
  }).filter(Boolean);

  function renderUtc(now) {
    const d = new Date(now);
    els.utcTime.innerHTML = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}<span class="sec">:${pad2(d.getUTCSeconds())}</span><span class="z">UTC</span>`;
  }

  function renderClocks(now) {
    const d = new Date(now);
    els.utcDate.textContent = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · UNIVERSAL TIME`;
    els.clocks.innerHTML =
      `<div class="h">WORLD CLOCKS<span class="faint small"><span class="sun day"></span> day &nbsp;<span class="sun night"></span> night</span></div>` +
      fmts
        .map(({ name, lat, lon, f }) => {
          const day = sunDot(lat, lon, sun) > -0.0145; // sun above ~-0.83°
          return `<div class="row clock"><span class="sun ${day ? 'day' : 'night'}"></span><span class="city">${esc(name)}</span><span class="num">${f.format(d)}</span></div>`;
        })
        .join('');
  }

  // Moon phase icon: lit limb + terminator ellipse
  function moonIcon(illum, waxing) {
    const r = 10, cx = 12, top = 2, bottom = 22;
    const rx = Math.abs(2 * illum - 1) * r;
    const litRight = waxing;
    const outer = litRight ? 1 : 0;
    const term = (illum > 0.5) === litRight ? 1 : 0;
    return (
      `<svg class="moonicon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="${r}" fill="#1b2336" stroke="rgba(200,214,255,0.35)" stroke-width="0.6"/>` +
      `<path d="M${cx} ${top} A${r} ${r} 0 0 ${outer} ${cx} ${bottom} A${rx.toFixed(2)} ${r} 0 0 ${term} ${cx} ${top}Z" fill="#e9ecf2"/></svg>`
    );
  }
  const fmtLL = (lat, lon) =>
    `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;

  function kpRow() {
    const sw = alerts.spaceWeather;
    if (!sw) return '';
    const kp = Number(sw.kp);
    let bars = '';
    for (let i = 1; i <= 9; i++) bars += `<i class="${kp >= i - 0.5 ? 'on' : ''}${i >= 5 ? ' storm' : ''}"></i>`;
    return `<div class="row"><span class="dim">Magnetic storms</span><span class="kpbar">${bars}</span><span class="grow"></span><span>${kpLabel(kp)}</span></div>`;
  }
  // "over the Pacific Ocean" -> "Pacific Ocean"; "near Lima, Peru" stays
  const shortPlace = (lat, lon) => describePlace(lat, lon).replace(/^over (the )?/, '').replace(/^./, (c) => c.toUpperCase());
  let skyKey = '';
  function renderSky(sub, moon) {
    if (!sub || !moon || !moon.moonPhase) return;
    const phase = moon.moonPhase.replace('Waning', 'waning').replace('Waxing', 'waxing').replace('Gibbous', 'gibbous').replace('Crescent', 'crescent').replace('Quarter', 'quarter').replace('Moon', 'moon');
    const html =
      `<div class="h">SUN, MOON &amp; SPACE WEATHER</div>` +
      `<div class="row wrap"><span class="sun day"></span><span><span class="dim">Sun overhead:</span> ${esc(shortPlace(sub.lat, sub.lon))}</span></div>` +
      `<div class="row">${moonIcon(moon.moonIllum, moon.moonPhase.startsWith('Wax') || moon.moonPhase === 'First Quarter')}<span>Moon: ${esc(phase)}</span><span class="grow"></span><span class="num">${Math.round(moon.moonIllum * 100)}% lit</span></div>` +
      `<div class="row wrap small"><span class="dim">Moon overhead: ${esc(shortPlace(moon.moonLat, moon.moonLon))}</span></div>` +
      kpRow() +
      (auroraInfo && auroraInfo.forecast ? `<div class="row"><i class="dot" style="background:#5dffa0"></i><span class="dim">Chance to see auroras</span><span class="grow"></span><span class="num">up to ${auroraInfo.max}%</span></div>` : '');
    if (html !== skyKey) {
      skyKey = html;
      els.sky.innerHTML = html;
    }
  }

  function renderQuakes(now) {
    const strongest = quakes.reduce((m, q) => (q.mag > (m?.mag ?? -1) ? q : m), null);
    const magClass = (m) => (m >= 6 ? 'm6' : m >= 4 ? 'm4' : '');
    const row = (q) =>
      `<div class="row"><span class="mag ${magClass(q.mag)}">${q.mag.toFixed(1)}</span><span class="grow">${esc(q.place)}</span><span class="when">${ago(q.time, now)}</span></div>`;
    els.quakes.innerHTML =
      `<div class="h">EARTHQUAKES · LAST 24 HOURS<span class="n">${quakes.length}</span></div>` +
      `<div class="note faint" style="margin:0 0 0.2rem">Magnitude · where · when (2.5 and up)</div>` +
      (quakes.length ? quakes.slice(0, 3).map(row).join('') : '<div class="row dim">No earthquakes of magnitude 2.5 or more reported</div>') +
      (strongest ? `<div class="note">Strongest: magnitude <span class="num">${strongest.mag.toFixed(1)}</span> · ${esc(strongest.place)}</div>` : '');
  }

  function renderEvents() {
    const counts = {};
    for (const e of events) counts[e.category] = (counts[e.category] || 0) + 1;
    const countLine = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => {
        const l = CATEGORY_LABEL[c] || [c, c];
        return `<span><i class="dot" style="background:${eventColorCss(c)}"></i>${n} ${l[n === 1 ? 0 : 1]}</span>`;
      })
      .join('');
    const nice = (e) => (e.category === 'seaLakeIce' && /^iceberg/i.test(e.title) ? `${e.title} · giant Antarctic iceberg` : e.title);
    // non-wildfire events first (wildfires are numerous)
    const list = [...events.filter((e) => e.category !== 'wildfires'), ...events.filter((e) => e.category === 'wildfires')].slice(0, 2);
    els.events.innerHTML =
      `<div class="h">NATURAL EVENTS · ACTIVE NOW<span class="n">${events.length}</span></div>` +
      (countLine ? `<div class="counts">${countLine}</div>` : '') +
      list.map((e) => `<div class="row"><i class="dot" style="background:${eventColorCss(e.category)}"></i><span class="grow">${esc(nice(e))}</span></div>`).join('') +
      `<div class="note faint">Tracked by NASA from satellite and agency reports</div>`;
  }

  const ALERT_SOURCE = { GDACS: 'DISASTER ALERT (GDACS)', 'NOAA SWPC': 'SPACE WEATHER (NOAA)' };
  const ALERT_LEVEL = {
    Orange: 'ORANGE · SERIOUS IMPACT POSSIBLE',
    Red: 'RED · SEVERE IMPACT LIKELY',
    WATCH: 'WATCH · MAY HAPPEN',
    WARNING: 'WARNING · EXPECTED SOON',
    'EXTENDED WARNING': 'WARNING · EXPECTED SOON',
    ALERT: 'ALERT · HAPPENING NOW',
  };
  function renderAlerts(now) {
    const rows = alerts.items
      .slice(0, 2)
      .map((a) => {
        const red = /red|warning|alert/i.test(a.level) && !/watch/i.test(a.level);
        const lvl = ALERT_LEVEL[a.level] || String(a.level).toUpperCase();
        return `<div class="alert ${red ? 'red' : ''}"><div class="src">${esc(ALERT_SOURCE[a.source] || a.source)} · ${esc(lvl)} · ${ago(a.time, now)}</div><div class="txt">${esc(a.text)}</div></div>`;
      })
      .join('');
    els.alerts.innerHTML =
      `<div class="h">OFFICIAL ALERTS<span class="n">${alerts.items.length}</span></div>` +
      (rows || '<div class="row dim">No major disaster or space-weather alerts right now</div>') +
      `<div class="note faint">Sources: GDACS (UN &amp; EU disaster alerts) and NOAA (US space weather), shown word for word</div>` +
      `<div class="disclaimer">${esc(DISCLAIMER)}</div>`;
  }

  // ── viewers
  function renderViewers() {
    if (!VIEWERS.enabled) {
      els.viewers.innerHTML = '';
      return;
    }
    const names = viewers.slice(0, 3).map((v) => esc(v.name)).join(' · ');
    els.viewers.innerHTML =
      `<div class="h">VIEWERS ON THE MAP<span class="n">${viewers.length}</span></div>` +
      (names ? `<div class="row"><span class="grow">${names}</span></div>` : '') +
      `<div class="cta">Write <b>${esc(VIEWERS.command)}</b> and your city in the chat to light it up on the globe</div>`;
  }

  // ── world now: population estimate, births/deaths today, CO2, daylight share
  const YEAR = 365.2425 * 86400000;
  const fmtInt = (n) => Math.floor(n).toLocaleString('en-US');
  function renderWorld(now) {
    const pop = POPULATION.atReference + ((now - POPULATION.reference) / YEAR) * (POPULATION.birthsPerYear - POPULATION.deathsPerYear);
    const midnight = Math.floor(now / 86400000) * 86400000;
    const births = ((now - midnight) / YEAR) * POPULATION.birthsPerYear;
    const deaths = ((now - midnight) / YEAR) * POPULATION.deathsPerYear;
    let html =
      `<div class="h">THE WORLD RIGHT NOW</div>` +
      `<div class="big">${fmtInt(pop)}</div><div class="sub">PEOPLE ON EARTH (ESTIMATE)</div>` +
      `<div class="kv" style="margin-top:0.35rem"><span class="dim">Babies born today</span><span class="num">${fmtInt(births)}</span></div>` +
      `<div class="kv"><span class="dim">Deaths today</span><span class="num">${fmtInt(deaths)}</span></div>`;
    if (daylightShare != null) html += `<div class="kv"><span class="dim">People in daylight now</span><span class="num">${Math.round(daylightShare * 100)}%</span></div>`;
    if (co2) {
      const diff = co2.yearAgo ? co2.ppm - co2.yearAgo : null;
      html += `<div class="kv"><span class="dim">CO₂ in the air</span><span class="num">${co2.ppm.toFixed(1)} ppm</span></div>`;
      if (diff != null) html += `<div class="kv"><span class="dim">CO₂ change in one year</span><span class="num ${diff >= 0 ? 'up' : 'dn'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)} ppm</span></div>`;
    }
    html += `<div class="note faint">Estimates from UN figures · "today" starts at 00:00 universal time · CO₂ measured in Hawaii (ppm = parts per million)</div>`;
    els.world.innerHTML = html;
  }
  function computeDaylight() {
    if (!popCells) return;
    let lit = 0, total = 0;
    for (const [lat, lon, p] of popCells) {
      total += p;
      if (sunDot(lat, lon, sun) > -0.0145) lit += p;
    }
    daylightShare = total ? lit / total : null;
  }

  // ── in orbit
  function renderOrbit() {
    if (!satStats) return;
    const top = satStats.networks.slice(0, 5);
    const max = top[0]?.count || 1;
    const rows = top
      .map((n) => `<div class="netrow"><span>${esc(n.name)}</span><span class="bar"><i style="width:${Math.max(2, (n.count / max) * 100).toFixed(1)}%"></i></span><span class="num">${n.count.toLocaleString('en-US')}</span></div>`)
      .join('');
    const o = satStats.orbits;
    els.orbit.innerHTML =
      `<div class="h">WORKING SATELLITES<span class="n">${satStats.total.toLocaleString('en-US')}</span></div>` +
      `<div class="note faint" style="margin:0 0 0.2rem">Biggest fleets · 1 dot on the globe = 1 satellite</div>` +
      rows +
      `<div class="netrow faint"><span>all others</span><span></span><span class="num">${(satStats.total - top.reduce((s2, n) => s2 + n.count, 0)).toLocaleString('en-US')}</span></div>` +
      `<div class="orbits"><span><b>${o.LEO.toLocaleString('en-US')}</b>LOW ORBIT<em>below 2,000 km</em></span><span><b>${o.MEO}</b>MIDDLE<em>GPS &amp; navigation</em></span><span><b>${o.GEO}</b>FIXED<em>36,000 km, over one spot</em></span><span><b>${o.HEO}</b>OVAL<em>stretched orbits</em></span></div>`;
  }

  // ── spaceflight
  function countdown(ms) {
    let s2 = Math.abs(Math.floor(ms / 1000));
    const d = Math.floor(s2 / 86400); s2 -= d * 86400;
    const h = Math.floor(s2 / 3600); s2 -= h * 3600;
    const m = Math.floor(s2 / 60); s2 -= m * 60;
    return `${d ? d + 'd ' : ''}${pad2(h)}:${pad2(m)}:${pad2(s2)}`;
  }
  const STATUS = {
    Go: ['CONFIRMED', 'lit'],
    TBC: ['DATE NOT FINAL', 'shadow'],
    TBD: ['DATE NOT SET', 'shadow'],
    Hold: ['ON HOLD', 'shadow'],
    'In Flight': ['IN FLIGHT', 'lit'],
  };
  function renderSpaceflight(now) {
    const next = launches.find((l) => Date.parse(l.net) > now - 30 * 60000);
    let html = '';
    if (next) {
      const t = Date.parse(next.net);
      const approx = next.precision && !/SEC|MIN/i.test(next.precision);
      const [statusText, statusClass] = STATUS[next.status] || [String(next.status || 'UNKNOWN').toUpperCase(), 'shadow'];
      const [rocket, mission] = String(next.name).split(' | ');
      const what = mission && !/unknown/i.test(mission) ? mission : 'undisclosed payload';
      const where = String(next.pad).replace("People's Republic of China", 'China').replace(', USA', ', United States');
      const future = t > now;
      html +=
        `<div class="h">NEXT ROCKET LAUNCH<span class="tag ${statusClass}">${esc(statusText)}</span></div>` +
        `<div class="row"><span class="faint small">${future ? 'LIFTOFF IN' : 'LIFTOFF'}</span><span class="countdown">${future ? countdown(t - now) : 'SCHEDULED NOW'}</span>${approx ? '<span class="faint small">approx.</span>' : ''}</div>` +
        `<div class="launch-text">${esc(rocket)} rocket · ${esc(what)}</div>` +
        `<div class="launch-text dim small">from ${esc(where)}</div>`;
    } else html += '<div class="h">NEXT ROCKET LAUNCH</div><div class="row dim">No launch scheduled yet</div>';
    if (people) html += `<div class="note">👩‍🚀 ${people.length} people are in space right now</div>`;
    els.spaceflight.innerHTML = html;
  }

  // ── weather & climate
  const ordinal = (n) => (n === 1 ? '' : `${n}${n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : n % 10 === 1 && n % 100 !== 11 ? 'st' : 'th'} `);
  const fmtC = (t) => `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(Math.round(t))} °C`;
  function renderClimate(now) {
    let html = `<div class="h">WEATHER &amp; CLIMATE</div>`;
    if (climate) {
      const d = new Date(climate.date + 'T12:00:00Z');
      const day = `${d.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()]}`;
      const a = climate.anomaly;
      html +=
        `<div class="sub" style="margin-top:0.1rem">EARTH'S AVERAGE TEMPERATURE · ${day.slice(0, day.indexOf(' ') + 4).toUpperCase()}</div>` +
        `<div class="row"><span class="big">${climate.temp.toFixed(2)} °C</span><span class="grow"></span><span class="num ${a >= 0 ? 'up' : 'dn'}">${a >= 0 ? '+' : '−'}${Math.abs(a).toFixed(2)} °C</span></div>` +
        `<div class="kv"><span class="dim small">vs the 1991–2020 average for this day</span></div>` +
        (climate.rank && climate.rank <= 10
          ? `<div class="note">The ${ordinal(climate.rank)}warmest ${day} since records began in ${climate.firstYear}</div>`
          : '');
    }
    if (extremes) {
      const row = (x, label, cls) =>
        x
          ? `<div class="kv" style="margin-top:0.35rem"><span class="dim">${label}</span><span class="num ${cls}">${fmtC(x.temp)}</span></div>` +
            `<div class="row small"><span class="grow">${esc(stationPlace(x.name, x.country))}</span><span class="when">${ago(Date.parse(x.time), now)}</span></div>`
          : '';
      html +=
        `<div style="margin-top:0.5rem;padding-top:0.35rem;border-top:1px solid var(--accent-line)"></div>` +
        row(extremes.hottest, 'Hottest place reporting now', 'hot') +
        row(extremes.coldest, 'Coldest place reporting now', 'cold');
    }
    html += `<div class="note faint">Global average: Copernicus, 2 days delay · Hottest/coldest: among ${extremes ? extremes.stations.toLocaleString('en-US') : '~5,000'} weather stations reporting in the last 2 h (NOAA)</div>`;
    els.climate.innerHTML = html;
  }

  function renderLegend() {
    const t = (iso) => {
      const d = new Date(iso);
      return isNaN(d) ? '' : `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
    };
    els.legend.innerHTML =
      `<span><i class="sw rain"></i>Rain light → heavy</span>` +
      `<span><i class="sw" style="background:#f4f8ff;box-shadow:0 0 0.3rem #fff"></i>Snow</span>` +
      (precipTime ? `<span class="faint">(measured ${t(precipTime)})</span>` : '') +
      `<span><i class="dot" style="background:#5dffa0"></i>Aurora</span>` +
      `<span><i class="dot" style="background:#ffd98f"></i>Space station · viewers</span>` +
      `<span><i class="dot" style="background:#ff8a7a"></i>Earthquakes</span>` +
      `<span><i class="dot" style="background:#ff8c38"></i>Natural events</span>` +
      `<span><i class="dot" style="background:#b4d8ff"></i>Satellites</span>` +
      `<span><i class="sw" style="background:rgba(116,220,255,0.45);height:0.1rem"></i>Star patterns</span>`;
  }

  let lastIss = '';
  function renderIss(p, sunV) {
    let html = '';
    if (p) {
      const r = p.length();
      const lat = (Math.asin(p.y / r) * 180) / Math.PI;
      const lon = (Math.atan2(-p.z, p.x) * 180) / Math.PI;
      const alt = Math.round((r - 1) * 6371);
      const s = p.x * sunV.x + p.y * sunV.y + p.z * sunV.z;
      const lit = !(s < 0 && r * r - s * s < 1); // outside Earth's shadow cylinder
      html =
        `<div class="row"><span class="isslabel">SPACE STATION (ISS)</span><span class="grow"></span><span class="tag ${lit ? 'lit' : 'shadow'}">${lit ? 'IN DAYLIGHT' : 'IN DARKNESS'}</span></div>` +
        `<div class="row"><span class="grow place">${esc(describePlace(lat, lon).replace(/^./, (c) => c.toUpperCase()))}</span><span class="num dim">${alt} km up</span></div>`;
    }
    if (html !== lastIss) {
      lastIss = html;
      els.iss.innerHTML = html;
    }
  }

  renderLegend();
  let lastMinute = -1;
  let lastSecond = -1;
  return {
    setQuakes(q) { quakes = q; renderQuakes(Date.now()); },
    setEvents(e) { events = e; renderEvents(); },
    setAlerts(a) { alerts = { items: a.items || [], spaceWeather: a.spaceWeather || null }; renderAlerts(Date.now()); skyKey = ''; },
    setViewers(v) { viewers = v; renderViewers(); },
    setSatStats(st) { satStats = st; renderOrbit(); },
    setSpaceflight(d) { launches = d.launches || []; people = d.people || null; renderSpaceflight(Date.now()); },
    setCo2(d) { co2 = d; renderWorld(Date.now()); },
    setPopCells(c) { popCells = c; computeDaylight(); renderWorld(Date.now()); },
    setAurora(a) { auroraInfo = a; skyKey = ''; },
    setClimate(c) { climate = c; renderClimate(Date.now()); },
    setExtremes(e) { extremes = e; renderClimate(Date.now()); },
    setPrecipTime(t) { precipTime = t; renderLegend(); },
    setSky: renderSky,
    setIss: renderIss,
    showToast,
    hideToast,
    /** call once per second with the current sun direction (Earth frame) */
    tick(now, sunV) {
      sun = sunV;
      const s = Math.floor(now / 1000);
      if (s !== lastSecond) {
        lastSecond = s;
        renderUtc(now);
        renderWorld(now);
        renderSpaceflight(now);
        rotatePages(now);
      }
      const m = Math.floor(now / 60000);
      if (m === lastMinute) return;
      lastMinute = m;
      renderClocks(now);
      renderQuakes(now);
      renderAlerts(now);
      computeDaylight();
      renderViewers();
      if (climate || extremes) renderClimate(now);
    },
  };
}
