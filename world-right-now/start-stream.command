#!/bin/bash
# The World Right Now — start the stream page on a Mac.
# Double-click this file (or drag it into System Settings → General → Login Items
# so it starts by itself after a reboot). Keep the Terminal window open.
#  - builds the page once
#  - serves it at http://localhost:4173 and keeps all live data fresh
#  - keeps the Mac awake while it runs (caffeinate)
#  - restarts it automatically if it ever stops
cd "$(dirname "$0")" || exit 1
echo "The World Right Now: building…"
npm run build || { echo "Build failed. Run: npm run update"; read -r; exit 1; }
while true; do
  echo "Starting http://localhost:4173  (close this window to stop)"
  caffeinate -dimsu npm run preview
  echo "The page server stopped. Restarting in 5 seconds…"
  sleep 5
done
