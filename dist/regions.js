// Static data is versioned independently of scenario settings.
const packages = {
  bay: {
    name: "San Francisco Bay Area",
    ids: [
      "06001",
      "06013",
      "06041",
      "06055",
      "06075",
      "06081",
      "06085",
      "06095",
      "06097",
    ],
    size: 14109010,
  },
  nyc: {
    name: "New York City – North Jersey",
    ids: [
      "34003", "34013", "34017", "34031", "34039",
      "36005", "36047", "36059", "36061", "36081", "36085", "36119",
    ],
    tiled: true,
  },
  portland: {
    name: "Portland – Vancouver",
    ids: ["41005", "41051", "41067", "53011"],
    size: 1637275,
  },
  denver: { name: "Denver County", ids: ["08031"], size: 217192 },
  dc: { name: "Washington, DC", ids: ["11001"], size: 273527 },
};
const el = (id) => document.getElementById(id);
let catalog,
  chosenCounties = new Set(),
  currentIds = [],
  activePack,
  download;
const MAX_TRACTS = 4000;
const countyName = (id) => catalog[id].name + ", " + catalog[id].state;
const packageFor = (ids) =>
  Object.keys(packages).find(
    (key) => !packages[key].tiled && ids.length && ids.every((id) => packages[key].ids.includes(id)),
  );
async function resource(path, signal) {
  const cache = await window.caches?.open("atlas-2023-v2").catch(() => null);
  const hit = await cache?.match(path).catch(() => null);
  if (hit) return hit;
  const response = await fetch(path, { signal });
  if (
    !response.ok ||
    response.headers.get("content-type")?.includes("text/html")
  )
    throw Error("Region download failed. Try again.");
  if (cache) await cache.put(path, response.clone()).catch(() => {});
  return response;
}
function search() {
  const normalize = (s) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f.,]/g, "");
  const terms = normalize(el("query").value.trim()).split(/\s+/);
  const matches = [];
  for (const [id, c] of Object.entries(catalog)) {
    if (el("state").value && c.state !== el("state").value) continue;
    const county = countyName(id);
    const match = (name) =>
      terms.every((term) =>
        normalize(name + " " + c.state + " " + id).includes(term),
      );
    const place = match(county)
      ? null
      : c.places.filter(match).sort((a, b) => a.length - b.length)[0];
    if (place === undefined) continue;
    matches.push({
      id,
      label: place ? place + " · " + county : county,
      rank: normalize(place || county).startsWith(terms[0]) ? 0 : 1,
    });
  }
  matches.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
  el("matches").replaceChildren(
    ...matches.slice(0, 60).map(({ id, label }) => {
      const button = document.createElement("button");
      button.textContent = label;
      button.setAttribute("aria-pressed", chosenCounties.has(id));
      button.onclick = () => {
        if (chosenCounties.has(id)) chosenCounties.delete(id);
        else chosenCounties.add(id);
        selection();
        search();
      };
      return button;
    }),
  );
  if (!matches.length)
    el("matches").textContent = "No matches. Try a county or change the state.";
}
function selection() {
  const ids = [...chosenCounties],
    pack = packageFor(ids);
  const count = ids.reduce((sum, id) => sum + catalog[id].count, 0);
  const bytes = ids.reduce((sum, id) => sum + catalog[id].size, 0);
  el("picked").replaceChildren(
    ...ids.map((id) => {
      const b = document.createElement("button");
      b.textContent = countyName(id) + " ×";
      b.onclick = () => {
        chosenCounties.delete(id);
        selection();
        search();
      };
      return b;
    }),
  );
  el("prepare").disabled = !count || count > MAX_TRACTS;
  el("estimate").textContent =
    count > MAX_TRACTS
      ? "Choose up to 4,000 tracts per study. Remove a county to continue."
      : count
        ? count.toLocaleString() +
          " tracts · " +
          (bytes / 1000000).toFixed(2) +
          " MB estimated geography · " +
          (pack ? "Ready-made road distances" : "Check road size in Geography")
        : "Select one or more counties.";
}
if (typeof document !== "undefined") {
  el("browse").onclick = async () => {
    el("picker").showModal();
    try {
      if (!catalog) catalog = await (await resource("us/catalog.json")).json();
      if (el("state").options.length === 1) {
        for (const state of [
          ...new Set(Object.values(catalog).map((c) => c.state)),
        ].sort())
          el("state").add(new Option(state, state));
      }
      chosenCounties = new Set(
        region === "custom" ? currentIds : packages[region]?.tiled ? packages[region].ids : [],
      );
      selection();
      search();
      el("query").focus();
    } catch (error) {
      el("matches").textContent =
        "Could not load the county list. Close and retry.";
    }
  };
  el("query").oninput = () => {
    if (catalog) search();
  };
  el("state").onchange = () => {
    if (catalog) search();
  };
  el("dismiss").onclick = () => el("picker").close();
  el("clear").onclick = () => {
    chosenCounties.clear();
    selection();
    search();
  };
  el("prepare").onclick = () => {
    currentIds = [...chosenCounties].sort();
    el("custom").hidden = false;
    el("custom").textContent =
      currentIds.length === 1
        ? countyName(currentIds[0])
        : currentIds.length + " selected counties";
    el("region").value = "custom";
    el("picker").close();
    load();
  };
}
async function regionalData(region, signal) {
  const ids = region === "custom" ? currentIds : packages[region].ids;
  const pack = packageFor(ids);
  if (pack) {
    const all = await (await resource(pack + ".json", signal)).json();
    return { rows: all.filter((t) => ids.includes(t.id.slice(0, 5))), pack };
  }
  if (!catalog) catalog = await (await resource("us/catalog.json", signal)).json();
  const rows = [];
  // Limit simultaneous requests and keep the same tract order as custom studies.
  for (let i = 0; i < ids.length; i += 6) {
    const batch = await Promise.all(ids.slice(i, i + 6).map(async id =>
      (await resource("us/" + id + ".json", signal)).json()
    ));
    const records = batch.flat();
    for (const [id, x, y, population, older, young, homes, paths] of records) {
      rows.push({
        id,
        x,
        y,
        population,
        older,
        young,
        homes,
        paths,
        county: countyName(id.slice(0, 5)),
        site: true,
      });
    }
  }
  return { rows, pack };
}
function fitRegion(rows) {
  let west = Infinity,
    east = -Infinity,
    south = Infinity,
    north = -Infinity;
  for (const t of rows) {
    // Unwrap the Aleutian Islands around the antimeridian.
    if (t.x > 0) t.x -= 360;
    for (const ring of t.paths)
      for (const p of ring) {
        if (p[0] > 0) p[0] -= 360;
        west = Math.min(west, p[0]);
        east = Math.max(east, p[0]);
        south = Math.min(south, p[1]);
        north = Math.max(north, p[1]);
      }
  }
  return [west, south, east, north];
}

