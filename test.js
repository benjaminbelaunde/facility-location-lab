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
      assert(Math.abs(r.mean - [45.0699, 28.088, 23.3625][i]) < 0.001);
      assert(Math.abs(r.p90 - [74.2973, 61.3385, 47.0208][i]) < 0.001);
    });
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
