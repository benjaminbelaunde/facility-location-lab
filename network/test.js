const assert = require("node:assert/strict");
const fs = require("node:fs");
const { matrix, buildCSR, snap, tileBytes } = require("../dist/router.js");
const { tilePlan } = require("../dist/network.js");
const engine = new WebAssembly.Instance(
  new WebAssembly.Module(fs.readFileSync("dist/routes.wasm")),
).exports;
const noop = () => {};
let seed = 311;
function rnd(max) {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed % max;
}
for (let test = 0; test < 20; test++) {
  const n = 28 + test;
  const expected = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)),
  );
  const edges = [];
  let m = 0;
  for (let j = 0; j < 4 * n; j++) {
    const u = rnd(n - 1),
      v = rnd(n - 1),
      d = rnd(3),
      c = 1 + rnd(500000);
    edges.push(u, v, (c << 2) | d);
    if (d !== 2) {
      expected[u][v] = Math.min(expected[u][v], c);
      m++;
    }
    if (d !== 1) {
      expected[v][u] = Math.min(expected[v][u], c);
      m++;
    }
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        expected[i][j] = Math.min(
          expected[i][j],
          expected[i][k] + expected[k][j],
        );
  const graph = { n, m, tiles: [edges] };
  const vertices = [...expected.keys(), -1, 2];
  const result = matrix(engine, graph, buildCSR(engine, graph), vertices, noop);
  vertices.forEach((i, a) =>
    vertices.forEach((j, b) =>
      assert.equal(
        result[a * vertices.length + b],
        i < 0 || j < 0 ? Infinity : Math.fround(expected[i][j] / 10000),
      ),
    ),
  );
}
const graph = {
  n: 2,
  m: 2,
  tiles: [[0, 1, 40]],
  longitude: [-970000000, -971000000],
  latitude: [300000000, 300000000],
};
assert.deepEqual(
  snap(
    [
      { x: -97, y: 30 },
      { x: -98, y: 30 },
    ],
    graph,
    buildCSR(engine, graph),
  ),
  [0, -1],
);
const east = { ...graph, longitude: [970000000, 971000000] };
assert.deepEqual(snap([{ x: 97, y: 30 }], east, buildCSR(engine, east)), [0]);
const manifest = {
  version: "test",
  covered: ["48"],
  tiles: {
    "-195_60": [
      ["a", 120],
      ["b", 100],
    ],
    "-194_60": [["c", 90]],
    "-198_67": [["d", 5]],
  },
};
const cfg = { area: ["Test"], sites: ["Test"] };
const points = [{ id: "48000", county: "Test", x: -97, y: 30 }];
assert.equal(tilePlan(points, cfg, manifest).bytes, 310);
assert(tilePlan(points, cfg, null).error);
assert(
  tilePlan(points, cfg, {
    ...manifest,
    tiles: { "-195_60": [["a", 41000000]] },
  }).error,
);
console.log(
  "Route matrix matches Floyd–Warshall for 20 directed graphs. Snap, buffer and download checks passed.",
);