async function demographics(rows, signal) {
  const states = [...new Set(rows.map((t) => t.id.slice(0, 2)))];
  for (const state of states) {
    const data = await (
      await resource("demographics/" + state + ".json", signal)
    ).json();
    for (const t of rows)
      if (t.id.startsWith(state)) {
        const [income, ...bands] = data[t.id];
        t.income = income;
        t.incomeBand =
          income === null
            ? 4
            : income < 50000
              ? 0
              : income < 100000
                ? 1
                : income < 150000
                  ? 2
                  : 3;
        t.bands = bands;
      }
  }
}
// Endpoints determine the necessary blocks. Paths can cross other counties.
function roadPlan(rows, pack, cfg) {
  if (!pack) return null;
  const groups = new Map();
  rows.forEach((t, i) => {
    const id = t.id.slice(0, 5);
    if (!groups.has(id))
      groups.set(id, {
        county: t.county,
        indices: [],
        site: false,
        demand: false,
      });
    const g = groups.get(id);
    g.indices.push(i);
    if (cfg.sites.includes(t.county) && t.site) g.site = true;
    if (
      cfg.area.includes(t.county) &&
      (!cfg.incomeBands || cfg.incomeBands.includes(t.incomeBand))
    )
      g.demand = true;
  });
  const blocks = [];
  let bytes = 0;
  for (const [a, from] of groups)
    for (const [b, to] of groups) {
      if (!(cfg.inbound ? from.demand && to.site : from.site && to.demand))
        continue;
      blocks.push({
        path: "roads/" + a + "-" + b + ".bin",
        from: from.indices,
        to: to.indices,
      });
      bytes += 4 * from.indices.length * to.indices.length;
    }
  const full =
    groups.size === packages[pack].ids.length && bytes === 4 * rows.length ** 2;
  return { bytes, blocks, full, pack, size: rows.length };
}
async function roadsFor(plan, signal, read = resource) {
  async function binary(path, length) {
    const data = new Float32Array(
      await (await read(path, signal)).arrayBuffer(),
    );
    if (data.length !== length) throw Error("Incomplete road data.");
    return data;
  }
  const { full, size, pack, blocks } = plan;
  if (full) return binary(pack + ".bin", size * size);
  // Only allocate the rectangular origin/destination subset for partial regions.
  function indices(axis) {
    const unique = new Set(blocks.flatMap((block) => block[axis]));
    const lookup = new Int32Array(size).fill(-1);
    let i = 0;
    for (const j of unique) lookup[j] = i++;
    return { lookup, count: i };
  }
  const fromIndex = indices("from"),
    toIndex = indices("to");
  const width = toIndex.count;
  const matrix = {
    cells: new Float32Array(fromIndex.count * width),
    width,
    origins: fromIndex.lookup,
    destinations: toIndex.lookup,
  };

  let next = 0;
  async function fill() {
    while (next < blocks.length) {
      const { path, from, to } = blocks[next++];
      const data = await binary(path, from.length * to.length);
      let k = 0;
      for (const i of from)
        for (const j of to)
          matrix.cells[matrix.origins[i] * width + matrix.destinations[j]] =
            data[k++];
    }
  }
  await Promise.all(Array.from({ length: 6 }, fill));
  return matrix;
}

if (typeof module !== "undefined") module.exports = { roadPlan, roadsFor, packages, packageFor, MAX_TRACTS };
