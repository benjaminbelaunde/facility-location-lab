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
    (key) => ids.length && ids.every((id) => packages[key].ids.includes(id)),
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
  const bytes = pack
    ? packages[pack].size
    : ids.reduce((sum, id) => sum + catalog[id].size, 0);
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
          " MB · " +
          (pack ? "Road and straight-line" : "Straight-line only")
        : "Select one or more counties.";
}
el("browse").onclick = async () => {
  el("picker").showModal();
  try {
    if (!catalog) {
      catalog = await (await resource("us/catalog.json")).json();
      for (const state of [
        ...new Set(Object.values(catalog).map((c) => c.state)),
      ].sort())
        el("state").add(new Option(state, state));
    }
    chosenCounties = new Set(region === "custom" ? currentIds : []);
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
async function regionalData(region, signal) {
  const ids = region === "custom" ? currentIds : packages[region].ids;
  const pack = packageFor(ids);
  if (pack) {
    const [meta, binary] = await Promise.all([
      resource(pack + ".json", signal),
      resource(pack + ".bin", signal),
    ]);
    const all = await meta.json();
    const matrix = new Float32Array(await binary.arrayBuffer());
    if (matrix.length !== all.length ** 2)
      throw Error("Incomplete road matrix.");
    const indexes = all
      .map((_, i) => i)
      .filter((i) => ids.includes(all[i].id.slice(0, 5)));
    const rows = indexes.map((i) => all[i]);
    if (rows.length === all.length) return { rows, roads: matrix, pack };
    const roads = new Float32Array(rows.length ** 2);
    indexes.forEach((i, a) =>
      indexes.forEach(
        (j, b) => (roads[a * rows.length + b] = matrix[i * all.length + j]),
      ),
    );
    return { rows, roads, pack };
  }
  const rows = [];
  for (const id of ids) {
    const file = await resource("us/" + id + ".json", signal);
    const records = await file.json();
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
