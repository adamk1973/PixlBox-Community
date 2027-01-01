#!/usr/bin/env bash
# Save a public sample print, or read it back after a restart.
# Usage: smoke.sh save|reopen http://127.0.0.1:4377
set -euo pipefail
cd "$(dirname "$0")/../.."
url=$2
id=35d08f21-8e34-46af-9fc4-6a6b1d241910
photo=public/place.jpg
# An emulated arm64 container takes a while to start.
page=$(curl -fsS --retry 60 --retry-all-errors --retry-delay 1 "$url/" 2>/dev/null) || { echo "No answer at $url"; exit 1; }
[[ $page == *PixlBox* ]]
# The page answers first. The archive follows.
curl -fsS -o /dev/null --retry 60 --retry-all-errors --retry-delay 1 "$url/api/prints" 2>/dev/null
if [ "$1" = save ]; then
  curl -fsS -H 'X-PixlBox: 1' -F "id=$id" -F title=Sample -F taken=1940 -F notes=Colorado \
    -F "original=@$photo" -F "scan=@$photo" -F "thumb=@$photo" "$url/api/prints"
  echo
fi
curl -fsS "$url/api/prints/$id/original" | cmp "$photo" -
echo "The original matches byte for byte."
