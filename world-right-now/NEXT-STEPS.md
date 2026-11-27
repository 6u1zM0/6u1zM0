# Next steps

## Done
- Real wind (ECMWF open data via `scripts/fetch_wind.py`), real half-hourly precipitation, real NASA textures in the repo, TV-readable HUD redesign.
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
