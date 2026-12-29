// Derive a lightweight playable example and lossless county-to-county blocks.
const fs = require("node:fs"),
  solve = require("./dist/solver.js");
for (const pack of ["bay", "portland"]) {
  const rows = require("./dist/" + pack + ".json");
  const bytes = fs.readFileSync("dist/" + pack + ".bin");
  const matrix = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    rows.length ** 2,
  );
  const groups = new Map();
  rows.forEach(({ id }, i) => {
    const key = id.slice(0, 5);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  fs.mkdirSync("dist/roads", { recursive: true });
  for (const [a, from] of groups)
    for (const [b, to] of groups) {
      const block = new Float32Array(from.length * to.length);
      let k = 0;
      for (const i of from)
        for (const j of to) block[k++] = matrix[i * rows.length + j];
      fs.writeFileSync("dist/roads/" + a + "-" + b + ".bin", block);
    }
  if (pack === "bay") {
    const area = [...new Set(rows.map((t) => t.county))].sort();
    const config = {
      area,
      sites: area,
      threshold: 50,
      metric: "km",
      inbound: false,
      count: 3,
      locks: [],
      weights: { study: 1 },
      objective: "median",
      method: "road",
      scenario: "delivery",
      region: pack,
      measure: "study",
      speed: 35,
      countyIds: [...groups.keys()],
      version: "2026.12.29",
      demandLabel: "Ages 20–39 · income adjusted",
    };
    const layouts = solve(rows, matrix, config);
    const alternate = solve(rows, matrix, { ...config, method: "direct" });
    fs.writeFileSync(
      "dist/example.json",
      JSON.stringify({ config, layouts, alternate }),
    );
  }
}
