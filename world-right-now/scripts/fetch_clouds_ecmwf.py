#!/usr/bin/env python3
"""Global total cloud cover from ECMWF open data (IFS 0.25°), CC BY 4.0.

Picks the newest run and the forecast step closest to *now* (steps every 3 h),
downloads only the `tcc` field through the run's .index byte ranges, decodes it
with eccodes and prints JSON on stdout:

  {"refTime", "validTime", "step", "nx", "ny", "lo1", "la1", "data": <base64 uint8, 0..255 = 0..100 %>}

Used to fill the parts of the globe that the geostationary satellites in NASA
GIBS do not see (Europe, Africa, Middle East). Needs: pip install eccodes numpy
"""
import argparse
import base64
import datetime as dt
import json
import sys
import tempfile
import urllib.request

BASE = "https://data.ecmwf.int/forecasts"
UA = {"User-Agent": "the-world-right-now/0.4 (ambient globe stream)"}


def get(url, byte_range=None, timeout=60):
    headers = dict(UA)
    if byte_range:
        headers["Range"] = "bytes=%d-%d" % byte_range
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as r:
        return r.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--have", default="", help="validTime|refTime already on disk; skip if unchanged")
    args = ap.parse_args()
    import numpy as np
    import eccodes

    now = dt.datetime.now(dt.timezone.utc)
    run = now.replace(minute=0, second=0, microsecond=0, hour=(now.hour // 6) * 6)
    for _ in range(8):
        hours = (now - run).total_seconds() / 3600
        step = int(min(144, max(0, round(hours / 3) * 3)))
        day, hh = run.strftime("%Y%m%d"), run.strftime("%H")
        stem = f"{BASE}/{day}/{hh}z/ifs/0p25/oper/{day}{hh}0000-{step}h-oper-fc"
        try:
            idx = get(stem + ".index", timeout=30).decode()
            break
        except Exception:
            run -= dt.timedelta(hours=6)
    else:
        raise RuntimeError("no recent ECMWF open-data run found")

    ref = run.strftime("%Y-%m-%dT%H:%MZ")
    valid = (run + dt.timedelta(hours=step)).strftime("%Y-%m-%dT%H:%MZ")
    key = f"{valid}|{ref}"
    if key == args.have:
        print(json.dumps({"unchanged": key}))
        return

    rng = None
    for line in idx.splitlines():
        e = json.loads(line)
        if e.get("param") == "tcc":
            rng = (e["_offset"], e["_offset"] + e["_length"] - 1)
    if not rng:
        raise RuntimeError("tcc not in index")
    raw = get(stem + ".grib2", byte_range=rng, timeout=120)
    with tempfile.TemporaryFile() as f:
        f.write(raw)
        f.seek(0)
        h = eccodes.codes_grib_new_from_file(f)
        try:
            ni, nj = eccodes.codes_get(h, "Ni"), eccodes.codes_get(h, "Nj")
            vals = eccodes.codes_get_values(h).reshape(nj, ni)
            lo1 = eccodes.codes_get(h, "longitudeOfFirstGridPointInDegrees")
            la1 = eccodes.codes_get(h, "latitudeOfFirstGridPointInDegrees")
            dx = eccodes.codes_get(h, "iDirectionIncrementInDegrees")
        finally:
            eccodes.codes_release(h)

    if vals.max() > 1.5:  # percent -> fraction
        vals = vals / 100.0
    step2 = 1  # keep the native 0.25° grid (1440×721)
    g = vals[::step2, ::step2]
    ny, nx = g.shape
    # roll so the grid starts at -180° (matches the globe texture layout)
    if lo1 >= 180 or lo1 < -179:
        lo1n = lo1 - 360 if lo1 >= 180 else lo1
    else:
        lo1n = lo1
    shift = int(round((lo1n + 180) / (dx * step2)))
    g = np.roll(g, shift, axis=1)
    data = np.clip(np.rint(g * 255), 0, 255).astype(np.uint8)
    out = {
        "source": "ECMWF open data (IFS), total cloud cover, CC BY 4.0",
        "refTime": ref,
        "validTime": valid,
        "step": step,
        "nx": int(nx),
        "ny": int(ny),
        "lo1": -180.0,
        "la1": float(la1),
        "data": base64.b64encode(data.tobytes()).decode(),
    }
    json.dump(out, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"fetch_clouds_ecmwf: {e}", file=sys.stderr)
        sys.exit(1)
