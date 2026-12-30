const assert = require("node:assert/strict");
const fs = require("node:fs");
const solve = require("./dist/solver.js");
for (const region of ["bay", "portland"]) {
  const rows = require("./dist/" + region + ".json");
  const bytes = fs.readFileSync("dist/" + region + ".bin");
  const roads = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / 4,
  );
  assert.equal(roads.length, rows.length ** 2);
  const area = [...new Set(rows.map((t) => t.county))];
  const config = {
    area,
    sites: area,
    threshold: 50,
    metric: "km",
    inbound: false,
    count: 3,
    locks: [],
    weights: region === "bay" ? { study: 1 } : { homes: 1 },
    objective: "median",
  };
  console.time(region);
  const layouts = solve(rows, roads, config);
  console.timeEnd(region);
  console.log(
    area,
    layouts.map((r) => [r.mean, r.p90, r.coverage, r.chosen]),
  );
  if (region === "bay")
    layouts.forEach((r, i) => {
      assert(Math.abs(r.mean - [45.1585, 28.2309, 23.4560][i]) < 0.001);
      assert(Math.abs(r.p90 - [73.7005, 60.2106, 45.7633][i]) < 0.001);
    });
  if (region === "bay") {
    const sm = rows.findIndex(t => t.id === "06081613501");
    assert(rows[sm].roadMatch.inZone && rows[sm].roadMatch.offsetM <= 5000);
    for (let i = 0; i < rows.length; i++) {
      if (!rows[i].site) continue;
      for (let j = 0; j < rows.length; j++) {
        if (!rows[j].population) continue;
        assert(Number.isFinite(roads[i*rows.length+j]) && Number.isFinite(roads[j*rows.length+i]));
      }
    }
    const demo = require("./dist/demographics/06.json");
    const filtered = rows.map(t => ({
      ...t, bands: demo[t.id].slice(1), incomeBand: Number(demo[t.id][0] >= 150000),
    }));
    const locks = ["06075016900","06085505600","06013338203","06081610202","06001450743"]
      .map(id => rows.findIndex(t => t.id === id));
    const study = {...config, count:5, method:"road", weights:{bands:1}, ageBands:[1,2], incomeBands:[1]};
    for (const fixed of [locks, []]) {
      const row = solve(filtered,roads,{...study,locks:fixed}).at(-1);
      assert.equal(row.unreachable,0);
      assert(Math.abs(row.records.find(r=>r.i===sm).d - 22.608) < .001);
      assert(row.records.filter(r=>rows[r.i].county==="San Mateo").every(r=>r.d<=50));
    }
  }
  const fixed = layouts[0].chosen[0];
  const health = solve(rows, roads, {
    ...config,
    locks: [fixed],
    threshold: 30,
    speed: 35,
    metric: "min",
    inbound: true,
    weights: { older: 1 },
    objective: "coverage",
  });
  console.log(health.map((r) => [r.coverage, r.unreachable]));
  health.forEach((r, i) => {
    assert(r.chosen.includes(fixed));
    if (i) assert(r.coverage >= health[i - 1].coverage);
    const reached = rows.reduce(
      (n, t, k) =>
        n +
        (r.chosen.some((j) => roads[k * rows.length + j] <= 17.5)
          ? t.older
          : 0),
      0,
    );
    assert(
      Math.abs(r.coverage - reached / rows.reduce((s, t) => s + t.older, 0)) <
        1e-8,
    );
  });
}

