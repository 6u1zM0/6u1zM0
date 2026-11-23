# VFX EXPLAINED — Rotoscoping (2:40 explainer)

Second episode of the series, built from the `matchmove/` template with the `vfx-explainer-video` skill.
1920×1080 / 30 fps, silent, captions burned in. Every frame is a pure function of time.

| File | What it is |
|---|---|
| `out/rotoscoping_explainer.mp4` | Delivery video (~9 Mb/s H.264, no audio). Not in git: build with `render_all.sh` |
| `out/rotoscoping_master.mp4` | High-bitrate master of the same render (not in git) |
| `out/rotoscoping_captions.srt` | Captions, same lines and timings as the burned-in ones |
| `src/vo_script.json` | Voice-over lines, target start times, caption line breaks |
| `src/timeline.json` | Caption timings derived from the guide read (`make_vo.py`) |
| `audio/vo.wav` | Guide read used only for timing (not in the video) |
| `src/scene.js` | The dusk-city plate, plus the rock, crystal depth modes and a CG-only pass |
| `src/main.js` | Timeline, roto shapes, keyframing, tracker link, feather, matte, composite, check |

## What is simulated, not drawn by hand

- The rock's outline on every frame is the convex hull of its real 3D vertices projected through the shot camera.
  Roto points sit at fixed angles on that outline, so the same point stays on the same spot of the rock.
- Keyframe in-betweens are linear blends between keyed frames; the DRIFT readout is the measured worst gap between
  the in-between shape and the true outline over the current key interval (green under 8 px).
- The tracker follows a real vertex on top of the rock; the linked shape is the keyed shape moved by the tracker offset.
- Motion blur is 8 sub-frame renders averaged over the shutter; the holdout composite uses the roto matte (blurred
  for feather) to put the rock back over the crystal.

## Rebuild

```bash
./render_all.sh
```

Preview single frames with `node src/render.mjs stills 4.5,26,88`.
