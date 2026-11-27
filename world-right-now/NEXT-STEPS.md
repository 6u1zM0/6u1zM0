# Next steps

## 1. Real wind (ECMWF open data)
- A small Python script (`scripts/fetch_wind.py`) that downloads the latest ECMWF open-data run every 6 h. Use the `ecmwf-opendata` package, parameters `10u` and `10v`, step 0.
- Regrid to 1° (360×181), round to 0.1 m/s and store as scaled ints (`"scale": 0.1`) to keep the JSON small. Write `public/data/wind.json` in the format documented at the top of `src/wind/field.js`.
- The page already reads that file every hour and switches from the synthetic field automatically. No page change is needed.
- Run it with GitHub Actions every 6 h (cron `20 */6 * * *`), committing the JSON. Cloudflare Pages then redeploys, and the stream picks it up at its next reload.

## 2. Earthquakes (USGS)
- Feed: `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson`. Poll every 5 min, at most.
- Draw soft expanding rings on the globe, using one pooled ring mesh set of about 32 instances, reused round-robin.
- Call `music.quake(magnitude)` when a new ring appears. The hook and its rate limit already exist.

## 3. Alerts box (official sources only)
- GDACS (RSS or GeoJSON) and NOAA SWPC space-weather alerts (JSON).
- Show each alert word for word with its source and time, in a small quiet box.
- Add a permanent line: "Not an official warning service: follow your local authorities".

## 4. Chat interaction (later)
- `!here [city]` from YouTube live chat places a soft light on that city's centre only, never a user-supplied location.
- Use a gazetteer allow-list, a profanity filter, per-user rate limits, a moderator kill switch, and no usernames on screen.

## Hosting & automation
- Push to GitHub and connect Cloudflare Pages: root `world-right-now`, build `npm run build`, output `dist`.
- Add a GitHub Action that runs `npm run fetch:satellites` every 6 h and commits the result, so the hosted page has fresh orbits without the laptop fetching anything.

## Licences before monetising
- Wind (ECMWF open data): CC BY 4.0, credited on screen. ✔
- NASA Blue Marble / Black Marble: credit NASA, with no logo and no implied endorsement. ✔
- CelesTrak: email to confirm streaming and monetised use before switching ads on.
- USGS: public domain.
- Leave NASA SDO live sun imagery out of the monetised stream.
- Music: Ludo's own tracks only.
