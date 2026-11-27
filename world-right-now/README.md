# The World Right Now

An ambient 24/7 globe for a YouTube live stream. A slowly turning Earth shows the real day/night line for the current UTC time, with city lights coming on at dusk. Live clouds, rain and snow drift over it, about 17,000 satellites are propagated live from CelesTrak orbits, the Sun and the Moon travel around it in their true directions, and a quiet generative music layer plays on top of Ludo's own tracks.

Everything on screen is real, live data:

| Layer | Source | Refresh | How fresh it is |
|---|---|---|---|
| Earth by day / city lights by night | NASA Blue Marble NG / Black Marble (8192×4096, in the repo) | — | — |
| ~17,000 satellites, ISS with label and path | CelesTrak (OMM), propagated live with satellite.js | 4 h | positions are live |
| Rain and snow veil | NASA GPM IMERG half-hourly, via GIBS | 30 min | 5–8 h behind (newest global satellite estimate; time shown on screen) |
| Clouds | GOES-East, GOES-West, Himawari infrared via NASA GIBS; ECMWF open-data total cloud cover where those satellites don't see (Europe, Africa, Middle East) | 20 min (about 40 MB/hour of downloads) | satellites ~30–60 min; model: forecast step closest to now |
| Sun & Moon on the ring around the globe, with the Moon's real phase | computed (solar and lunar position formulas) | live | live |
| Earthquakes: dots, rings for the last 6 h, a burst and low note for new ones | USGS, M2.5+ past day | 5 min | minutes |
| Natural events (wildfires, storms, volcanoes, ice…) | NASA EONET | 1 h | hours |
| Official alerts, word for word with source, plus the permanent disclaimer | GDACS Orange/Red, NOAA SWPC | 15 min | minutes |
| Space weather (planetary Kp) | NOAA SWPC | 15 min | 3-hour index |
| Viewer lights from chat `!here <city>` | YouTube live chat + GeoNames | 1 min | live |
| Real stars and constellation lines, turned by sidereal time | Hipparcos (XHIP) & IAU lines via d3-celestial (BSD), in `public/static/sky.json` | — | positions are live |
| Aurora oval (green glow, night side) | NOAA SWPC OVATION | 15 min | 30–90 min forecast |
| Satellites panel: total, biggest networks, orbit classes, ISS | computed from the CelesTrak file | with the satellite data | — |
| Next launch countdown, people in space | The Space Devs Launch Library 2 (free tier, ~2 requests/hour) | 30 min / 6 h | minutes |
| World now: population, births and deaths today | UN World Population Prospects 2024 rates (estimate, computed) | live | estimate |
| Share of humanity in daylight | GeoNames settlements on a 1° grid (`public/static/popgrid.json`) × live sun position | 1 min | estimate |
| CO₂ at Mauna Loa, change vs a year ago | NOAA GML daily record | 12 h | 1–2 days |
| World clocks with day/night marker | the computer's clock | — | live |

The page has no buttons and no UI. It is built for a 24/7 stream left on a TV or monitor: all text is sized relative to the screen height (body text about 19 px at 1080p), and fonts (Space Grotesk, JetBrains Mono) are bundled locally.

## Quick start (on the Mac)

One-time setup:

```bash
cd world-right-now
npm install
npm run setup:clouds   # Python tools for decoding ECMWF cloud data (uses the Mac's python3)
npm run fetch:all      # every live feed (~1 min); the NASA textures are already in the repo
npm run check:data     # shows each layer with ✔/✘ and how fresh it is
```

Run it:

```bash
npm run build
npm run preview        # http://localhost:4173
```

While `preview` (or `npm run dev`) runs, it keeps every data file in `public/data/` fresh. Each feed has its own interval, and CelesTrak is never fetched more than once every 4 h. A failed fetch keeps the last good file and retries later. The page only reads these local files and never shows an error. To refresh by hand: `npm run fetch:data` (add `--force` to refresh everything now).

If `npm run setup:clouds` fails (no Python), everything else still works; clouds then come from the satellites only, with a gap over Europe and Africa. `check:data` will say so.

**Audio:** in OBS the generative layer starts by itself. In a normal browser, press **S** once.

### Data scripts

