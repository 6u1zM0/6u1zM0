# The World Right Now — project memory for Claude

Read this first. It summarises the decisions and context from the sessions that built this project, so a new session can continue without the old conversation.

## What it is
A 24/7 ambient YouTube live stream of the planet, built by Ludo (non-developer; explain things simply and give exact Terminal commands, one per code block). Channel: **The World Right Now**, handle **@TheWorldRightNowLive** (his former VFX channel, repurposed; ~2,500 old subscribers). Launched end of November 2026: first full day ≈ 2,700 views, 142 h watch time, +33 subscribers, ~15 concurrent viewers. Keep one long-running broadcast; don't restart it without a reason (latency/resolution changes need a new broadcast; page updates don't).

A second stream on the same channel, showing the **whole solar system**, is being brainstormed: it should feel like a sibling of this one (same look, fonts, HUD style, music approach, plain-language text).

## How it runs
- Vite + Three.js page (`src/`), built with `npm run build`, served by `npm run preview` (port 4173). `start-stream.command` (Mac) / `start-stream.bat` (Windows) build once, serve, keep the Mac awake and auto-restart.
- The preview/dev server also runs the **data refresher** (`scripts/refresh-data.mjs`, one module per source in `scripts/sources/`) every minute; each source has its own interval and keeps the last good file on failure. The page only reads local files in `public/data/` and `public/static/`.
- OBS Browser Source at `http://localhost:4173`, 1920×1080, 30 fps, "Control audio via OBS"; music as a separate looping media source. Stream: 1080p30, CBR 6000 Kbps, keyframe 2 s, YouTube **Low-latency**, auto-stop off. Full guide: `STREAMING.md`.
- Streaming machine: currently Ludo's main Mac (the old laptop is stuck on macOS Monterey; current OBS needs macOS 13+). A used Mac mini M1 was suggested as the permanent home.
- Updating: `npm run update` (resets package-lock, pulls, `npm ci`, builds), restart `start-stream.command`, then right-click the OBS browser source → Refresh. The broadcast keeps running.
- Checks: `npm run check:data` (every layer ✔/✘ and freshness), `npm run check:chat` (YouTube chat step by step). Previews of on-screen events from the browser console: `__twrn.director.preview('quake' | 'alert' | 'launch' | 'iss' | 'aurora' | 'sunrise' | 'hourly' | 'look')`.

## What's on screen (all real data)
| Layer | Source | Notes |
|---|---|---|
| Day/night, city lights | NASA Blue Marble NG + Black Marble (8192×4096 in `public/textures/`, fetched via NASA GIBS) | real sun position |
| ~17k satellites, ISS (gold, label, next-orbit path) | CelesTrak OMM JSON (`GROUP=active`, max every 4 h), satellite.js in a worker | Starlink ~11k |
| Rain & snow | NASA GPM IMERG half-hourly via GIBS, native 3600×1800 | 5–8 h behind; teal→blue→violet rain, white snow |
| Earthquakes (dots + rings) | USGS M2.5+ day feed | |
| Natural events | NASA EONET | icebergs labelled "giant Antarctic iceberg" |
| Official alerts (word for word + disclaimer) | GDACS Orange/Red (droughts excluded), NOAA SWPC | "Not an official warning service: follow your local authorities" stays in the footer |
| Aurora oval, Kp | NOAA SWPC OVATION | |
| Real stars + constellation lines | Hipparcos/IAU via d3-celestial → `public/static/sky.json` | turned by sidereal time |
| Sun & Moon on the HUD ring | computed (`src/astro.js`) | Moon shows real phase |
| Next launch, people in space | The Space Devs LL2 free tier (~2 req/h) | Starman/Laika filtered out |
| World now: population, births/deaths today, daylight share, CO₂ | UN WPP 2024 rates (estimates), GeoNames grid, NOAA GML Mauna Loa | |
| Weather & climate: global temp vs 1991–2020 + rank, hottest/coldest station | Copernicus C3S Climate Pulse (ERA5), NOAA Aviation Weather METARs | tags on the globe |
| Viewer lights `!here <city>` | YouTube chat via Data API key in **`stream-settings.json` (git-ignored, never commit or ask for the key)**, live stream auto-discovered from the channel | 24 h lights; mods: `!hide <city>`, `!viewers off/on` |
| Generative music layer | Tone.js (`src/audio/music.js`) | starts by itself in OBS; S/↑↓/M keys in a browser |
| Live moments | `src/director.js` + `src/cameraDirector.js` | pop-ups, highlight ring, camera "closer looks", hourly card, sunrise moments, rate-limited |

Places are described in words ("near Lima, Peru", "over the Pacific Ocean") by `src/places.js`.

## Ludo's preferences (keep these)
- **Calm, slick, futuristic** look; readable on a TV from a sofa (rem sized to screen height; Space Grotesk + JetBrains Mono bundled locally).
- **Everything must be understandable without jargon** (plain-language pass done on every label and pop-up).
- Removed on purpose as "too busy": **wind lines** and the **cloud layer**. Keep only rain & snow.
- Panels are **50% transparent** and the **globe stays full size**; side panels **always rotate** (45 s pages; never pin on alerts).
- World clocks live in a rotating panel, not in a bottom bar.
- Real data only; say clearly when something is an estimate or delayed.
- Ask before big changes in direction; small fixes can just be done.

## Licences / to-do before ads
- Email **CelesTrak** and **The Space Devs** to confirm monetised streaming use.
- **Copernicus** credit wording for the YouTube description: "Contains modified Copernicus Climate Change Service information 2026 … Neither the European Commission nor ECMWF is responsible for any use…" (verify against the licence on cds.climate.copernicus.eu; update the year each January).
- NASA: credit, no logo, no implied endorsement. EUMETSAT/Meteosat not used (licence unchecked). Avoid live flights/ships/lightning/news (licensing).
- Check the music isn't claimed by Content ID through a distributor (allow-list the channel).
- YouTube Partner Programme: 1,000 subs (done) + 4,000 **public** watch hours; keep replays public (retitled as replays).

## Open ideas offered but not built yet
- Make `!here` visible: pop-up "Hello Lyon!", camera turn, bigger light with city label, gradual 24 h fade.
- Show `@TheWorldRightNowLive` small on screen.
- Clock offset setting to compensate stream latency.
- 1440p support (resolution-independent point sizes) when moving to a dedicated machine.
- Lighter rendering mode for old machines.
- Twitch via Restream + Twitch chat for `!here`.
- Wildfire hotspots (NASA FIRMS, free key), cyclone tracks, solar flares/solar wind, sky calendar, sea ice, "now playing" track title.

## Network hosts the data needs
celestrak.org, gibs.earthdata.nasa.gov, eoimages.gsfc.nasa.gov, earthquake.usgs.gov, eonet.gsfc.nasa.gov, www.gdacs.org, services.swpc.noaa.gov, ll.thespacedevs.com, gml.noaa.gov, sites.ecmwf.int, aviationweather.gov, www.googleapis.com (chat). In a cloud session Node needs `NODE_USE_ENV_PROXY=1`.
