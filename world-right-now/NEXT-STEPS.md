# Next steps

## Done
- Live moments: event pop-ups with highlight and sound, launch and storm sounds, ISS-overhead moments, hourly summary card, slow camera "closer looks", rotating side panels.
- Real half-hourly precipitation, real NASA textures in the repo, TV-readable HUD redesign, real stars, aurora, launches, world counters. (Wind and clouds were tried and removed as too busy.)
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
- NASA Blue Marble / Black Marble: credit NASA, with no logo and no implied endorsement. ✔
- CelesTrak: email to confirm streaming and monetised use before switching ads on.
- The Space Devs (launches, people in space): their API page says all data is free for everyone up to 15 requests/hour (we use ~2) and states no commercial restriction, but has no terms page. Email them, and consider their Patreon, before monetising.
- Copernicus C3S (global temperature): CC BY 4.0, credited on screen. NOAA station data: public domain.
- Stars: Hipparcos data and IAU constellation lines via d3-celestial (BSD-3), credited on screen.
- USGS: public domain.
- Leave NASA SDO live sun imagery out of the monetised stream.
- Music: Ludo's own tracks only.
