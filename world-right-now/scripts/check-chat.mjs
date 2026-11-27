// Step-by-step test of the YouTube chat connection for "!here <city>".
//   npm run check:chat
import { loadSettings } from './settings.mjs';
import { resolveChannel, findLive } from './sources/viewers.mjs';
import { fetchJson } from './lib.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
const ok = (m) => console.log('✔ ' + m);
const bad = (m, fix) => {
  console.log('✘ ' + m);
  if (fix) console.log('  → ' + fix);
  process.exit(1);
};

const s = await loadSettings();
if (!s.youtubeApiKey || /PASTE/.test(s.youtubeApiKey)) bad('No API key', 'Put your key in stream-settings.json (copy stream-settings.example.json). See STREAMING.md, step "YouTube chat".');
ok('API key found in settings');
if (!s.youtubeChannel) bad('No channel', 'Set "youtubeChannel": "@TheWorldRightNowLive" in stream-settings.json');

let ch;
try {
  ch = await resolveChannel(s.youtubeApiKey, s.youtubeChannel);
} catch (err) {
  if (/HTTP 400|HTTP 403/.test(err.message)) bad(`YouTube refused the key (${err.message})`, 'Check the key, and that "YouTube Data API v3" is enabled for its Google Cloud project.');
  bad(`Could not find the channel (${err.message})`, 'Check the handle in stream-settings.json.');
}
ok(`Channel: ${ch.title} (${ch.channelId})`);

const live = await findLive(s.youtubeApiKey, ch, true).catch((err) => bad(`Looking for the live stream failed (${err.message})`));
if (!live) bad('No live stream with chat right now', 'Start streaming from OBS (live chat on), wait a minute, then run this again.');
ok(`Live stream: "${live.title}" (https://youtu.be/${live.videoId})`);

try {
  const r = await fetchJson(`${API}/liveChat/messages?part=snippet&maxResults=200&liveChatId=${live.liveChatId}&key=${s.youtubeApiKey}`);
  ok(`Chat readable: ${(r.items || []).length} recent messages`);
  console.log('\nAll good. Type "!here Paris" in the chat: a light should appear within about 1–2 minutes.');
} catch (err) {
  bad(`Reading the chat failed (${err.message})`, 'If this says 401/403, this API needs OAuth for chat on your account: tell Claude, it can switch to a sign-in method.');
}
