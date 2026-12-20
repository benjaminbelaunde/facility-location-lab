// Offline nationwide audit. Pass --live to download and route real OSM tiles.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const data = require("../dist/countries.js");
const { tilePlan } = require("../dist/network.js");
const solve = require("../dist/solver.js");
const br = data.registry.BR;
const manifest = { ...require("../dist/" + br.roads.manifest), base: br.roads.base };
const catalog = data.catalogFor(br, require("../dist/" + br.catalog));
const areas = {};
assert.match(manifest.version, /^[a-f0-9]{40}$/);
assert.deepEqual(manifest.covered.sort(), Object.keys(catalog).sort());
for (const [id, a] of Object.entries(catalog)) {
  const rows = require("../dist/" + br.directory + a.bundle + ".json")[id];
  areas[id] = rows.map(z => data.zone(br, id, a, z));
}
function study(ids) {
  const rows = ids.flatMap(id => areas[id]);
  const names = ids.map(id => areas[id][0].county);
  const cfg = { area: names, sites: names };
  return { rows, cfg, plan: tilePlan(rows, cfg, manifest) };
}
const unavailable = Object.keys(areas).filter(id => study([id]).plan.error);
const regions = new Set(Object.values(manifest.tiles).flat().map(([file]) => file.split("/")[0]));
assert.deepEqual([...regions].sort(), fs.readFileSync("network/brazil.txt", "utf8").trim().split("\n").sort());
console.log("Municipalities outside the download limits or without tiles:", unavailable);
const studies = {};
for (const [key, p] of Object.entries(br.presets)) {
  const { rows, cfg, plan } = study(p.ids);
  assert(!plan.error, p.name + ": " + plan.error);
  assert.equal(plan.indices.length, rows.length);
  console.log(key, rows.length, "points", plan.files.length, "files", plan.bytes, "bytes");
  studies[key] = { rows, cfg, plan };
}
async function checkRoutes(key) {
  const { rows, cfg, plan } = studies[key];
  const ctx = vm.createContext({
    self: { location: { href: "https://localhost/router.js" } },
    URL, AbortSignal, Blob, DecompressionStream, Response,
    fetch: async (url, options) => url === "routes.wasm"
      ? new Response(fs.readFileSync("dist/routes.wasm")) : fetch(url, options),
  });
  vm.runInContext(fs.readFileSync("dist/router.js", "utf8"), ctx);
  const { cells, missing } = await ctx.route(plan, rows, () => {});
  assert.equal(cells.length, rows.length ** 2);
  assert(cells.some(d => d > 0 && Number.isFinite(d)));
  const roads = { cells, origins: plan.indices, destinations: plan.indices, width: rows.length };
  const config = { ...cfg, count: 3, locks: [], weights: { older: 1 }, objective: "coverage",
    inbound: true, speed: 35, threshold: 30, metric: "min", roadSource: { tiles: plan.files } };
  const result = solve(rows, roads, { ...config, method: "road" });
  const direct = solve(rows, roads, { ...config, method: "direct" });
  assert(result[2].coverage >= result[0].coverage);
  assert(Number.isFinite(direct[2].onRoads.coverage));
  console.log(key, "unmatched", missing, "coverage", result.map(x => x.coverage),
    "unreachable", result[2].unreachable, "direct sites on roads", direct[2].onRoads.coverage);
}
if (process.argv[2] === "--live") (async () => {
  for (const key of Object.keys(studies)) await checkRoutes(key);
})();