// Exhaustive two-site reference with a disconnected demand point.
const sample = [1, 3, 5, 2, 1].map((population, i) => ({
  population,
  county: "A",
  site: i < 4,
}));
const roads = Float32Array.from([
  0,
  1,
  6,
  9,
  Infinity,
  2,
  0,
  5,
  8,
  Infinity,
  8,
  6,
  0,
  3,
  Infinity,
  12,
  10,
  4,
  0,
  Infinity,
  Infinity,
  Infinity,
  Infinity,
  Infinity,
  0,
]);
for (const objective of ["coverage", "median"]) {
  const config = {
    area: ["A"],
    sites: ["A"],
    metric: "km",
    threshold: 3,
    objective,
    weights: { population: 1 },
    locks: [],
    count: 2,
    inbound: false,
  };
  const result = solve(sample, roads, config)[1];
  const value = (a, b) =>
    sample.reduce((sum, t, i) => {
      const distance = Math.min(roads[5 * a + i], roads[5 * b + i]);
      return (
        sum +
        t.population *
          (objective === "coverage"
            ? Number(distance > 3)
            : Math.min(distance, 25))
      );
    }, 0);
  assert.equal(
    value(...result.chosen),
    Math.min(
      value(0, 1),
      value(0, 2),
      value(0, 3),
      value(1, 2),
      value(1, 3),
      value(2, 3),
    ),
  );
  assert(Math.abs(result.unreachable - 1 / 12) < 1e-10);
}

const pair = [
  { x: 0, y: 0, county: "A", population: 1, site: true },
  { x: 1, y: 0, county: "A", population: 1, site: true },
];
const example = {
  area: ["A"],
  sites: ["A"],
  metric: "km",
  threshold: 112,
  objective: "median",
  weights: { population: 1 },
  locks: [0],
  count: 1,
  inbound: false,
  method: "direct",
};
const direct = solve(pair, null, example)[0];
assert(Math.abs(direct.p90 - 111.195) < 0.001);
assert.equal(direct.coverage, 1);
const compared = solve(pair, [0, 130, 140, 0], example)[0];
assert.equal(compared.onRoads.coverage, 0.5);
assert.equal(compared.onRoads.mean, 65);
const catalog = require("./dist/us/catalog.json");
assert.equal(new Set(Object.values(catalog).map((c) => c.state)).size, 51);
for (const [id, entry] of Object.entries(catalog)) {
  const bytes = fs.readFileSync("dist/us/" + id + ".json");
  assert.equal(bytes.length, entry.size);
  const records = JSON.parse(bytes);
  assert.equal(records.length, entry.count);
  assert(
    records.every(
      (t) =>
        t[0].startsWith(id) &&
        t[7].length &&
        t.slice(3, 7).every((n) => n >= 0),
    ),
  );
}

// Census filters preserve totals and align with the original age groups.
for (const id of Object.keys(catalog)) {
  const state = require("./dist/demographics/" + id.slice(0, 2) + ".json");
  for (const [key, x, y, total, older, young] of require(
    "./dist/us/" + id + ".json",
  )) {
    const [income, ...bands] = state[key];
    assert(income === null || income > 0);
    assert.equal(
      bands.reduce((a, b) => a + b, 0),
      total,
    );
    assert.equal(bands[1], young);
    assert.equal(bands[3] + bands[4], older);
  }
}
const filtered = solve(
  pair.map((t, i) => ({ ...t, bands: [1, i + 1], incomeBand: i })),
  null,
  {
    ...example,
    locks: [],
    weights: { bands: 1 },
    ageBands: [1],
    incomeBands: [1],
  },
)[0];
assert.deepEqual(filtered.chosen, [1]);
assert.deepEqual(
  filtered.records.map((r) => r.i),
  [1],
);
const { roadPlan, roadsFor } = require("./dist/regions.js");
async function checkBlocks() {
  const read = async (path) => ({
    arrayBuffer: async () =>
      Uint8Array.from(fs.readFileSync("dist/" + path)).buffer,
  });
  for (const pack of ["bay", "portland"]) {
    const rows = require("./dist/" + pack + ".json");
    const names = [...new Set(rows.map((t) => t.county))];
    const matrix = new Float32Array(
      await (await read(pack + ".bin")).arrayBuffer(),
    );
    if (pack === "bay") {
      const demo = require("./dist/example.json");
      for (const method of ["road", "direct"]) {
        const saved = method === "road" ? demo.layouts : demo.alternate;
        assert.deepEqual(
          JSON.parse(
            JSON.stringify(solve(rows, matrix, { ...demo.config, method })),
          ),
          saved,
        );
      }
    }
    for (const county of names) {
      const cfg = {
        ...example,
        method: "road",
        locks: [],
        sites: [county],
        area: names,
      };
      const plan = roadPlan(rows, pack, cfg);
      const subset = await roadsFor(plan, null, read);
      assert.equal(subset.cells.byteLength, plan.bytes);
      for (let i = 0; i < rows.length; i++)
        if (rows[i].county === county)
          for (let j = 0; j < rows.length; j++)
            assert.equal(
              subset.cells[
                subset.origins[i] * subset.width + subset.destinations[j]
              ],
              matrix[i * rows.length + j],
            );
    }
    for (const inbound of [true, false]) {
      const cfg = {
        ...example,
        method: "road",
        locks: [],
        sites: names.slice(0, 1),
        area: names.slice(1),
        inbound,
      };
      const subset = await roadsFor(roadPlan(rows, pack, cfg), null, read);
      assert.deepEqual(solve(rows, subset, cfg), solve(rows, matrix, cfg));
    }
  }
  console.log("Census, Intro and road subset checks passed");
}
checkBlocks().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