| Script | What it does |
|---|---|
| `npm run fetch:data` | `scripts/refresh-data.mjs`: refreshes satellites, quakes, events, precipitation, alerts, viewers and clouds (one module each in `scripts/sources/`) |
| `npm run fetch:textures` | Re-downloads the NASA textures (only needed if you delete them). Tries NASA's image server first, then NASA GIBS |
| `npm run check:data` | Status of every layer |
| `npm run setup:clouds` | Creates `.venv` with `eccodes` + `numpy` for `scripts/fetch_clouds_ecmwf.py` |
| `npm run viewer -- "Tokyo"` | Lights a city by hand |
| `node scripts/build-static.mjs` | Rebuilds `public/static/` (star map, population grid); only needed if you change them |

## How it works

```
src/
  config.js              ← every data source, credit line and tunable lives here
  main.js                renderer, camera, stars, loop, clock, safety reload
  astro.js               sub-solar point from UTC, lat/lon → vector
  earth.js               day/night shader, twilight band, city lights, atmosphere rim
  satellites/
    satWorker.js         satellite.js SGP4 in a Web Worker (json2satrec on OMM)
    satellites.js        points + short trails, GPU extrapolation between worker ticks
  layers/
    clouds.js            merged satellite + model clouds
    precip.js            rain & snow
    sky.js               Sun & Moon on the ring
    markers.js, rings.js quakes, events, viewer lights
  audio/music.js         Tone.js generative layer, limiter, event sounds
  events.js              ISS crossing the terminator, dusk reaching big cities
scripts/
  fetch-satellites.mjs   CelesTrak → public/data/satellites.json (rate-limited)
  fetch-textures.mjs     NASA → public/textures/
```

- **Sun and terminator:** the sub-solar point is computed from the real UTC time. The Earth shader blends Blue Marble and Black Marble with a soft twilight band. Lights fade in when the sun is about 2° to 12° below the horizon.
- **Rotation:** one turn every 4 minutes (`SCENE.rotationPeriodSeconds`). The angle comes from the wall clock, so a reload continues where it left off. The spin is for display only. Geography, sun and satellites stay correct relative to each other.
- **Satellites:** the worker propagates every object at two instants (now and now + 4 s) every 2 s. The vertex shader extrapolates linearly in between, which is accurate to well under a pixel. Satellites in Earth's shadow are dimmed. The ISS is drawn as a bright point with a halo and ring and an "ISS" label. A thin fading line shows its path for the next ~95 minutes, and a panel line gives its position, altitude and whether it is in sunlight. Size, label and path length are set in `SATELLITES` in the config. Tiangong is drawn slightly larger and warmer. With about 12k objects, a tick costs about 70 ms of worker time every 2 s, and the main thread does almost nothing.
- **Clouds:** `scripts/sources/clouds.mjs` fetches the newest 10-minute infrared image from each geostationary satellite and decodes it to cloud-top temperature with GIBS's published colour map. It then merges them, weighting each pixel by how directly a satellite sees it, and fills the rest with ECMWF total cloud cover from `scripts/fetch_clouds_ecmwf.py`. The result is one 4096×2048 grey image (about 10 km per pixel), `public/data/clouds.png`. The shader adds fine static edge detail and a light relief toward the Sun, and shows it white by day and faint blue-grey by night. Rain is fetched at NASA's native 0.1° grid and drawn with bicubic smoothing. EUMETSAT's Meteosat would cover Europe and Africa with real observations, but its licence for a monetised stream hasn't been checked yet, so the model fills that region for now.
- **Sun & Moon:** `src/layers/sky.js` places both on the HUD ring in their true on-screen direction, from the real sub-solar and sub-lunar points. The Moon is a small sphere lit to show its real phase. Each fades out when it is behind the viewer.
- **Rain:** the refresher asks GIBS for the newest half-hourly IMERG image, walking back 30 minutes at a time. The shader turns the radar-style palette into pale blue (rain) and white (snow), and the legend shows the image time.
- **Panels:** `src/hud.js`. The DOM is updated once a second (UTC clock, ISS line), once a minute (world clocks, relative times), or when a data file changes. Never per frame.

## Viewer lights (`!here <city>`)

