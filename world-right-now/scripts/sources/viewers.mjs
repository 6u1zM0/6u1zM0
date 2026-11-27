// Viewer lights: "!here <city>" in YouTube live chat puts a soft light on that
// city's centre. Only cities from the gazetteer are accepted, no usernames are
// stored or shown (authors are kept as salted hashes for rate limiting only).
//
// Needs a YouTube Data API key and the channel (handle or id) in
// stream-settings.json (see stream-settings.example.json). The current live
// stream is found automatically. Without settings this source only expires old
// lights; `npm run viewer -- <city>` adds lights by hand.
//
// Moderators / the channel owner can type in chat:
//   !hide <city>      remove a city and block it
//   !viewers off|on   pause / resume the feature
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { SOURCES, VIEWERS } from '../../src/config.js';
import { abs, fetchJson, writeAtomic } from '../lib.mjs';
import { findCity } from './gazetteer.mjs';
import { loadSettings } from '../settings.mjs';

const cfg = SOURCES.viewers;
const API = 'https://www.googleapis.com/youtube/v3';

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(abs(file), 'utf8'));
  } catch {
    return fallback;
  }
}

export async function loadState() {
  const st = await readJson(cfg.stateFile, null);
  return st || { salt: randomBytes(16).toString('hex'), paused: false, liveChatId: null, pageToken: null, users: {}, placements: [] };
}
export const saveState = (st) => writeAtomic(cfg.stateFile, JSON.stringify(st));

export async function loadModeration() {
  const m = await readJson(cfg.moderationFile, {});
  return { blockedCities: m.blockedCities || [], blockedUserHashes: m.blockedUserHashes || [] };
}

const cityKey = (c) => `${c.name}|${c.cc}`;

/** Try to place a viewer. Returns the city or null. */
export function place(st, mod, text, userHash, now) {
  if (st.paused || !VIEWERS.enabled) return null;
  if (userHash && mod.blockedUserHashes.includes(userHash)) return null;
  const c = findCity(text);
  if (!c || mod.blockedCities.includes(cityKey(c))) return null;
  if (userHash) {
    const last = st.users[userHash] || 0;
    if (now - last < VIEWERS.perUserCooldownMinutes * 60000) return null;
    st.users[userHash] = now;
  }
  st.placements.push({ key: cityKey(c), lat: c.lat, lon: c.lon, time: now });
  return c;
}

/** Expire, aggregate per city and write the public file. */
export async function publish(st, mod, now) {
  const cutoff = now - VIEWERS.showHours * 3600000;
  st.placements = st.placements.filter((p) => p.time >= cutoff && !mod.blockedCities.includes(p.key));
  for (const [u, t] of Object.entries(st.users)) if (t < cutoff) delete st.users[u];
  const agg = new Map();
  for (const p of st.placements) {
    const a = agg.get(p.key) || { name: p.key.split('|')[0], cc: p.key.split('|')[1], lat: p.lat, lon: p.lon, n: 0, last: 0 };
    a.n++;
    a.last = Math.max(a.last, p.time);
    agg.set(p.key, a);
  }
  const viewers = st.paused || !VIEWERS.enabled ? [] : [...agg.values()].sort((a, b) => b.last - a.last);
  await writeAtomic(cfg.localFile, JSON.stringify({ updated: now, viewers }));
  return viewers.length;
}

/** channel handle or id -> { channelId, uploads playlist id } (1 unit, cached in state) */
export async function resolveChannel(key, channel) {
  const q = /^UC[\w-]{20,}$/.test(channel) ? `id=${channel}` : `forHandle=${encodeURIComponent(channel.startsWith('@') ? channel : '@' + channel)}`;
  const r = await fetchJson(`${API}/channels?part=contentDetails,snippet&${q}&key=${key}`);
  const c = r.items?.[0];
  if (!c) throw new Error(`channel ${channel} not found`);
  return { channelId: c.id, title: c.snippet?.title || '', uploads: c.contentDetails?.relatedPlaylists?.uploads || null };
}

