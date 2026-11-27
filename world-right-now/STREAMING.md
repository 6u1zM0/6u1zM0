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

## 3. Start the page

- **Mac:** double-click `start-stream.command` in the `world-right-now` folder. The first time, macOS may block it: right-click the file → **Open** → **Open**.
- **Windows:** double-click `start-stream.bat`.

A Terminal window opens and stays open: that is the page server. It builds the page, serves it at **http://localhost:4173**, refreshes all the data on its own schedule, keeps the Mac awake, and restarts by itself if it ever stops.

To start it automatically after a reboot:
- **Mac:** System Settings → General → Login Items → **+** → choose `start-stream.command`.
- **Windows:** press Win+R, type `shell:startup`, and put a shortcut to `start-stream.bat` in that folder.

## 4. OBS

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

## 5. YouTube Studio

1. **Create → Go live → Stream**.
2. Copy the stream key into OBS (or use Connect Account).
3. In the stream settings, turn **Auto-stop OFF**, so a short internet hiccup doesn't end the 24/7 stream. Turn **Auto-start ON**.
4. Visibility: start **Unlisted** for the test run, then switch to **Public**.
5. In OBS, click **Start Streaming**.

## 6. Laptop settings for 24/7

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

## 7. Before going public

1. Let it run **24 hours as an unlisted stream**.
2. Watch the YouTube output: smoothness, picture quality (the satellites and rain), and how the sound sits under your music.
3. Check that the 6-hourly reload (a short fade to black) looks fine and the sound comes back after it.

## 8. Updating later

Close the start-stream window, then, in the `world-right-now` folder:

```bash
npm run update
```

Then double-click `start-stream.command` (or `.bat`) again. OBS can stay open: the browser source reconnects by itself, or right-click it → **Refresh**.
