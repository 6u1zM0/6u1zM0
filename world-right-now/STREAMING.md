# Streaming setup: the 24/7 laptop

Everything runs on the laptop: a small local web server shows the page and keeps the data fresh, and OBS captures the page and sends it to YouTube together with your music.

## 1. Install the tools (once)

| Tool | Where | Notes |
|---|---|---|
| **Node.js (LTS)** | https://nodejs.org | Runs the page and the data downloads |
| **Git** | Mac: type `git --version` in Terminal and accept the "install developer tools" prompt. Windows: https://git-scm.com | Gets and updates the project |
| **GitHub Desktop** (if the repository is private) | https://desktop.github.com | The easiest way to sign in to GitHub and download the project |
| **OBS Studio** | https://obsproject.com | Captures the page and streams to YouTube |
| **VLC** (optional) | https://www.videolan.org | Lets OBS play your music folder as a looping playlist |

## 2. Get the project (once)

In GitHub Desktop: **File → Clone repository → 6u1zM0/6u1zM0**, then pick the branch `claude/wizardly-keller-0rx410` in the branch menu. Or, in Terminal:

```bash
cd ~
git clone -b claude/wizardly-keller-0rx410 https://github.com/6u1zM0/6u1zM0.git
cd 6u1zM0/world-right-now
```

Then, inside the `world-right-now` folder:

```bash
npm ci
npm run fetch:data -- --force
npm run check:data
```

Every line of `check:data` should show ✔.

If you are streaming from the laptop you also work on, see the notes at the end of this file.

## 3. YouTube chat for "!here <city>" (once)

**a. Get a YouTube Data API key** (free):
1. Go to https://console.cloud.google.com and sign in with the Google account that owns the channel.
2. Create a project (top bar → project menu → **New project**, any name).
3. **APIs & Services → Library** → search **YouTube Data API v3** → **Enable**.
4. **APIs & Services → Credentials → Create credentials → API key**. Copy it.
5. Recommended: click the key → **API restrictions → Restrict key → YouTube Data API v3** → Save.

**b. Put it in the private settings file.** In the `world-right-now` folder:

```bash
cp stream-settings.example.json stream-settings.json
open -e stream-settings.json
```

Paste your key in place of `PASTE-YOUR-…`, keep `"youtubeChannel": "@TheWorldRightNowLive"`, and save. This file never leaves the laptop: it is excluded from GitHub. Never paste the key in a chat or an email.

**c. Test it once you are live** (step 6): `npm run check:chat` checks the key, finds the channel, finds the live stream and reads the chat, and says what to fix if a step fails.

How it works: every minute the page server reads new chat messages. The current live stream is found automatically from the channel, so a new broadcast needs no setup. This stays within YouTube's free daily quota.

Moderators and you (the channel owner) can type in chat: `!hide <city>` to remove and block a city, `!viewers off` / `!viewers on` to pause the feature.

## 4. Start the page

- **Mac:** double-click `start-stream.command` in the `world-right-now` folder. The first time, macOS may block it: right-click the file → **Open** → **Open**.
- **Windows:** double-click `start-stream.bat`.

A Terminal window opens and stays open: that is the page server. It builds the page, serves it at **http://localhost:4173**, refreshes all the data on its own schedule, keeps the Mac awake, and restarts by itself if it ever stops.

To start it automatically after a reboot:
- **Mac:** System Settings → General → Login Items → **+** → choose `start-stream.command`.
- **Windows:** press Win+R, type `shell:startup`, and put a shortcut to `start-stream.bat` in that folder.

## 5. OBS

**Scene setup**
1. **Sources → + → Browser**
   - URL: `http://localhost:4173`
   - Width **1920**, Height **1080**
   - Tick **Use custom frame rate**: **30**
   - Tick **Control audio via OBS** (the generative sound then appears in the OBS mixer)
   - Untick **Shutdown source when not visible** and **Refresh browser when scene becomes active**
2. **Sources → + → VLC Video Source** (or **Media Source**): add your music files or folder, tick **Loop**, and tick **Shuffle** if you want.
3. **Audio mixer:** play both and balance them. Your music should peak around −12 dB; set the browser source 10–15 dB below it. Then add a **Limiter** filter on the music source (right-click → Filters → + → Limiter, threshold −3 dB).

The page's sound starts by itself inside OBS. If it doesn't, right-click the browser source → **Interact**, click inside, and press **S**.

**Settings → Stream**
- Service: **YouTube – RTMPS**. Click **Connect Account** (simplest) or paste the **stream key** from YouTube Studio.

**Settings → Output** (Output Mode: Advanced → Streaming)
- Encoder: the hardware one (**Apple VT H264 Hardware** on a Mac, **NVIDIA NVENC H.264** on most Windows laptops)
- Rate control: **CBR**, Bitrate **6000 Kbps**, Keyframe interval **2 s**
- Audio bitrate: **160**

**Settings → Video**
- Base and Output resolution: **1920×1080**, FPS: **30**

## 6. YouTube Studio

1. **Create → Go live → Stream**.
2. Copy the stream key into OBS (or use Connect Account).
3. In the stream settings, turn **Auto-stop OFF**, so a short internet hiccup doesn't end the 24/7 stream. Turn **Auto-start ON**.
4. Visibility: start **Unlisted** for the test run, then switch to **Public**.
5. Make sure **Live chat** is on (in the stream's settings: Customisation → Live chat).
6. In OBS, click **Start Streaming**. After a minute, run `npm run check:chat` in a Terminal window opened in the `world-right-now` folder.
7. Type `!here Paris` in the chat yourself: a gold light should appear on Paris within about 1–2 minutes, and the "Viewers on the map" panel counts it.

## 7. Laptop settings for 24/7

**Mac**
- Keep it **plugged in**, lid open (or use an external display).
- System Settings → **Lock Screen**: "Turn display off" can stay on, but set "Require password" to **Never** (or a long time).
- System Settings → **Battery → Options**: turn on **Prevent automatic sleeping when the display is off**.
- System Settings → General → **Software Update → Automatic updates**: turn off installing macOS updates automatically.
- Turn on **Do Not Disturb** so no notification pops up.
- Use **Ethernet** if you can.

**Windows**
- Settings → System → **Power**: Screen and sleep **Never** when plugged in.
- Settings → Windows Update → **Pause updates**.
- Turn on **Do not disturb**.

**Internet:** a 1080p 30 fps stream uploads about 6 Mbps nonstop (about 2 TB a month). Check that your plan has no data cap.

## 8. Before going public

1. Let it run **24 hours as an unlisted stream**.
2. Watch the YouTube output: smoothness, picture quality (the satellites and rain), and how the sound sits under your music.
3. Check that the 6-hourly reload (a short fade to black) looks fine and the sound comes back after it.

## 9. Updating later

Close the start-stream window, then, in the `world-right-now` folder:

```bash
npm run update
```

Then double-click `start-stream.command` (or `.bat`) again. OBS can stay open: the browser source reconnects by itself, or right-click it → **Refresh**.

## Streaming from the laptop you work on

- OBS draws the page in its own hidden browser, not by filming your screen: you can keep working in other apps and none of it shows on the stream.
- Keep the Mac plugged in and the lid open; don't close the start-stream window.
- In OBS keep only two audio sources, the browser source and your music. Remove or mute any Mic/Aux or Desktop Audio source, so your voice and other apps never go out live.
- Heavy work (video editing, games) can make the stream stutter: watch OBS → View → Stats ("frames missed / skipped" should stay near 0%).
