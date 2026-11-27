# The World Right Now

An ambient 24/7 globe for a YouTube live stream. A slowly turning Earth shows the real day/night line for the current UTC time, with city lights coming on at dusk. Thousands of satellites are propagated live from CelesTrak orbits, soft wind lines drift across the surface, and a quiet generative music layer plays on top of Ludo's own tracks.

Live layers on the globe and in the corner panels:

| Layer | Source | Refresh |
|---|---|---|
| Precipitation (rain and snow veil) | NASA GPM IMERG via GIBS | 30 min |
| Earthquakes (dots, plus expanding rings for the last 6 h, a burst and a low note when a new one arrives) | USGS, M2.5+ past day | 5 min |
| Natural events (wildfires, storms, volcanoes, ice…) | NASA EONET | 1 h |
| Official alerts, word for word with source, plus the permanent disclaimer | GDACS Orange/Red, NOAA SWPC | 15 min |
| Space weather (planetary Kp) | NOAA SWPC | 15 min |
| Viewer lights from chat `!here <city>` | YouTube live chat + GeoNames | 1 min |
| World clocks (11 cities, set in `CLOCKS`) | the computer's clock | — |

The page has no buttons and no UI. It is built for a 1920×1080 OBS Browser Source.

## Quick start (on the Mac)

```bash
cd world-right-now
npm install
npm run fetch:all      # NASA textures + every live feed (one-time, ~1 min)
npm run dev            # http://localhost:5173
```

For long unattended runs, use the production build:

```bash
npm run build
npm run preview        # http://localhost:4173
```

While `dev` or `preview` runs, it keeps every data file in `public/data/` fresh. Each feed has its own interval, and CelesTrak is never fetched more than once every 4 h. A failed fetch keeps the last good file and retries later. The page only reads these local files. To refresh by hand: `npm run fetch:data` (or `--force`).

**Audio:** in OBS the generative layer starts by itself. In a normal browser, press **S** once.

### What the fetch scripts do

| Script | Writes | Notes |
|---|---|---|
| `npm run fetch:textures` | `public/textures/earth_day.jpg`, `earth_night.jpg` | Blue Marble NG (5400×2700) and Black Marble 2016. The night image is resized to 8192 px wide with ImageMagick or macOS `sips`. If neither is available, the smaller 0.1° version is used. Run once. `--force` re-downloads. |
| `npm run fetch:satellites` | `public/data/satellites.json` | CelesTrak `GROUP=active`, **OMM JSON** (not TLE), trimmed to the fields satellite.js needs. Skips the download if the cache is younger than `minFetchIntervalHours` (4 h). On failure it keeps the last good file. |

`npm run fetch:data` runs `scripts/refresh-data.mjs`, which refreshes satellites, quakes, events, precipitation, alerts and viewers (one module each in `scripts/sources/`).

Commit the two textures once they're downloaded (about 10 MB) so that hosting (Cloudflare Pages) needs no fetch step. Committing `satellites.json` is optional.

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
  wind/
    field.js             sampleWind(lat, lon, t) ← the ONE place wind data comes from
    windLayer.js         particle advection + GPU fade trails (ping-pong render target)
  audio/music.js         Tone.js generative layer, limiter, event sounds
  events.js              ISS crossing the terminator, dusk reaching big cities
scripts/
  fetch-satellites.mjs   CelesTrak → public/data/satellites.json (rate-limited)
  fetch-textures.mjs     NASA → public/textures/
```

- **Sun and terminator:** the sub-solar point is computed from the real UTC time. The Earth shader blends Blue Marble and Black Marble with a soft twilight band. Lights fade in when the sun is about 2° to 12° below the horizon.
- **Rotation:** one turn every 4 minutes (`SCENE.rotationPeriodSeconds`). The angle comes from the wall clock, so a reload continues where it left off. The spin is for display only. Geography, sun and satellites stay correct relative to each other.
- **Satellites:** the worker propagates every object at two instants (now and now + 4 s) every 2 s. The vertex shader extrapolates linearly in between, which is accurate to well under a pixel. Satellites in Earth's shadow are dimmed. The ISS is drawn as a bright point with a halo and ring and an "ISS" label. A thin fading line shows its path for the next ~95 minutes, and a panel line gives its position, altitude and whether it is in sunlight. Size, label and path length are set in `SATELLITES` in the config. Tiangong is drawn slightly larger and warmer. With about 12k objects, a tick costs about 70 ms of worker time every 2 s, and the main thread does almost nothing.
- **Wind:** 7,000 particles advect through `sampleWind()`. Their movement is drawn as 1 px segments into a 2048×1024 equirectangular texture that fades a little every frame, all on the GPU. A sphere just above the surface displays it. Until `public/data/wind.json` exists, the field is synthetic: trade winds, westerlies and polar easterlies, plus slowly drifting vortices. The real-data grid format is documented at the top of `src/wind/field.js`, and the loader is already wired in.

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
- Soak test with every layer on (headless Chromium, ~12k satellites, live feeds, audio on): the JS heap stayed flat at 11.9 MB over the test, and WebGL geometry and texture counts stayed constant. The panels are re-rendered only when data changes or once a minute, never per frame.
- Failed fetches (textures, orbits, wind) keep the last good data and retry later. Errors go to the console only, never to the screen.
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
