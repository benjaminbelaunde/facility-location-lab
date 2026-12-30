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

  const caba = Array.from({length:15}, (_,i) => "02" + String(7*(i+1)).padStart(3,"0"));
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
    AR: {
      code: "AR", name: "Argentina", version: "2022-v1", locale: "es-AR",
      source: "INDEC · Censo 2022 · Private households",
      notes: "INDEC, Censo 2022 and Cartografía y códigos geográficos del Sistema Estadístico Nacional. Population and age counts cover people in private dwellings. Select departments, Buenos Aires partidos or CABA communes. Each census fraction has one representative point. Rural distances are approximate. Areas without published household counts are omitted.",
      area: "district", areas: "districts", zone: "census fraction", division: "province",
      pickerHelp: "Select whole departments, Buenos Aires partidos or CABA comunas. City searches show the districts that contain them.",
      catalog: "ar/2022-v1/catalog.json", directory: "ar/2022-v1/",
      roads: { manifest:"ar/network.json", base:"ar/", branch:"main/dist/ar/osm-20261229" },
      ages: [0,10,20,30,40,50,60,70,80], households: true,
      presets: {
        caba: {name:"Buenos Aires City (CABA)", tiled:true, radiusKm:5, ids:caba},
        gba: {name:"Greater Buenos Aires · CABA + 24 partidos", tiled:true,
          ids:[...caba,"06028","06035","06091","06260","06270","06274","06371","06408","06410","06412","06427","06434","06490","06515","06539","06560","06568","06658","06749","06756","06760","06805","06840","06861"]},
        cordoba: {name:"Córdoba · Capital", tiled:true, ids:["14014"]},
        rosario: {name:"Rosario department", tiled:true, ids:["82084"]},
        mendoza: {name:"Mendoza · Capital and five surrounding departments", tiled:true, ids:["50007","50021","50028","50049","50063","50070"]},
        laplata: {name:"La Plata", tiled:true, ids:["06441"]},
        mdp: {name:"Mar del Plata · General Pueyrredón", tiled:true, ids:["06357"]},
        tucuman: {name:"Tucumán · Capital and Yerba Buena", tiled:true, ids:["90084","90119"]},
        salta: {name:"Salta · Capital", tiled:true, ids:["66028"]},
        bariloche: {name:"Bariloche department", tiled:true, ids:["62021"]},
        ushuaia: {name:"Ushuaia department", tiled:true, ids:["94015"]},
      },
    },
    BR: {
      code: "BR", name: "Brazil", version: "2022-v1", locale: "pt-BR",
      source: "IBGE · Censo Demográfico 2022",
      notes: "IBGE 2022 districts represent demand and candidate sites at one interior point per district. Age unallocated is the difference between the population total and published age counts. It is excluded from age-specific presets. Household counts use occupied private dwellings. Two districts without reported counts are omitted.",
      area: "municipality", areas: "municipalities", zone: "district", division: "state",
      catalog: "br/2022-v1/catalog.json", directory: "br/2022-v1/",
      roads: {
        manifest: "br/network.json",
        base: "https://raw.githubusercontent.com/benjaminbelaunde/facility-location-lab/",
        branch: "br-road-data",
      },
      ages: [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70],
      unallocated: true, households: true, homesLabel: "Occupied private dwellings",
      presets: {
        sp: { name: "São Paulo urban concentration", tiled: true,
          ids: ["3503901", "3505708", "3506607", "3509007", "3509205", "3510609", "3513009", "3513801", "3515004", "3515103", "3515707", "3516309", "3516408", "3518800", "3522208", "3522505", "3523107", "3525003", "3528502", "3529401", "3530607", "3534401", "3539103", "3539806", "3543303", "3544103", "3545001", "3546801", "3547304", "3547809", "3548708", "3548807", "3549953", "3550308", "3552502", "3552809", "3556453"] },
        rio: { name: "Rio de Janeiro urban concentration", tiled: true,
          ids: ["3300456", "3301702", "3301850", "3301900", "3302007", "3302270", "3302502", "3302601", "3302700", "3302858", "3303203", "3303302", "3303500", "3303609", "3304144", "3304557", "3304904", "3305109", "3305505", "3305554", "3305752"] },
        bh: { name: "Belo Horizonte urban concentration", tiled: true,
          ids: ["3106200", "3106705", "3109006", "3110004", "3117876", "3118601", "3124104", "3129806", "3130101", "3136652", "3137601", "3140159", "3144805", "3149309", "3153905", "3154606", "3154804", "3156700", "3157807", "3162922", "3162955", "3165537", "3171204"] },
        poa: { name: "Porto Alegre urban concentration", tiled: true,
          ids: ["4300604", "4300877", "4303103", "4303905", "4304606", "4304689", "4306403", "4306767", "4307609", "4307708", "4309050", "4309209", "4309308", "4310801", "4311627", "4312476", "4313060", "4313375", "4313409", "4314423", "4314803", "4314902", "4315149", "4318481", "4318705", "4319505", "4319901", "4320008", "4323002"] },
        curitiba: { name: "Curitiba urban concentration", tiled: true,
          ids: ["4100400", "4101804", "4102307", "4103107", "4104006", "4104204", "4104253", "4105805", "4106209", "4106902", "4107652", "4111258", "4114302", "4119152", "4119509", "4120804", "4122206", "4125506"] },
        recife: { name: "Recife urban concentration", tiled: true,
          ids: ["2600054", "2601052", "2602902", "2603454", "2606804", "2607208", "2607604", "2607752", "2607901", "2609402", "2609600", "2610608", "2610707", "2611606", "2613701"] },
        brasilia: { name: "Brasília urban concentration", tiled: true,
          ids: ["5200258", "5205497", "5212501", "5215231", "5215603", "5217609", "5219753", "5221858", "5300108"] },
        salvador: { name: "Salvador urban concentration", tiled: true,
          ids: ["2905701", "2906501", "2910057", "2919207", "2919926", "2921005", "2927408", "2929206", "2929503", "2930709"] },
      },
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
  const ageCount = d => d.ages.length + Number(!!d.unallocated);
  function validate(d) {
    ensure(/^[A-Z]{2}$/.test(d.code) && token(d.version), "country or version");
    ensure([d.name,d.area,d.areas,d.zone,d.source,d.division].every(text), "labels");
    ensure(typeof d.households === "boolean" && text(d.catalog), "catalog or household availability");
    if (d.code !== "US") {
      ensure(text(d.directory) && d.directory.endsWith("/") && text(d.notes), "directory or notes");
      if (d.indicator) ensure(text(d.indicator.help), "indicator help");
      if (d.roads) ensure(text(d.roads.manifest) && (d.roads.base === d.code.toLowerCase() + "/" || /^https:\/\/.+\/$/.test(d.roads.base)), "road source");
    }
    ensure(Array.isArray(d.ages) && ageCount(d) <= 32 &&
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
        (a.bundle == null || token(a.bundle)) && (a.roadKey == null || token(a.roadKey)) && count(a.size) && Array.isArray(a.places) && a.places.every(text), "area " + id);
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
    ensure((z.name == null || text(z.name)) && token(z.id) && point(z.point) && Array.isArray(z.paths) && z.paths.length &&
      z.paths.every(r => Array.isArray(r) && r.length >= 3 && r.every(point)), "geometry " + z.id);
    ensure((z.site == null || typeof z.site === "boolean") && count(z.population) && (!d.households || count(z.homes)), "counts " + z.id);
    const bands = z.bands ?? [];
    ensure(Array.isArray(bands) && bands.length === ageCount(d) && bands.every(count) &&
      (!bands.length || bands.reduce((a,b) => a+b,0) === z.population), "age totals " + z.id);
    const sum = (lo, hi) => bands.slice(d.ages.indexOf(lo), hi ? d.ages.indexOf(hi) : d.ages.length).reduce((a,b) => a+b,0);
    const incomeBand = d.indicator ? z.category ?? d.indicator.labels.length - 1 : 0;
    ensure(count(incomeBand) && incomeBand < (d.indicator?.labels.length ?? 1), "category " + z.id);
    return {
      id: z.id, name: z.name, areaId: id, roadKey: area.roadKey ?? id,
      county: area.name + ", " + area.division, x: z.point[0], y: z.point[1],
      paths: z.paths, site: z.site !== false, population: z.population, homes: z.homes,
      bands, incomeBand, older: d.ages.includes(60) ? sum(60) : undefined,
      young: d.ages.includes(20) && d.ages.includes(40) ? sum(20,40) : undefined,
    };
  }
  for (const [key, d] of Object.entries(registry)) {
    ensure(validate(d).code === key, "country key");
  }
  return { ageCount, maxZones, registry, active, requested, token, catalogFor, zone, validate, ensure };
}
const datasets = createDatasets(typeof location === "undefined" ? "" : location.search);
if (typeof module !== "undefined") module.exports = { ...datasets, createDatasets };
