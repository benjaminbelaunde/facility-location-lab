// Build a reproducible tile catalog pinned to a single data commit.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const country = process.argv[2] || "US";
const profiles = {
  US: { branch: "road-data", list: "states", output: "dist/network.json" },
  BR: { branch: "br-road-data", list: "brazil", output: "dist/br/network.json" },
};
if (!Object.hasOwn(profiles, country)) throw Error("Unknown road dataset");
const profile = profiles[country];
const repo = "repos/benjaminbelaunde/facility-location-lab";
const revision = execFileSync("gh", [
  "api", repo + "/git/ref/heads/" + profile.branch, "--jq", ".object.sha",
], { encoding: "utf8" }).trim();
if (!/^[a-f0-9]{40}$/.test(revision)) throw Error("Invalid road revision");
const tree = JSON.parse(
  execFileSync(
    "gh",
    [
      "api",
      repo + "/git/trees/" + revision + "?recursive=1",
    ],
    { maxBuffer: 16000000 },
  ),
);
if (tree.truncated) throw Error("Incomplete tile listing");
const states = fs.readFileSync("network/" + profile.list + ".txt", "utf8").trim().split("\n");
const fips =
  "01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(
    " ",
  );
const tiles = {},
  available = new Set();
for (const { path, size } of tree.tree) {
  const m = path.match(/^([a-z-]+)\/(-?\d+_-?\d+)\.net\.gz$/);
  if (!m) continue;
  const [, state, key] = m;
  if (!states.includes(state) || !size) throw Error(path);
  available.add(state);
  (tiles[key] ??= []).push([path, size]);
}
const missing = states.filter((state) => !available.has(state));
console.log(
  available.size,
  "of", states.length, "regions covered;",
  Object.keys(tiles).length,
  "tile locations. Missing:",
  missing.join(" "),
);
// New country profiles use the portable area IDs. Require the entire archive
// so that a route across a regional boundary includes both fragments.
if (country !== "US" && missing.length) throw Error("Incomplete road archive");
const covered = country === "US"
  ? fips.filter((id, i) => available.has(states[i]))
  : Object.keys(require("../dist/" + require("../dist/countries.js").registry[country].catalog));
fs.writeFileSync(
  profile.output,
  JSON.stringify({
    version: revision,
    covered,
    tiles,
    pending: country === "US" ? Object.fromEntries(
      fips.flatMap((id, i) =>
        available.has(states[i]) ? [] : [[id, states[i]]],
      ),
    ) : undefined,
  }),
);
