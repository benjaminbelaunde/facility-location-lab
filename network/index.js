// Build a reproducible tile catalog pinned to a single data commit.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const tree = JSON.parse(
  execFileSync(
    "gh",
    [
      "api",
      "repos/benjaminbelaunde/facility-location-lab/git/trees/road-data?recursive=1",
    ],
    { maxBuffer: 16000000 },
  ),
);
if (tree.truncated) throw Error("Incomplete tile listing");
const states = fs.readFileSync("network/states.txt", "utf8").trim().split("\n");
const fips =
  "01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(
    " ",
  );
const tiles = {},
  available = new Set();
for (const { path, size } of tree.tree) {
  const m = path.match(/^([a-z-]+)\/(-?\d+_\d+)\.net\.gz$/);
  if (!m) continue;
  const [, state, key] = m;
  if (!states.includes(state) || !size) throw Error(path);
  available.add(state);
  (tiles[key] ??= []).push([path, size]);
}
const missing = states.filter((state) => !available.has(state));
console.log(
  available.size,
  "of 51 regions covered;",
  Object.keys(tiles).length,
  "tile locations. Missing:",
  missing.join(" "),
);
const covered = fips.filter((id, i) => available.has(states[i]));
fs.writeFileSync(
  "dist/network.json",
  JSON.stringify({
    version: tree.sha,
    covered,
    tiles,
    pending: Object.fromEntries(
      fips.flatMap((id, i) =>
        available.has(states[i]) ? [] : [[id, states[i]]],
      ),
    ),
  }),
);
