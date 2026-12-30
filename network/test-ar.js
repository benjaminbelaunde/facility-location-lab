// Offline nationwide audit. Pass --live to route the packaged OSM tiles.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const data = require("../dist/countries.js");
const { tilePlan } = require("../dist/network.js");
const solve = require("../dist/solver.js");
const ar = data.registry.AR;
const manifest = { ...require("../dist/" + ar.roads.manifest), base: ar.roads.base };
const catalog = data.catalogFor(ar, require("../dist/" + ar.catalog));
const areas = {};
assert.match(manifest.version, /^osm-\d{8}$/);
assert.deepEqual(manifest.covered.sort(), Object.keys(catalog).sort());
for (const [id, a] of Object.entries(catalog)) {
  const rows = require("../dist/" + ar.directory + id + ".json");
  areas[id] = rows.map(z => data.zone(ar, id, a, z));
}
function study(ids) {
  const rows = ids.flatMap(id => areas[id]);
  const names = ids.map(id => areas[id][0].county);
  const cfg = { area: names, sites: names };
  return { rows, cfg, plan: tilePlan(rows, cfg, manifest) };
}
const unavailable = Object.keys(areas).filter(id => study([id]).plan.error);
assert.equal(Object.keys(catalog).length,527);
assert.equal(new Set(Object.values(catalog).map(a=>a.division)).size,24);
const zones = Object.values(areas).flat();
assert.equal(zones.length,6536);
assert.equal(zones.reduce((n,t)=>n+t.population,0),45618787);
assert.equal(zones.reduce((n,t)=>n+t.homes,0),15932302);
assert.equal(study(ar.presets.caba.ids).rows.reduce((n,t)=>n+t.population,0),3095454);
for (const files of Object.values(manifest.tiles)) for (const [path,bytes] of files)
  assert.equal(fs.statSync("dist/"+ar.roads.base+manifest.version+"/"+path).size,bytes);
assert.deepEqual(unavailable, []);
assert.equal(data.createDatasets("?lab&country=AR").active.code, "AR");
const csv = require("../dist/import.js");
const city = study(ar.presets.caba.ids);
const sample = name => fs.readFileSync("dist/ar/"+name+"-example.csv","utf8");
assert.equal(csv(sample("demand"),city.rows).weights.reduce((a,b)=>a+b),100);
assert.equal(csv.importFacilities(sample("facilities"),city.rows,city.cfg.sites,[]).length,2);
const studies = {};
for (const [key, p] of Object.entries(ar.presets)) {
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
      ? new Response(fs.readFileSync("dist/routes.wasm")) : new Response(fs.readFileSync("dist/"+url)),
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
  assert(result[2].unreachable < 0.01, key);
  if (key === "caba") assert.equal(missing, 0);
  assert(result[2].coverage >= result[0].coverage);
  assert(Number.isFinite(direct[2].onRoads.coverage));
  console.log(key, "unmatched", missing, "coverage", result.map(x => x.coverage),
    "unreachable", result[2].unreachable, "direct sites on roads", direct[2].onRoads.coverage);
}
if (process.argv[2] === "--live") (async () => {
  for (const key of Object.keys(studies)) await checkRoutes(key);
})();
