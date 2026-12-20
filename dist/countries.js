// Only bundled, reviewed descriptors can supply asset locations.
function createDatasets(search, extra = {}) {
  const maxZones = 4000;
  const usPresets = {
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

  const registry = {
    ...extra,
    US: {
      code: "US", name: "United States", version: "acs-2023-v2",
      source: "U.S. Census Bureau · 2019–23 ACS", locale: "en-US",
      area: "county", areas: "counties", zone: "tract", division: "state",
      catalog: "us/catalog.json", presets: usPresets,
      ages: [0, 20, 40, 60, 75], households: true,
      indicator: {
        name: "Median household income",
        labels: ["Under $50k", "$50k to <$100k", "$100k to <$150k", "$150k or more", "Unknown"],
        cuts: [50000, 100000, 150000], currency: "USD",
      },
      roads: { manifest: "network.json" },
    },
  };

  const code = new URLSearchParams(search);
  const requested = code.has("lab") && code.get("country") || "US";
  const active = Object.hasOwn(registry, requested) ? registry[requested] : registry.US;
  const token = s => typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const text = s => typeof s === "string" && s.length && !/[<>"&]/.test(s);
  function ensure(ok, message) {
    if (!ok) throw Error("Dataset: " + message);
  }
  function validate(d) {
    ensure(/^[A-Z]{2}$/.test(d.code) && token(d.version), "country or version");
    ensure([d.name,d.area,d.areas,d.zone,d.source,d.division].every(text), "labels");
    ensure(typeof d.households === "boolean" && text(d.catalog), "catalog or household availability");
    if (d.code !== "US") {
      ensure(text(d.directory) && d.directory.endsWith("/") && text(d.notes), "directory or notes");
      if (d.indicator) ensure(text(d.indicator.help), "indicator help");
      if (d.roads) ensure(text(d.roads.manifest) && /^https:\/\/.+\/$/.test(d.roads.base), "road source");
    }
    ensure(Array.isArray(d.ages) && d.ages.length <= 32 &&
      d.ages.every((n,i) => count(n) && (i ? n > d.ages[i-1] : n === 0)), "age boundaries");
    if (d.indicator) ensure(text(d.indicator.name) && d.indicator.labels.length >= 2 &&
      d.indicator.labels.length <= 32 && d.indicator.labels.every(label => typeof label === "string" && label.length), "indicator");
    ensure(Object.keys(d.presets).length, "missing preset");
    for (const [key, p] of Object.entries(d.presets)) {
      ensure(token(key) && !Object.hasOwn(Object.prototype, key) && key !== "custom" && text(p.name) && p.ids.length &&
        p.ids.every(token) && new Set(p.ids).size === p.ids.length, "preset");
      if (d.code !== "US") ensure(p.tiled, "use tiled presets");
    }
    return d;
  }
  function catalogFor(d, raw) {
    const result = Object.create(null);
    for (const [id, a] of Object.entries(raw)) {
      ensure(token(id) && text(a.name) && text(a.division) && count(a.count) && a.count &&
        (a.roadKey == null || token(a.roadKey)) && count(a.size) && Array.isArray(a.places) && a.places.every(text), "area " + id);
      result[id] = { ...a, state: a.division };
    }
    for (const p of Object.values(d.presets))
      ensure(p.ids.every(id => result[id]) &&
        p.ids.reduce((n,id) => n + result[id].count, 0) <= maxZones, "preset coverage");
    return result;
  }
  function zone(d, id, area, z) {
    const point = p => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) &&
      Math.abs(p[0]) <= 180 && Number.isFinite(p[1]) && Math.abs(p[1]) < 90;
    ensure(token(z.id) && point(z.point) && Array.isArray(z.paths) && z.paths.length &&
      z.paths.every(r => Array.isArray(r) && r.length >= 3 && r.every(point)), "geometry " + z.id);
    ensure((z.site == null || typeof z.site === "boolean") && count(z.population) && (!d.households || count(z.homes)), "counts " + z.id);
    const bands = z.bands ?? [];
    ensure(Array.isArray(bands) && bands.length === d.ages.length && bands.every(count) &&
      (!bands.length || bands.reduce((a,b) => a+b,0) === z.population), "age totals " + z.id);
    const sum = (lo, hi) => bands.slice(d.ages.indexOf(lo), hi && d.ages.indexOf(hi)).reduce((a,b) => a+b,0);
    const incomeBand = d.indicator ? z.category ?? d.indicator.labels.length - 1 : 0;
    ensure(count(incomeBand) && incomeBand < (d.indicator?.labels.length ?? 1), "category " + z.id);
    return {
      id: z.id, areaId: id, roadKey: area.roadKey ?? id,
      county: area.name + ", " + area.division, x: z.point[0], y: z.point[1],
      paths: z.paths, site: z.site !== false, population: z.population, homes: z.homes,
      bands, incomeBand, older: d.ages.includes(60) ? sum(60) : undefined,
      young: d.ages.includes(20) && d.ages.includes(40) ? sum(20,40) : undefined,
    };
  }
  for (const [key, d] of Object.entries(registry)) {
    ensure(validate(d).code === key, "country key");
  }
  return { maxZones, registry, active, requested, token, catalogFor, zone, validate, ensure };
}
const datasets = createDatasets(typeof location === "undefined" ? "" : location.search);
if (typeof module !== "undefined") module.exports = { ...datasets, createDatasets };