/** the channel's current live video and its chat id (about 2 units; search fallback 100 units) */
export async function findLive(key, ch, allowSearch) {
  let ids = [];
  if (ch.uploads) {
    const pl = await fetchJson(`${API}/playlistItems?part=contentDetails&maxResults=10&playlistId=${ch.uploads}&key=${key}`);
    ids = (pl.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  }
  const check = async (list) => {
    if (!list.length) return null;
    const v = await fetchJson(`${API}/videos?part=liveStreamingDetails,snippet&id=${list.join(',')}&key=${key}`);
    const live = (v.items || []).find((x) => x.liveStreamingDetails?.activeLiveChatId && !x.liveStreamingDetails?.actualEndTime);
    return live ? { videoId: live.id, liveChatId: live.liveStreamingDetails.activeLiveChatId, title: live.snippet?.title || '' } : null;
  };
  let found = await check(ids);
  if (!found && allowSearch) {
    const s = await fetchJson(`${API}/search?part=id&channelId=${ch.channelId}&eventType=live&type=video&maxResults=3&key=${key}`);
    found = await check((s.items || []).map((i) => i.id?.videoId).filter(Boolean));
  }
  return found;
}

async function pollChat(st, mod, now) {
  const cfgYt = await loadSettings();
  const key = cfgYt.youtubeApiKey;
  if (!key || /PASTE/.test(key)) return 'chat not configured (stream-settings.json)';
  if (!st.liveChatId) {
    // look for the live stream at most every 5 minutes; the expensive search at most every 30
    if (now - (st.lastLookup || 0) < 5 * 60000) return 'waiting for a live stream';
    st.lastLookup = now;
    if (cfgYt.youtubeVideoId) {
      const v = await fetchJson(`${API}/videos?part=liveStreamingDetails&id=${encodeURIComponent(cfgYt.youtubeVideoId)}&key=${key}`);
      st.liveChatId = v.items?.[0]?.liveStreamingDetails?.activeLiveChatId || null;
      st.videoId = cfgYt.youtubeVideoId;
    } else {
      if (!cfgYt.youtubeChannel) return 'no youtubeChannel in stream-settings.json';
      if (!st.channel || st.channel.query !== cfgYt.youtubeChannel) st.channel = { query: cfgYt.youtubeChannel, ...(await resolveChannel(key, cfgYt.youtubeChannel)) };
      const allowSearch = now - (st.lastSearch || 0) > 30 * 60000;
      if (allowSearch) st.lastSearch = now;
      const live = await findLive(key, st.channel, allowSearch);
      st.liveChatId = live?.liveChatId || null;
      st.videoId = live?.videoId || null;
    }
    st.pageToken = null;
    if (!st.liveChatId) return 'no live stream with chat found yet';
  }
  let url = `${API}/liveChat/messages?part=snippet,authorDetails&maxResults=2000&liveChatId=${st.liveChatId}&key=${key}`;
  if (st.pageToken) url += `&pageToken=${st.pageToken}`;
  let r;
  try {
    r = await fetchJson(url);
  } catch (err) {
    if (/HTTP 40[34]/.test(err.message)) {
      st.liveChatId = null; // chat ended or stream restarted: look it up again
      st.lastLookup = 0;
    }
    throw err;
  }
  const first = !st.pageToken; // don't replay the backlog on the very first poll
  st.pageToken = r.nextPageToken || st.pageToken;
  let placed = 0;
  if (first) return 'connected to live chat';
  const cmd = VIEWERS.command.toLowerCase();
  for (const m of r.items || []) {
    const text = String(m.snippet?.displayMessage || '').trim();
    const lower = text.toLowerCase();
    const a = m.authorDetails || {};
    const userHash = createHash('sha256').update(st.salt + (a.channelId || '')).digest('hex').slice(0, 20);
    const isMod = a.isChatModerator || a.isChatOwner;
    if (isMod && lower.startsWith('!hide ')) {
      const c = findCity(text.slice(6));
      if (c && !mod.blockedCities.includes(cityKey(c))) {
        mod.blockedCities.push(cityKey(c));
        await writeAtomic(cfg.moderationFile, JSON.stringify(mod, null, 2));
      }
    } else if (isMod && lower === '!viewers off') st.paused = true;
    else if (isMod && lower === '!viewers on') st.paused = false;
    else if (lower.startsWith(cmd + ' ')) {
      if (place(st, mod, text.slice(cmd.length + 1), userHash, now)) placed++;
    }
  }
  return `${(r.items || []).length} messages, ${placed} placed`;
}

let lastPoll = 0;
export const viewers = {
  name: 'viewers',
  file: cfg.localFile,
  everyMinutes: cfg.refreshMinutes,
  async run() {
    const now = Date.now();
    const st = await loadState();
    const mod = await loadModeration();
    let note = '';
    if (now - lastPoll >= VIEWERS.pollSeconds * 1000) {
      lastPoll = now;
      try {
        note = await pollChat(st, mod, now);
      } catch (err) {
        note = 'chat poll failed: ' + err.message;
      }
    }
    const n = await publish(st, mod, now);
    await saveState(st);
    return `${n} cities lit${note ? ' (' + note + ')' : ''}`;
  },
};
