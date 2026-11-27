import { CLOCKS, DISCLAIMER, VIEWERS } from './config.js';
import { eventColorCss } from './layers/markers.js';
import { sunDot } from './astro.js';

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
  volcanoes: ['volcano', 'volcanoes'],
  severeStorms: ['storm', 'storms'],
  seaLakeIce: ['iceberg/ice', 'iceberg/ice'],
  floods: ['flood', 'floods'],
  dustHaze: ['dust/haze', 'dust/haze'],
  landslides: ['landslide', 'landslides'],
  snow: ['snow event', 'snow events'],
  drought: ['drought', 'droughts'],
};

function kpLabel(kp) {
  if (kp >= 9) return 'G5 extreme storm';
  if (kp >= 8) return 'G4 severe storm';
  if (kp >= 7) return 'G3 strong storm';
  if (kp >= 6) return 'G2 moderate storm';
  if (kp >= 5) return 'G1 minor storm';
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
    clocks: $('clockbar'),
    sky: $('sky'),
    quakes: $('quakes'),
    events: $('events'),
    alerts: $('alerts'),
    iss: $('iss'),
    status: $('status'),
    legend: $('legend'),
  };
  buildRing($('ring'));

  let quakes = [];
  let events = [];
  let alerts = { items: [], spaceWeather: null };
  let viewers = [];
  let precipTime = null;
  let cloudInfo = null;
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
    els.utcDate.textContent = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    els.clocks.innerHTML = fmts
      .map(({ name, lat, lon, f }) => {
        const day = sunDot(lat, lon, sun) > -0.0145; // sun above ~-0.83°
        return `<span class="ck"><span class="sun ${day ? 'day' : 'night'}"></span><span class="city">${esc(name)}</span><span class="num">${f.format(d)}</span></span>`;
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

  let skyKey = '';
  function renderSky(sub, moon) {
    if (!sub || !moon || !moon.moonPhase) return;
    const html =
      `<div class="h">SUN &amp; MOON</div>` +
      `<div class="row"><span class="sun day"></span><span class="dim">Sun overhead</span><span class="grow"></span><span class="num">${fmtLL(sub.lat, sub.lon)}</span></div>` +
      `<div class="row">${moonIcon(moon.moonIllum, moon.moonPhase.startsWith('Wax') || moon.moonPhase === 'First Quarter')}<span>${esc(moon.moonPhase)}</span><span class="grow"></span><span class="num">${Math.round(moon.moonIllum * 100)}% lit</span></div>` +
      `<div class="row"><span class="dim small">Moon overhead</span><span class="grow"></span><span class="num dim small">${fmtLL(moon.moonLat, moon.moonLon)}</span></div>`;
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
      `<div class="h">EARTHQUAKES · 24 H<span class="n">${quakes.length}</span></div>` +
      (quakes.length ? quakes.slice(0, 4).map(row).join('') : '<div class="row dim">No M2.5+ earthquakes reported</div>') +
      (strongest ? `<div class="note">Strongest today: <span class="num">M${strongest.mag.toFixed(1)}</span> · ${esc(strongest.place)}</div>` : '');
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
    // non-wildfire events first (wildfires are numerous)
    const list = [...events.filter((e) => e.category !== 'wildfires'), ...events.filter((e) => e.category === 'wildfires')].slice(0, 3);
    els.events.innerHTML =
      `<div class="h">NATURAL EVENTS<span class="n">${events.length}</span></div>` +
      (countLine ? `<div class="counts">${countLine}</div>` : '') +
      list.map((e) => `<div class="row"><i class="dot" style="background:${eventColorCss(e.category)}"></i><span class="grow">${esc(e.title)}</span></div>`).join('');
  }

  function renderAlerts(now) {
    const rows = alerts.items
      .slice(0, 2)
      .map((a) => {
        const red = /red|warning|alert/i.test(a.level) && !/watch/i.test(a.level);
        return `<div class="alert ${red ? 'red' : ''}"><div class="src">${esc(a.source)} · ${esc(String(a.level).toUpperCase())} · ${ago(a.time, now)}</div><div class="txt">${esc(a.text)}</div></div>`;
      })
      .join('');
    els.alerts.innerHTML =
      `<div class="h">OFFICIAL ALERTS<span class="n">${alerts.items.length}</span></div>` +
      (rows || '<div class="row dim">No active GDACS Orange/Red or NOAA space-weather alerts</div>') +
      `<div class="disclaimer">${esc(DISCLAIMER)}</div>`;
  }

  function renderStatus() {
    const sw = alerts.spaceWeather;
    let html = '';
    if (sw) {
      const kp = Number(sw.kp);
      let bars = '';
      for (let i = 1; i <= 9; i++) bars += `<i class="${kp >= i - 0.5 ? 'on' : ''}${i >= 5 ? ' storm' : ''}"></i>`;
      html += `<div class="h">SPACE WEATHER</div><div class="row"><span class="dim">Kp index</span><span class="num">${kp.toFixed(1)}</span><span class="kpbar">${bars}</span><span class="grow dim small">${kpLabel(kp)}</span></div>`;
    }
    if (VIEWERS.enabled) {
      const names = viewers.slice(0, 3).map((v) => esc(v.name)).join(' · ');
      html +=
        `<div class="h" style="margin-top:0.7rem">VIEWERS ON THE MAP<span class="n">${viewers.length}</span></div>` +
        (names ? `<div class="row"><span class="grow">${names}</span></div>` : '') +
        `<div class="cta">Type <b>${esc(VIEWERS.command)} your city</b> in chat to light it up</div>`;
    }
    els.status.innerHTML = html;
  }

  function renderLegend() {
    const t = (iso) => {
      const d = new Date(iso);
      return isNaN(d) ? '' : `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
    };
    els.legend.innerHTML =
      `<span><i class="sw rain"></i>Rain light → heavy</span>` +
      `<span><i class="sw" style="background:#f4f8ff;box-shadow:0 0 0.3rem #fff"></i>Snow</span>` +
      (precipTime ? `<span class="faint">(rain &amp; snow as of ${t(precipTime)})</span>` : '') +
      `<span><i class="sw" style="background:rgba(235,240,250,0.55)"></i>Clouds${cloudInfo?.satTime ? ' · satellites ' + t(cloudInfo.satTime) : ''}</span>` +
      `<span><i class="dot" style="background:#ffd98f"></i>ISS &amp; viewers</span>` +
      `<span><i class="dot" style="background:#ff8a7a"></i>Earthquakes</span>` +
      `<span><i class="dot" style="background:#ff8c38"></i>Wildfires &amp; events</span>` +
      `<span><i class="dot" style="background:#b4d8ff"></i>Satellites</span>`;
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
      const fmt = (v, pos, neg) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? pos : neg}`;
      html =
        `<div class="h">SPACE STATION · ISS<span class="tag ${lit ? 'lit' : 'shadow'}">${lit ? 'SUNLIT' : 'IN SHADOW'}</span></div>` +
        `<div class="row"><span class="coords">${fmt(lat, 'N', 'S')} ${fmt(lon, 'E', 'W')}</span><span class="grow"></span><span class="num dim">${alt} km · 27,600 km/h</span></div>`;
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
    setAlerts(a) { alerts = { items: a.items || [], spaceWeather: a.spaceWeather || null }; renderAlerts(Date.now()); renderStatus(); },
    setViewers(v) { viewers = v; renderStatus(); },
    setPrecipTime(t) { precipTime = t; renderLegend(); },
    setCloudInfo(c) { cloudInfo = c; renderLegend(); },
    setSky: renderSky,
    setIss: renderIss,
    /** call once per second with the current sun direction (Earth frame) */
    tick(now, sunV) {
      sun = sunV;
      const s = Math.floor(now / 1000);
      if (s !== lastSecond) {
        lastSecond = s;
        renderUtc(now);
      }
      const m = Math.floor(now / 60000);
      if (m === lastMinute) return;
      lastMinute = m;
      renderClocks(now);
      renderQuakes(now);
      renderAlerts(now);
    },
  };
}