const links = require("./dist/share.js");
const schools = {
  region: "custom", counties: ["360053","360473","360613","360813"],
  preset: "general", kind: "general", population: "bands",
  ages: [0], income: [0], weights: [1,1,1,1], count: 4,
  metric: "min", method: "road", threshold: 15, speed: 30,
  objective: "coverage", direction: "in", locks: [], layout: 4,
  layer: "gaps", both: true, open: false,
};
assert(fs.readFileSync("dist/tutorial.html","utf8").includes("?lab" + links.encode(schools)));
for (const view of [schools, {...schools, preset:"health", population:"mix",
  weights:[0.5,0,1,10], counties:["360051","360472"], locks:["36047029300"],
  layout:2, layer:"areas", method:"direct", open:true}]) {
  assert.deepEqual(links.decode(links.encode(view)), view);
}
for (const bad of [{count:11}, {layout:0}, {speed:0}, {ages:[]}, {region:"__proto__"},
  {counties:["360053","360051"]}, {locks:["invalid"]}, {threshold:Infinity}])
  assert.throws(() => links.decode(links.encode({...schools, ...bad})));
for (const hash of ["#v2=test", "#v1=bad!", "#v1=YWJj"]) assert.throws(() => links.decode(hash));

const { packages, packageFor, MAX_TRACTS } = require("./dist/regions.js");
const nyc = packages.nyc;
assert.equal(nyc.ids.length, 12);
assert.equal(new Set(nyc.ids).size, 12);
assert(nyc.ids.reduce((n, id) => n + catalog[id].count, 0) <= MAX_TRACTS);
assert.equal(packageFor(nyc.ids), undefined);
assert.equal(packageFor(["36061"]), undefined);
assert.equal(packageFor(["06001"]), "bay");
const metro = { ...schools, region: "nyc", counties: nyc.ids.map(id => id + "3") };
assert.deepEqual(links.decode(links.encode(metro)), metro);

