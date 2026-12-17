#!/bin/bash
set -euo pipefail
root=$PWD
g++ -O3 -std=c++17 network/build.cpp -lz -pthread -o "$RUNNER_TEMP/assemble"
work="$RUNNER_TEMP/roads"
mkdir -p "$work"
git init -q "$work"
cd "$work"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git config user.name 'github-actions[bot]'
git remote add origin "https://github.com/$GITHUB_REPOSITORY.git"
auth=$(git -C "$root" config --get http.https://github.com/.extraheader)
git config http.https://github.com/.extraheader "$auth"
git fetch -q --depth=1 origin road-data
git checkout -q -b road-data FETCH_HEAD
failed=0
for state in $STATES; do
  grep -Fxq -- "$state" "$root/network/states.txt"
  if test -s "$state/index.json"; then continue; fi
  echo "Preparing $state"
  mkdir -p "$state"
  cd "$work/$state"
  if ! curl --connect-timeout 20 -fsSL --retry 3 --retry-all-errors --max-time 3600 \
    --speed-limit 8192 --speed-time 90 --output "$RUNNER_TEMP/source.pbf" \
    -w '%{url_effective}\n' "https://download.geofabrik.de/north-america/us/$state/$state-latest.osm.pbf" > source.txt; then
    echo "::warning::Unavailable extract for $state"
    failed=$((failed+1))
    cd ..
    if test "$failed" -ge 2; then exit 1; fi
    continue
  fi
  osmium tags-filter "$RUNNER_TEMP/source.pbf" w/highway=motorway,trunk,primary,secondary,tertiary,motorway_link,trunk_link,primary_link,secondary_link,tertiary_link,residential,living_street,unclassified -o "$RUNNER_TEMP/roads.pbf" --overwrite
  "$RUNNER_TEMP/assemble" "$RUNNER_TEMP/roads.pbf"
  gzip -n -6 -- *.net
  python3 -c 'import json,glob,os;print(json.dumps({x.split(".")[0]:os.path.getsize(x) for x in glob.glob("*.net.gz")}))' > index.json
  cd ..
  du -sh "$state"
  git add "$state"
  git commit -q -m "Package public driving roads in $state"
  for attempt in {1..10}; do
    git fetch -q origin road-data
    git rebase -q origin/road-data
    if git push -q origin HEAD:road-data; then break; fi
    if test "$attempt" = 10; then exit 1; fi
    sleep 4
  done
done
test "$failed" -eq 0
