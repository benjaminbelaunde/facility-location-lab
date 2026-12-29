// The matrix is row-major, from origin tract to destination tract, in km.
function greatCircle(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.y - b.y) * rad) / 2) ** 2 +
    Math.cos(a.y * rad) *
      Math.cos(b.y * rad) *
      Math.sin(((a.x - b.x) * rad) / 2) ** 2;
  return 12742.0176 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function demandProfile(tracts, config) {
  const { weights, ageBands, incomeBands } = config;
  const size = tracts.length;
  const value = (t, key) =>
    key === "bands" ? ageBands.reduce((n, b) => n + t.bands[b], 0) : t[key];
  const demand = tracts
    .map((_, i) => i)
    .filter(
      (i) =>
        config.area.includes(tracts[i].county) &&
        (config.measure === "uploaded"
          ? tracts[i].uploaded > 0
          : !incomeBands || incomeBands.includes(tracts[i].incomeBand)),
    );
  const totals = {};
  const mass = new Float64Array(size);
  for (const [key, weight] of Object.entries(weights)) {
    if (!weight) continue;
    const total = demand.reduce((sum, i) => sum + value(tracts[i], key), 0);
    totals[key] = total;
    if (!total)
      throw Error("Select areas with positive demand for each weight.");
    for (const i of demand) mass[i] += (weight * value(tracts[i], key)) / total;
  }
  const total = mass.reduce((a, b) => a + b, 0);
  if (!total || !demand.length)
    throw Error("Choose a population and at least one demand area.");
  return { mass, total, demand, totals };
}
const KM_PER_MILE = 1.609344;
function solve(tracts, roads, config) {
  // Optimize in the original units so unit changes cannot affect penalties or ties.
  if (config.metric === "mi") {
    const rows = solve(tracts, roads, {
      ...config, metric: "km", threshold: config.threshold * KM_PER_MILE,
    });
    for (const row of rows) {
      row.mean /= KM_PER_MILE;
      row.p90 /= KM_PER_MILE;
      if (row.onRoads) row.onRoads.mean /= KM_PER_MILE;
      for (const record of row.records) record.d /= KM_PER_MILE;
    }
    return rows;
  }
  const {
    metric,
    inbound,
    objective,
    threshold,
    speed,
    locks,
    count,
    weights,
  } = config;
  const size = tracts.length;
  const { mass, total, demand } = demandProfile(tracts, config);
  const candidates = tracts
    .map((_, i) => i)
    .filter((i) => tracts[i].site && config.sites.includes(tracts[i].county))
    .filter(
      (i) =>
        !config.roadSource?.tiles ||
        !roads?.cells ||
        Number.isFinite(
          roads.cells[roads.origins[i] * roads.width + roads.destinations[i]],
        ),
    );
  if (
    config.roadSource?.tiles &&
    (count > candidates.length || locks.some((i) => !candidates.includes(i)))
  )
    throw Error(
      "Choose fewer facilities or unlock sites without a road match.",
    );
  if (
    count < locks.length ||
    count > candidates.length ||
    locks.some((i) => !candidates.includes(i))
  )
    throw Error(
      "Check the facility count, locked sites and eligible areas.",
    );
  const kmh = config.speedUnit === "mph" ? speed * KM_PER_MILE : speed;
  const scale = metric === "min" ? 60 / kmh : 1;
  const roadDistance = roads?.cells
    ? (i, j) =>
        roads.cells[roads.origins[i] * roads.width + roads.destinations[j]]
    : (i, j) => roads[i * size + j];
  const trip = (j, i) => (inbound ? roadDistance(i, j) : roadDistance(j, i));
  const distance = (j, i) =>
    (config.method === "direct"
      ? greatCircle(tracts[i], tracts[j])
      : trip(j, i)) * scale;
  const costs = new Map();
  let maximum = 0;
  for (const j of candidates) {
    const row = Float64Array.from(demand, (i) => distance(j, i));
    for (const d of row) if (Number.isFinite(d)) maximum = Math.max(maximum, d);
    costs.set(j, row);
  }
  for (const row of costs.values()) {
    for (let k = 0; k < row.length; k++) {
      if (objective === "coverage") row[k] = Number(row[k] > threshold);
      else if (!Number.isFinite(row[k])) row[k] = maximum * 2 + 1;
    }
  }
  const chosen = locks.slice();
  const layouts = [];
  function improve(remove, best) {
    const remaining = chosen.filter((_, index) => index !== remove);
    const current = new Float64Array(demand.length).fill(Infinity);
    for (const site of remaining) {
      const row = costs.get(site);
      for (let k = 0; k < current.length; k++)
        current[k] = Math.min(current[k], row[k]);
    }
    for (const [site, row] of costs) {
      if (chosen.includes(site)) continue;
      let score = 0;
      for (let k = 0; k < row.length; k++)
        score += Math.min(current[k], row[k]) * mass[demand[k]];
      if (score < best.score - 1e-10) best = { site, remove, score };
    }
    return best;
  }
  function roadMetrics() {
    let covered = 0,
      reached = 0,
      sum = 0;
    for (const i of demand) {
      let d = Infinity;
      for (const j of chosen) d = Math.min(d, trip(j, i) * scale);
      if (d <= threshold) covered += mass[i];
      if (isFinite(d)) {
        reached += mass[i];
        sum += mass[i] * d;
      }
    }
    return { mean: sum / reached, coverage: covered / total };
  }
  function summarize() {
    let covered = 0,
      reached = 0,
      sum = 0;
    const records = demand.map((i) => {
      let d = Infinity,
        assigned = -1;
      for (const j of chosen) {
        const value = distance(j, i);
        if (value < d) {
          d = value;
          assigned = j;
        }
      }
      if (d <= threshold) covered += mass[i];
      if (isFinite(d)) {
        reached += mass[i];
        sum += mass[i] * d;
      }
      return { i, d, assigned };
    });
    let cumulative = 0;
    const p90 = records
      .slice()
      .sort((a, b) => a.d - b.d)
      .find((r) => (cumulative += mass[r.i]) >= total * 0.9).d;
    const onRoads =
      config.method === "direct" && roads ? roadMetrics() : undefined;
    layouts.push({
      onRoads,
      chosen: chosen.slice(),
      records,
      mean: sum / reached,
      p90,
      coverage: covered / total,
      unreachable: 1 - reached / total,
    });
  }
  if (chosen.length) summarize();
  while (chosen.length < count) {
    let best = improve(-1, { score: Infinity });
    chosen.push(best.site);
    while (true) {
      best = { score: best.score };
      for (let pos = locks.length; pos < chosen.length; pos++)
        best = improve(pos, best);
      if (best.site === undefined) break;
      chosen[best.remove] = best.site;
    }
    summarize();
  }
  return layouts;
}
if (typeof module !== "undefined") module.exports = solve;
else if (typeof document === "undefined") {
  let data, matrix;
  onmessage = ({ data: message }) => {
    if (message.tracts) {
      data = message.tracts;
      matrix = message.roads;
    }
    try {
      const layouts = solve(data, matrix, message.config);
      const alternate = matrix
        ? solve(data, matrix, {
            ...message.config,
            method: message.config.method === "direct" ? "road" : "direct",
          })
        : null;
      postMessage({ layouts, alternate });
    } catch (error) {
      postMessage({ error: error.message });
    }
  };
}
