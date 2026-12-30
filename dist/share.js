// V1 preserves U.S. links. V2 prefixes country and immutable data version.
// The last digit of each area code encodes demand and site eligibility.
const studyLinks = (() => {
  const data = typeof module !== "undefined" ? require("./countries.js") : datasets;
  const scenarios = ["delivery", "health", "general"];
  const measures = ["study", "bands", "older", "young", "population", "homes", "mix"];
  function check(ok) {
    if (!ok) throw Error("Invalid analysis link");
  }
  function encode(s, d = data.active) {
    const fields = [s.region, s.counties, s.preset, s.kind, s.population,
      s.ages, s.income, s.weights, s.count, s.metric, s.method, s.threshold,
      s.speed, s.objective, s.direction, s.locks, s.layout, s.layer, s.both, s.open];
    if (s.speedUnit === "mph") fields.push("mph");
    if (s.target != null) fields.push({target:s.target});
    const international = d.code !== "US";
    if (international) fields.unshift(d.code, d.version);
    return (international ? "#v2=" : "#v1=") + btoa(JSON.stringify(fields)).replaceAll("+", "-")
      .replaceAll("/", "_").replace(/=+$/, "");
  }
  function decode(hash, d = data.active) {
    const us = d.code === "US";
    check(hash.startsWith(us ? "#v1=" : "#v2=") &&
      /^[A-Za-z0-9_-]+$/.test(hash.slice(4)) && hash.length <= 400000);
    const fields = JSON.parse(atob(hash.slice(4).replaceAll("-", "+").replaceAll("_", "/")));
    check(Array.isArray(fields));
    if (!us) check(fields.shift() === d.code && fields.shift() === d.version);
    let target;
    if (fields.length > 20 && fields.at(-1)?.target != null) {
      target = fields.pop().target;
      check(fields[13] === "coverage" && Number.isFinite(target) && target >= 0.1 &&
        target <= 100 && Number.isInteger(target * 10));
    }
    check((fields.length === 20 ||
      (fields.length === 21 && fields[20] === "mph")));
    const mph = fields[20] === "mph";
    const [region, counties, preset, kind, population, ages, income, weights,
      count, metric, method, threshold, speed, objective, direction, locks,
      layout, layer, both, open] = fields;
    const list = (a, max, valid) => Array.isArray(a) && a.length <= max &&
      new Set(a).size === a.length && a.every(valid);
    const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
    const bands = (a, length) => list(a, length, n => integer(n, 0, length-1)) &&
      (length === 0 || a.length);
    check(typeof region === "string" && (region === "custom" || Object.hasOwn(d.presets, region)));
    check(list(counties, data.maxZones, c => typeof c === "string" && /[0-3]$/.test(c) && (us ? /^\d{6}$/.test(c) : data.token(c.slice(0,-1)))));
    check(new Set(counties.map(c => c.slice(0, -1))).size === counties.length);
    check(counties.some(c => +c.at(-1) & 1) && counties.some(c => +c.at(-1) & 2));
    check(scenarios.includes(preset) && scenarios.includes(kind) && measures.includes(population));
    check(bands(ages, data.ageCount(d)) && bands(income, d.indicator?.labels.length ?? 1));
    check(population !== "study" || us);
    check(population !== "homes" || d.households);
    check(population !== "bands" || d.ages.length);
    check(population !== "older" || d.ages.includes(60));
    check(population !== "young" || (d.ages.includes(20) && d.ages.includes(40)));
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
    check(list(locks, count, id => typeof id === "string" && (us ? /^\d{11}$/.test(id) : data.token(id))));
    check(integer(layout, Math.max(1, locks.length), count) &&
      ["areas", "gaps", "demand"].includes(layer) && typeof both === "boolean" &&
      typeof open === "boolean" && (!open || both));
    return { region, counties, preset, kind, population, ages, income, weights,
      count, metric, method, threshold, speed, objective, direction, locks,
      layout, layer, both, open, ...(target ? {target} : {}), ...(mph ? {speedUnit: "mph"} : {}) };
  }
  return { encode, decode, check };
})();
if (typeof module !== "undefined") module.exports = studyLinks;
