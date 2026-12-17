// Audit geography eligibility and transfer estimates without fetching graphs.
const fs = require("node:fs");
const { tilePlan } = require("../dist/network.js");
const catalog = require("../dist/us/catalog.json");
const manifest = require("../dist/network.json");
const skipped = [],
  sizes = [];
for (const [id, county] of Object.entries(catalog)) {
  if (!manifest.covered.includes(id.slice(0, 2))) continue;
  const points = JSON.parse(fs.readFileSync("dist/us/" + id + ".json")).map(
    ([id, x, y]) => ({ id, x: x > 0 ? x - 360 : x, y, county: id.slice(0, 5) }),
  );
  const plan = tilePlan(points, { area: [id], sites: [id] }, manifest);
  if (plan.error) skipped.push([id, county.name, plan.error]);
  else sizes.push([plan.bytes, id, county.name]);
}
sizes.sort(([a], [b]) => a - b);
console.log(
  "Covered states + DC:",
  manifest.covered.length,
  "eligible counties:",
  sizes.length,
  "skipped:",
  skipped.length,
);
console.log(
  "Compressed size in bytes at p50, p90, max:",
  [0.5, 0.9, 1].map((f) => sizes[Math.floor((sizes.length - 1) * f)]),
);
if (skipped.length) console.log(skipped.slice(0, 10));
if (
  manifest.covered.length !== 51 ||
  skipped.some(([id]) => catalog[id].count > 1)
)
  process.exitCode = 1;
