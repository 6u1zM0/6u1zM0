#!/usr/bin/env python3
"""Real wind for The World Right Now.

Downloads the 10 m wind (u, v) of the latest ECMWF open-data run (IFS 0.25°),
only the two fields (~1.5 MB) using the run's .index byte ranges, decodes them
with eccodes and prints a compact 1° JSON grid on stdout:

  {"source", "refTime", "nx", "ny", "lo1", "la1", "dx", "dy", "scale", "u", "v"}

The Node refresher (scripts/sources/wind.mjs) runs this every hour and writes
public/data/wind.json; the download itself only happens when a newer run exists
(pass the current refTime with --have to skip).

Data: ECMWF open data, CC BY 4.0.  Needs: pip install eccodes numpy
"""
import argparse
import datetime as dt
import json
import sys
import tempfile
import urllib.request

BASE = "https://data.ecmwf.int/forecasts"
UA = {"User-Agent": "the-world-right-now/0.3 (ambient globe stream)"}


def get(url, byte_range=None, timeout=60):
    headers = dict(UA)
    if byte_range:
        headers["Range"] = "bytes=%d-%d" % byte_range
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def latest_run():
    """Newest run whose index is published (runs appear ~7-9 h after nominal time)."""
    now = dt.datetime.now(dt.timezone.utc)
    t = now.replace(minute=0, second=0, microsecond=0, hour=(now.hour // 6) * 6)
    for _ in range(8):
        day, hh = t.strftime("%Y%m%d"), t.strftime("%H")
        stem = f"{BASE}/{day}/{hh}z/ifs/0p25/oper/{day}{hh}0000-0h-oper-fc"
        try:
            idx = get(stem + ".index", timeout=30).decode()
            return t, stem, idx
        except Exception:
            t -= dt.timedelta(hours=6)
    raise RuntimeError("no recent ECMWF open-data run found")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--have", default="", help="refTime already on disk; skip if unchanged")
    args = ap.parse_args()

    import numpy as np
    import eccodes

    t, stem, idx = latest_run()
    ref = t.strftime("%Y-%m-%dT%H:%MZ")
    if ref == args.have:
        print(json.dumps({"unchanged": ref}))
        return

    fields = {}
    for line in idx.splitlines():
        e = json.loads(line)
        if e.get("param") in ("10u", "10v") and e.get("levtype") == "sfc":
            fields[e["param"]] = (e["_offset"], e["_offset"] + e["_length"] - 1)
    if set(fields) != {"10u", "10v"}:
        raise RuntimeError("10u/10v not in index")

    grids = {}
    meta = None
    for p, rng in fields.items():
        raw = get(stem + ".grib2", byte_range=rng, timeout=120)
        with tempfile.TemporaryFile() as f:
            f.write(raw)
            f.seek(0)
            h = eccodes.codes_grib_new_from_file(f)
            try:
                ni = eccodes.codes_get(h, "Ni")
                nj = eccodes.codes_get(h, "Nj")
                vals = eccodes.codes_get_values(h).reshape(nj, ni)
                meta = {
                    "lo1": eccodes.codes_get(h, "longitudeOfFirstGridPointInDegrees"),
                    "la1": eccodes.codes_get(h, "latitudeOfFirstGridPointInDegrees"),
                    "dx": eccodes.codes_get(h, "iDirectionIncrementInDegrees"),
                    "dy": eccodes.codes_get(h, "jDirectionIncrementInDegrees"),
                }
            finally:
                eccodes.codes_release(h)
        grids[p] = vals

    # 0.25° -> 1°: every 4th point (rows run north -> south)
    step = max(1, round(1.0 / meta["dx"]))
    u = grids["10u"][::step, ::step]
    v = grids["10v"][::step, ::step]
    ny, nx = u.shape
    lo1 = meta["lo1"]
    if lo1 > 180:
        lo1 -= 360
    out = {
        "source": "ECMWF open data (IFS 0.25°, 10 m wind), CC BY 4.0",
        "refTime": ref,
        "nx": int(nx),
        "ny": int(ny),
        "lo1": float(lo1),
        "la1": float(meta["la1"]),
        "dx": float(meta["dx"] * step),
        "dy": float(meta["dy"] * step),
        "scale": 0.1,
        "u": np.rint(u * 10).astype(int).ravel().tolist(),
        "v": np.rint(v * 10).astype(int).ravel().tolist(),
    }
    json.dump(out, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the Node side keeps the last good file
        print(f"fetch_wind: {e}", file=sys.stderr)
        sys.exit(1)
