# Next steps

## 1. Real wind (ECMWF open data)
- A small Python script (`scripts/fetch_wind.py`) that downloads the latest ECMWF open-data run every 6 h. Use the `ecmwf-opendata` package, parameters `10u` and `10v`, step 0.
- Regrid to 1° (360×181), round to 0.1 m/s and store as scaled ints (`"scale": 0.1`) to keep the JSON small. Write `public/data/wind.json` in the format documented at the top of `src/wind/field.js`.
- The page already reads that file every hour and switches from the synthetic field automatically. No page change is needed.
- Run it with GitHub Actions every 6 h (cron `20 */6 * * *`), committing the JSON. Cloudflare Pages then redeploys, and the stream picks it up at its next reload.

## Done in v0.2
- Earthquakes (USGS), natural events (NASA EONET), precipitation (NASA IMERG), official alerts (GDACS + NOAA SWPC, word for word, with the disclaimer), Kp index, world clocks, and viewer lights from `!here <city>`.

## 2. Viewer chat: go live
- Create the YouTube API key, run with `YT_API_KEY` and `YT_VIDEO_ID`, and test `!here`, `!hide` and `!viewers off` during an unlisted test stream.

## 3. News
- Headlines from news outlets are copyrighted and can be wrong in a fast-moving story. For a monetised stream, stick to official sources, as the brief says. If a news line is wanted, candidates with clear terms are ReliefWeb (UN OCHA) humanitarian updates and WMO severe-weather feeds. Show the headline, source and time only, and link nothing.

## 4. Nice extras
- An aurora oval from NOAA SWPC OVATION (`ovation_aurora_latest.json`) as a soft green glow near the poles, brighter when Kp rises.
- GDACS alert locations as amber markers on the globe.

## Hosting & automation
- Push to GitHub and connect Cloudflare Pages: root `world-right-now`, build `npm run build`, output `dist`.
- For hosting, add a GitHub Action that runs `npm run fetch:data` on a schedule and deploys, so the hosted page has fresh feeds without the laptop fetching anything. While the stream runs from `npm run preview` on the laptop, this is not needed.

## Licences before monetising
- Wind (ECMWF open data): CC BY 4.0, credited on screen. ✔
- NASA Blue Marble / Black Marble: credit NASA, with no logo and no implied endorsement. ✔
- CelesTrak: email to confirm streaming and monetised use before switching ads on.
- USGS: public domain.
- Leave NASA SDO live sun imagery out of the monetised stream.
- Music: Ludo's own tracks only.
