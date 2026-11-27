import { CLOCKS, DISCLAIMER, VIEWERS } from './config.js';
import { eventColorCss } from './layers/markers.js';

// Quiet text panels around the globe. DOM is touched only when data changes or
// once a minute (relative times, world clocks) — never per frame.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function ago(ms, now) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

const CATEGORY_LABEL = {
  wildfires: ['wildfire', 'wildfires'],
  volcanoes: ['volcano', 'volcanoes'],
  severeStorms: ['storm', 'storms'],
  seaLakeIce: ['ice event', 'ice events'],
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
  if (kp >= 4) return 'active';
  return 'quiet';
}

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const els = {
    clocks: $('clocks'),
    quakes: $('quakes'),
    events: $('events'),
    alerts: $('alerts'),
    space: $('space'),
    iss: $('iss'),
    viewers: $('viewers'),
  };
  let quakes = [];
  let events = [];
  let alerts = { items: [], spaceWeather: null };
  let viewers = [];

  // world clocks: one formatter per city, created once
  const fmts = CLOCKS.map(([name, tz]) => {
    try {
      return [name, new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })];
    } catch {
      return null;
    }
  }).filter(Boolean);

  function renderClocks(now) {
    const d = new Date(now);
    els.clocks.innerHTML = fmts
      .map(([name, f]) => `<div class="row"><span class="k">${esc(name)}</span><span class="v">${f.format(d)}</span></div>`)
      .join('');
  }

  function renderQuakes(now) {
    const strongest = quakes.reduce((m, q) => (q.mag > (m?.mag ?? -1) ? q : m), null);
    const rows = quakes
      .slice(0, 5)
      .map(
        (q) =>
          `<div class="row"><span class="mag">M ${q.mag.toFixed(1)}</span><span class="place">${esc(q.place)}</span><span class="when">${ago(q.time, now)}</span></div>`,
      )
      .join('');
    els.quakes.innerHTML =
      `<div class="h">EARTHQUAKES · PAST 24 H <span class="n">${quakes.length}</span></div>` +
      (rows || '<div class="row dim">No M2.5+ earthquakes reported</div>') +
      (strongest ? `<div class="row dim">Strongest: M ${strongest.mag.toFixed(1)} · ${esc(strongest.place)}</div>` : '');
  }

  function renderEvents() {
    const counts = {};
    for (const e of events) counts[e.category] = (counts[e.category] || 0) + 1;
    const countLine = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => {
        const l = CATEGORY_LABEL[c] || [c, c];
        return `<span class="dot" style="background:${eventColorCss(c)}"></span>${n} ${l[n === 1 ? 0 : 1]}`;
      })
      .join('<span class="sep"> · </span>');
    // highlight non-wildfire events first (wildfires are numerous)
    const highlight = [...events.filter((e) => e.category !== 'wildfires'), ...events.filter((e) => e.category === 'wildfires')]
      .slice(0, 4)
      .map((e) => `<div class="row"><span class="dot" style="background:${eventColorCss(e.category)}"></span><span class="place">${esc(e.title)}</span></div>`)
      .join('');
    els.events.innerHTML =
      `<div class="h">NATURAL EVENTS · OPEN <span class="n">${events.length}</span></div>` +
      (countLine ? `<div class="row counts">${countLine}</div>` : '') +
      highlight;
  }

  function renderAlerts(now) {
    const items = alerts.items.slice(0, 3);
    const rows = items
      .map(
        (a) =>
          `<div class="alert lvl-${esc(String(a.level).split(' ')[0].toLowerCase())}"><div class="src">${esc(a.source)} · ${esc(a.level)} · ${ago(a.time, now)}</div><div class="txt">${esc(a.text)}</div></div>`,
      )
      .join('');
    els.alerts.innerHTML =
      `<div class="h">OFFICIAL ALERTS</div>` +
      (rows || '<div class="row dim">No active Orange/Red GDACS or NOAA space-weather alerts</div>') +
      `<div class="disclaimer">${esc(DISCLAIMER)}</div>`;
  }

  function renderSpace() {
    const sw = alerts.spaceWeather;
    els.space.innerHTML = sw
      ? `<div class="h">SPACE WEATHER</div><div class="row"><span class="k">Planetary Kp</span><span class="v">${Number(sw.kp).toFixed(1)}</span><span class="dim"> · ${kpLabel(sw.kp)}</span></div>`
      : '';
  }

  function renderViewers() {
    if (!VIEWERS.enabled) {
      els.viewers.innerHTML = '';
      return;
    }
    const total = viewers.reduce((s, v) => s + v.n, 0);
    const top = viewers.slice(0, 4).map((v) => esc(v.name)).join(' · ');
    els.viewers.innerHTML =
      `<div class="h">VIEWERS ON THE MAP <span class="n">${viewers.length}</span></div>` +
      (total ? `<div class="row">${top}</div>` : '') +
      `<div class="dim hint">Type “${esc(VIEWERS.command)} your city” in chat to light it up</div>`;
  }

  let lastIss = '';
  function renderIss(p, sun) {
    let html = '';
    if (p) {
      const r = p.length();
      const lat = (Math.asin(p.y / r) * 180) / Math.PI;
      const lon = (Math.atan2(-p.z, p.x) * 180) / Math.PI;
      const alt = Math.round((r - 1) * 6371);
      // sunlit unless inside Earth's shadow cylinder
      const s = p.x * sun.x + p.y * sun.y + p.z * sun.z;
      const perp2 = r * r - s * s;
      const lit = !(s < 0 && perp2 < 1);
      const fmt = (v, pos, neg) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? pos : neg}`;
      html =
        `<div class="h">INTERNATIONAL SPACE STATION</div>` +
        `<div class="row"><span class="v">${fmt(lat, 'N', 'S')}  ${fmt(lon, 'E', 'W')}</span>` +
        `<span class="dim"> · ${alt} km · ${lit ? 'in sunlight' : 'in Earth’s shadow'}</span></div>`;
    }
    if (html !== lastIss) {
      lastIss = html;
      els.iss.innerHTML = html;
    }
  }

  let lastMinute = -1;
  return {
    /** once per second */
    setIss: renderIss,
    setQuakes(q) { quakes = q; renderQuakes(Date.now()); },
    setEvents(e) { events = e; renderEvents(); },
    setAlerts(a) { alerts = { items: a.items || [], spaceWeather: a.spaceWeather || null }; renderAlerts(Date.now()); renderSpace(); },
    setViewers(v) { viewers = v; renderViewers(); },
    /** call often; work happens once a minute */
    tick(now) {
      const m = Math.floor(now / 60000);
      if (m === lastMinute) return;
      lastMinute = m;
      renderClocks(now);
      renderQuakes(now);
      renderAlerts(now);
      renderViewers();
    },
  };
}