// Keep site selection, coverage and road evaluations invariant under conversion.
const mile = 1.609344;
for (const method of ["direct", "road"]) {
  for (const objective of ["median", "coverage"]) {
    const trials = [0, 10 * mile, 12 * mile, 0];
    const run = (metric, threshold, speed, speedUnit) =>
      solve(pair, trials, { ...example, method, objective, metric, threshold, speed, speedUnit })[0];
    const km = run("km", 10 * mile);
    const mi = run("mi", 10);
    assert.deepEqual(mi.chosen, km.chosen);
    assert.equal(mi.coverage, km.coverage);
    assert.equal(mi.p90, km.p90 / mile);
    assert.equal(mi.mean, km.mean / mile);
    assert.equal(mi.records[1].d, km.records[1].d / mile);
    if (method === "direct") {
      assert.equal(mi.onRoads.mean, 5);
      assert.equal(mi.onRoads.coverage, 1);
    }
    const timed = run("min", 20, 30, "mph");
    assert.deepEqual(timed, run("min", 20, 30 * mile, "km/h"));
    if (method === "road") {
      assert.equal(timed.coverage, 1);
      assert.equal(run("min", 19, 30, "mph").coverage, 0.5);
    }
  }
}
for (const state of [{...schools, metric:"mi", threshold:7.5},
  {...schools, speedUnit:"mph", speed:30.5}])
  assert.deepEqual(links.decode(links.encode(state)), state);
assert.equal(links.encode({...schools, speedUnit:"km/h"}), links.encode(schools));
console.log("Miles, mph, shared links and legacy units passed");
require("./test-countries.js").test();
const locationEmail = require("./dist/requests.js");
const request = locationEmail("test@example.org", "  Córdoba & São Paulo? ", "Roads\n&bcc=another@example.org");
const draftUrl = new URL(request.href);
assert.equal(draftUrl.pathname, "test@example.org");
assert.deepEqual([...draftUrl.searchParams.keys()], ["subject", "body"]);
assert.equal(draftUrl.searchParams.get("body"), request.body);
assert(request.body.includes("Córdoba & São Paulo?"));
assert(!locationEmail("test@example.org", "Lima", "").body.includes("undefined"));

require("./test-import.js");

const planning = require("./dist/planning.js");
for (const speedUnit of ["mph",undefined]) {
  const state={...schools,target:95.5,...(speedUnit ? {speedUnit} : {})};
  assert.deepEqual(links.decode(links.encode(state)),state);
}
for (const target of [0,100.1,95.55,"95"]) {
  assert.throws(()=>links.decode(links.encode({...schools,target})));
}
const profile = {mass:[.5,.25,.15,.1], total:1, totals:{uploaded:200}};
const stats = planning.byFacility({
  chosen:[8,3,5], records:[
    {assigned:8,i:0,d:2}, {assigned:8,i:1,d:8},
    {assigned:3,i:2,d:5}, {assigned:-1,i:3,d:Infinity},
  ],
},profile,{measure:"uploaded",threshold:5});
assert.deepEqual(stats.map(s=>s.assigned),[150,30,0]);
assert.deepEqual(stats.map(s=>s.mean),[4,5,null]);
assert.deepEqual(stats.map(s=>s.coverage),[2/3,1,null]);
assert.equal(stats[0].share,.75);
assert.equal(planning.firstMeeting([{coverage:.94999},{coverage:.95}],95),1);
assert.equal(planning.firstMeeting([{coverage:.9999}],100),-1);
assert.equal(planning.firstMeeting([{coverage:.9999999999999999}],100),0);
{
  const bay = require("./dist/bay.json");
  const file = fs.readFileSync("dist/bay.bin");
  const roads = new Float32Array(file.buffer,file.byteOffset,file.length/4);
  const cfg = {...require("./dist/example.json").config, count:10,
    objective:"coverage",measure:"population",weights:{population:1}};
  const rows = solve(bay,roads,cfg);
  const hit = planning.firstMeeting(rows,95);
  assert(hit>0);
  const locked = solve(bay,roads,{...cfg,count:hit+2,locks:rows[hit].chosen});
  assert.equal(planning.firstMeeting(locked,95),0);
  const population = bay.reduce((sum,t)=>sum+t.population,0);
  const facilities = planning.byFacility(rows[hit],{
    mass:bay.map(t=>t.population),total:population,totals:{population},
  },cfg);
  assert(Math.abs(facilities.reduce((sum,t)=>sum+t.share*t.coverage,0)-rows[hit].coverage)<1e-9);
  console.log("95% Bay target, all residents:",rows[hit].chosen.length, rows[hit].coverage);
}
