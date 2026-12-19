// V1 contains only model inputs and view choices. No map data or computed rows.
// County codes carry two eligibility bits. Locks use stable census tract IDs.
const studyLinks = (() => {
  const scenarios = ["delivery", "health", "general"];
  const measures = ["study", "bands", "older", "young", "population", "homes", "mix"];
  function check(ok) {
    if (!ok) throw Error("Invalid analysis link");
  }
  function encode(s) {
    const fields = [s.region, s.counties, s.preset, s.kind, s.population,
      s.ages, s.income, s.weights, s.count, s.metric, s.method, s.threshold,
      s.speed, s.objective, s.direction, s.locks, s.layout, s.layer, s.both, s.open];
    if (s.speedUnit === "mph") fields.push("mph");
    return "#v1=" + btoa(JSON.stringify(fields)).replaceAll("+", "-")
      .replaceAll("/", "_").replace(/=+$/, "");
  }
  function decode(hash) {
    check(/^#v1=[A-Za-z0-9_-]+$/.test(hash) && hash.length <= 60000);
    const fields = JSON.parse(atob(hash.slice(4).replaceAll("-", "+").replaceAll("_", "/")));
    check(Array.isArray(fields) && (fields.length === 20 ||
      (fields.length === 21 && fields[20] === "mph")));
    const mph = fields[20] === "mph";
    const [region, counties, preset, kind, population, ages, income, weights,
      count, metric, method, threshold, speed, objective, direction, locks,
      layout, layer, both, open] = fields;
    const list = (a, max, valid) => Array.isArray(a) && a.length <= max &&
      new Set(a).size === a.length && a.every(valid);
    const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
    const bands = a => list(a, 5, n => integer(n, 0, 4)) && a.length;
    check(["bay", "nyc", "dc", "portland", "denver", "custom"].includes(region));
    check(list(counties, 4000, c => typeof c === "string" && /^\d{5}[0-3]$/.test(c)));
    check(new Set(counties.map(c => c.slice(0, 5))).size === counties.length);
    check(counties.some(c => +c[5] & 1) && counties.some(c => +c[5] & 2));
    check(scenarios.includes(preset) && scenarios.includes(kind) && measures.includes(population));
    check(bands(ages) && bands(income));
    check(Array.isArray(weights) && weights.length === 4 &&
      weights.every(v => Number.isFinite(v) && v >= 0 && v <= 1000) &&
      (population !== "mix" || weights.some(v => v > 0)));
    check(integer(count, 1, 10) && ["min", "km", "mi"].includes(metric) &&
      ["direct", "road"].includes(method) && Number.isFinite(threshold) &&
      threshold >= (metric === "mi" ? 0.0621 : 0.1) &&
      threshold <= (metric === "mi" ? 1242.7424 : 2000) &&
      Number.isFinite(speed) && speed >= (mph ? 0.6213 : 1) &&
      speed <= (mph ? 93.2057 : 150));
    check(["median", "coverage"].includes(objective) && ["in", "out"].includes(direction));
    check(list(locks, count, id => typeof id === "string" && /^\d{11}$/.test(id)));
    check(integer(layout, Math.max(1, locks.length), count) &&
      ["areas", "gaps", "demand"].includes(layer) && typeof both === "boolean" &&
      typeof open === "boolean" && (!open || both));
    return { region, counties, preset, kind, population, ages, income, weights,
      count, metric, method, threshold, speed, objective, direction, locks,
      layout, layer, both, open, ...(mph ? {speedUnit: "mph"} : {}) };
  }
  return { encode, decode, check };
})();
if (typeof module !== "undefined") module.exports = studyLinks;
