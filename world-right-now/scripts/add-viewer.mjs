// Add a viewer light by hand (testing, or relaying a request from elsewhere):
//   npm run viewer -- "Paris"
//   npm run viewer -- "Springfield, US"
import { loadState, saveState, loadModeration, place, publish } from './sources/viewers.mjs';

const text = process.argv.slice(2).join(' ');
const st = await loadState();
const mod = await loadModeration();
const c = place(st, mod, text, null, Date.now());
if (!c) {
  console.log(`No match for "${text}" (or the city is blocked / the feature is off).`);
} else {
  console.log(`Lit ${c.name}, ${c.cc} (${c.lat}, ${c.lon})`);
}
await publish(st, mod, Date.now());
await saveState(st);