- Viewers type `!here Paris` (or `!here Springfield, US`) in the live chat. The city is looked up among the 9,000+ GeoNames places with ≥ 50k people, and a soft gold light appears on the city centre. Lights fade out after 24 h, and the panel shows how many cities are lit.
- **Moderation:** only gazetteer names are accepted, and no usernames are shown or stored. Authors are kept as salted hashes only, for a 30-minute cooldown per viewer. Moderators or the channel owner can type `!hide <city>` (adds the city to `moderation.json`) or `!viewers off` / `!viewers on`. `VIEWERS.enabled = false` in the config turns the whole feature off.
- **Connecting the chat:** create a YouTube Data API key (Google Cloud console → APIs → YouTube Data API v3 → Credentials). Then start the server with the key and the live video's id:
  ```bash
  YT_API_KEY=your-key YT_VIDEO_ID=the-live-video-id npm run preview
  ```
  The default quota (10,000 units a day) allows a poll about every 60 s around the clock, which is `VIEWERS.pollSeconds`. **This chat connection is untested,** because it needs a live broadcast and a key.
- **Testing by hand:** `npm run viewer -- "Tokyo"`

## Reliability (days unattended)

- All geometries, buffers and synths are created once. Per frame, only uniforms and pre-allocated arrays are updated. Satellite buffers are shuttled to and from the worker as transferables, so no per-tick arrays are allocated.
- Soak test with every layer on and all real data (headless Chromium, 16,935 CelesTrak satellites, live feeds, audio on): the JS heap stayed flat at 13.4 MB over 2.5 min, and WebGL geometry and texture counts stayed constant. Propagating all satellites costs about 67 ms of worker time every 2 s. The panels are re-rendered only when data changes or once a minute, never per frame.
- Failed fetches (textures, orbits, clouds, rain, feeds) keep the last good data and retry later. Errors go to the console only, never to the screen.
- Safety nets: a full page reload every 6 h (plus 0–10 min jitter) behind a 2.5 s fade to black, and an automatic reload if the WebGL context is lost.
- Audio: the context is resumed automatically if the OS suspends it. A compressor and limiter sit before the master volume. In testing, with every event sound firing at once, the output peaked about 30 dB below full scale at the previous master setting (‑14 dB). The default is now ‑10 dB.

## Generative music

Settings are in `AUDIO` in `config.js`. The key is D major without the 4th. Pads have a 6 s attack and 10 s release through a 14 s reverb, with a chord change every 30–60 s chosen at random without repeating. Sparse FM bell notes come every 5–14 s. Scene-reactive sounds, each rate-limited:

| Event | Sound | Min gap |
|---|---|---|
| ISS crosses the day/night line (ground point below it) | soft two-note chime | 3 min |
| Dusk (sun 4° below the horizon) reaches one of 40 big cities | faint shimmer | 2.5 min |
| Earthquake ring (hook `music.quake(mag)`, used once the USGS layer exists) | low warm note | 1 min |

Audio starts at load when the browser allows it, which OBS does. Otherwise press **S** once. After the 6-hourly reload it restarts on its own in OBS.

## OBS setup

1. **Browser Source**: URL `http://localhost:4173` (or the Cloudflare Pages URL), width 1920, height 1080, FPS 30 (or 60).
   - Tick **Control audio via OBS**, so the generative layer shows up as its own mixer channel.
   - Untick **Shutdown source when not visible** and **Refresh browser when scene becomes active**.
2. **Music**: add a VLC Video Source (or Media Source) with a looping playlist of Ludo's tracks.
3. **Balance**: let the music peak around ‑12 dB and set the browser source so the pads sit about 10–15 dB under it. Add a limiter filter on the master track.
4. **Stream**: YouTube with the RTMP key, 1080p at 30 fps, around 6,000 kbps.
5. **Laptop**: plugged in, sleep and screen lock off, OS auto-updates postponed, wired network if possible.

If the browser source ever needs audio started manually: right-click the source, choose **Interact**, and press **S**.

## Changing sources and credits

Everything is in `src/config.js`: URLs, local paths, refresh intervals, the on-screen credit line and the title. The bottom credit line is rendered from `CREDIT_LINE`, and no logos are used anywhere.

## Preview aids

`?spin=<degrees>` offsets the globe rotation. `?fixedStep` forces 60 fps simulation steps, which is useful for screenshots on slow software rendering. `window.__twrn` exposes the renderer, scene and music in the console. For example, `__twrn.music.level()` reads the output level in dB.

See [NEXT-STEPS.md](NEXT-STEPS.md) for what comes next.
