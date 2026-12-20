// Artificial data, deliberately outside the published site.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const descriptor = {
  code: "CL", version: "test1", name: "Synthetic study", locale: "es-CL",
  source: "Test only", notes: "Artificial populations and boundaries.",
  area: "comuna", areas: "comunas", division: "region", zone: "zone",
  catalog: "cl/catalog.json", directory: "cl/", ages: [0, 15, 65],
  households: false,
  presets: { metro: { name: "Test metro", ids: ["C-A", "C-B"], tiled: true } },
};
const area = { division: "Test", roadKey: "RM", count: 1, size: 200, places: [] };
const zone = (id, x, bands) => ({
  id, population: 10, bands, point: [x, -33.4],
  paths: [[[x-.02,-33.42],[x+.02,-33.42],[x+.02,-33.38],[x-.02,-33.38]]],
});
const files = {
  "cl/catalog.json": {
    "C-A": { ...area, name: "Área A" },
    "C-B": { ...area, name: "Área B" },
  },
  "cl/C-A.json": [zone("Z-7", -70.6, [3,5,2])],
  "cl/C-B.json": [zone("T9", -70.4, [6,3,1])],
};
const source = name => fs.readFileSync("dist/" + name + ".js", "utf8");
const { createDatasets, registry } = require("./dist/countries.js");

// Check all published portable datasets, including areas outside presets.
function validateAssets(d, read) {
  const catalog = d.catalogFor(d.active, read(d.active.catalog));
  const ids = new Set(), names = new Set(), files = new Map();
  for (const [id, entry] of Object.entries(catalog)) {
    const key = entry.bundle ?? id;
    if (!files.has(key)) files.set(key, read(d.active.directory + key + ".json"));
    const zones = entry.bundle ? files.get(key)[id] : files.get(key);
    assert.equal(zones.length, entry.count, id);
    const name = entry.name + ", " + entry.division;
    assert(!names.has(name), "Duplicate area " + name);
    names.add(name);
    for (const z of zones) {
      const row = d.zone(d.active, id, entry, z);
      assert(!ids.has(row.id), "Duplicate zone " + row.id);
      ids.add(row.id);
    }
  }
}

async function test() {
  for (const code of Object.keys(registry)) {
    if (code !== "US") validateAssets(createDatasets("?lab&country=" + code),
      path => JSON.parse(fs.readFileSync("dist/" + path, "utf8")));
  }
  const br = createDatasets("?lab&country=BR");
  const requests = [];
  const brazil = vm.createContext({
    datasets: br, window: {}, atob, btoa,
    fetch: async path => {
      requests.push(path);
      return new Response(fs.readFileSync("dist/" + path));
    },
  });
  for (const name of ["regions", "solver", "share"]) vm.runInContext(source(name), brazil);
  const metro = (await brazil.regionalData("sp")).rows;
  assert.equal(requests.length, 2);
  assert.equal(metro.length, 162);
  const city = metro.filter(z => z.areaId === "3550308");
  assert.equal(city.length, 96);
  assert.equal(city.reduce((s,z) => s + z.population, 0), 11451999);
  for (const z of city) assert.equal(z.older, z.bands[9] + z.bands[10]);
  const options = {
    area: [city[0].county], sites: [city[0].county], weights: { older: 1 },
    method: "direct", metric: "km", threshold: 5, objective: "coverage", count: 2, locks: [],
  };
  const results = brazil.solve(city, null, options);
  assert(results[1].coverage >= results[0].coverage && results[0].coverage > 0);
  const d = createDatasets("?lab&country=CL", { CL: descriptor });
  validateAssets(d, path => files[path]);
  const ctx = vm.createContext({
    datasets: d, window: {}, atob, btoa,
    fetch: async path => {
      assert(Object.hasOwn(files, path), "Unexpected asset " + path);
      return new Response(JSON.stringify(files[path]));
    },
  });
  const run = script => vm.runInContext(script, ctx);
  for (const name of ["regions", "network", "solver", "share"]) run(source(name));
  assert.equal(d.active.code, "CL");
  const { rows, pack } = await ctx.regionalData("metro");
  assert.equal(pack, undefined);
  await ctx.demographics(rows);
  assert.equal(rows[0].areaId, "C-A");
  assert.equal(rows[0].older, undefined);
  assert.equal(rows[1].incomeBand, 0);
  assert(ctx.fitRegion(rows).every(Number.isFinite));
  const names = rows.map(t => t.county);
  const cfg = {
    area: names, sites: names, weights: { bands: 1 }, ageBands: [0], incomeBands: [0],
    method: "direct", metric: "km", threshold: 1, objective: "coverage", count: 2, locks: [],
  };
  const layouts = ctx.solve(rows, null, cfg);
  assert.equal(layouts[0].chosen[0], 1);
  assert.equal(layouts[0].coverage, 6/9);
  assert.equal(layouts[1].coverage, 1);
  assert(ctx.tilePlan(rows, cfg, null).error);
  const plan = ctx.tilePlan(rows, cfg, {
    covered: ["RM"], version: "rev", base: "https://example.org/",
    tiles: { "-142_-67": [["a", 20]] },
  });
  assert.equal(plan.bytes, 20);
  assert.equal(plan.base, "https://example.org/");
  const links = run("studyLinks");
  const state = {
    region: "metro", counties: ["C-A3","C-B3"], preset: "general", kind: "general",
    population: "bands", ages: [0], income: [0], weights: [1,0,0,0], count: 2,
    metric: "km", method: "direct", threshold: 1, speed: 35, objective: "coverage",
    direction: "in", locks: ["T9"], layout: 2, layer: "areas", both: false, open: false,
  };
  const brState = { ...state, region: "custom", counties: ["35503083"], locks: [city[0].id],
    ages: Array.from({length:12}, (_, i) => i) };
  const brLinks = vm.runInContext("studyLinks", brazil);
  assert.deepEqual(structuredClone(brLinks.decode(brLinks.encode(brState))), brState);
  const hash = links.encode(state);
  assert.deepEqual(structuredClone(links.decode(hash)), state);
  for (const change of [{code:"AR"}, {version:"test2"}, {code:"US"}])
    assert.throws(() => links.decode(hash, {...descriptor,...change}));
  assert.throws(() => links.decode(links.encode({...state,population:"homes"})));
  const z = files["cl/C-A.json"][0];
  const variant = { ...descriptor, ages: [], indicator: {
    name: "Test index", labels: ["High","Unknown"], help: "Zone classification",
  }};
  assert.equal(d.zone(d.validate(variant), "C-A", area, {...z,bands:[]}).incomeBand, 1);
  assert.throws(() => d.zone(descriptor, "C-A", area, {...z,population:9}), /age totals/);
  assert.throws(() => d.zone(descriptor, "C-A", area, {...z,point:[0,100]}), /geometry/);
  assert.throws(() => d.catalogFor(descriptor, {}), /preset coverage/);
  files["cl/C-B.json"][0].id = z.id;
  await assert.rejects(ctx.regionalData("metro"), /duplicate zone/);
  console.log("International catalog, demand, solver, roads and shared links passed");
}
module.exports = { test };
if (require.main === module) test();
