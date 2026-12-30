const $ = (id) => document.getElementById(id);
const labels = {
  population: "All residents",
  older: "Ages 60+",
  young: "Ages 20–39",
  homes: country.homesLabel || "Households",
};
const palette = [
  "#51b5a4",
  "#e7a65e",
  "#8c93d1",
  "#db7890",
  "#a3bc63",
  "#58a2cc",
  "#c98fce",
  "#cf7046",
  "#65c6ce",
  "#b9986f",
];
const percent = (v) => (100 * v).toFixed(1) + "%";
const number = (v) => (isFinite(v) ? v.toFixed(1) : "—");
const bounds = {
  bay: [-123.65, 36.85, -121.17, 38.9],
  portland: [-123.52, 44.87, -121.63, 46.1],
};
const cities = {
  bay: [
    ["San Francisco", -122.44, 37.76],
    ["Oakland", -122.25, 37.81],
    ["San Jose", -121.89, 37.33],
    ["Santa Rosa", -122.71, 38.44],
    ["Napa", -122.29, 38.3],
    ["Fairfield", -122.04, 38.25],
    ["Livermore", -121.77, 37.68],
    ["Palo Alto", -122.14, 37.44],
  ],
  portland: [
    ["Portland", -122.68, 45.52],
    ["Vancouver", -122.67, 45.64],
    ["Hillsboro", -122.99, 45.52],
    ["Gresham", -122.43, 45.5],
    ["Oregon City", -122.6, 45.36],
  ],
};
let alternate,
  preferredCount = 3;
let tracts,
  counties,
  worker,
  config,
  layouts,
  selected,
  region,
  locks = [],
  generation = 0;
let view,
  initial,
  drag,
  moved = false,
  ready = false;
$("mix").innerHTML = Object.entries(labels)
  .map(
    ([key, name]) =>
      "<label>" +
      name +
      ' · relative weight<input type="number" min="0" max="1000" step="any" value="1" id="w' +
      key +
      '"></label>',
  )
  .join("");

// Keep unrounded quantities for computation while showing compact conversions.
const converted = new Map();
const displayValue = n => +n.toFixed(4);
function quantity(id) {
  return converted.get(id) ?? +$(id).value;
}
function setQuantity(id, value) {
  converted.set(id, value);
  $(id).value = displayValue(value);
}
function syncUnits() {
  const metric = $("metric").value;
  const mph = $("speedUnit").value === "mph";
  $("units").textContent = "(" + metric + ")";
  $("speedUnits").textContent = mph ? "(mph)" : "(km/h)";
  $("speedLabel").hidden = metric !== "min";
  $("speed").disabled = step !== 3 || metric !== "min";
  $("threshold").min = metric === "mi" ? 0.0621 : 0.1;
  $("threshold").max = metric === "mi" ? 1242.7424 : 2000;
  $("speed").min = mph ? 0.6213 : 1;
  $("speed").max = mph ? 93.2057 : 150;
}
function preset() {
  const hospital = $("preset").value === "health";
  $("layer").value = hospital ? "gaps" : "areas";
  $("population").value = hospital
    ? "older"
    : isUS && activePack === "bay"
      ? "study"
      : "homes";
  $("objective").value = hospital ? "coverage" : "median";
  $("direction").value = hospital ? "in" : "out";
  $("metric").value = hospital ? "min" : "km";
  setQuantity("threshold", hospital ? 30 : (packages[region]?.radiusKm ?? 50));
  $("mix").hidden = true;
  syncUnits();
  if ($("preset").value === "general") $("population").value = ageNames.length ? "bands" : "population";
  if (!available[$("population").value]) $("population").value = "population";
}
function countiesFor(key) {
  return counties.filter((_, i) => $(key + i).checked);
}
const privateSites = new Set();
function setExisting(indices, total) {
  locks = indices;
  $("count").value = preferredCount = total;
  $("fixed").open = true;
  lockList();
  dirty();
}
$("facilityCsv").onchange = async event => {
  event.stopPropagation();
  const input = event.target;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  const generationAtStart = generation;
  const before = locks.slice();
  $("facilityStatus").textContent = "Reading facilities…";
  input.disabled = true;
  try {
    if (file.size > 5000000) throw Error("Use a CSV smaller than 5 MB.");
    const text = await file.text();
    if (generationAtStart !== generation) return;
    if (!ready || step !== 3 || before.join() !== locks.join())
      throw Error("Network changed. Please select the file again.");
    const next = importFacilities(text, tracts, countiesFor("s"), before);
    for (const i of next.slice(before.length)) privateSites.add(i);
    setExisting(next, Math.max(next.length,+$("count").value));
    $("facilityStatus").textContent = "Facilities added. Share links are disabled for imported sites.";
  } catch (error) {
    if (generationAtStart === generation) $("facilityStatus").textContent = error.message;
  } finally {
    input.disabled = step !== 3;
  }
};
$("baselineOnly").onclick = () => {
  if ($("objective").value === "target") $("objective").value = "coverage";
  setExisting(locks,locks.length);
  $("settings").requestSubmit();
};
$("expand").onclick = () => {
  if (!ready || !layouts) return;
  const sites = layouts[selected].chosen.slice();
  if ($("objective").value === "target") $("objective").value = "coverage";
  setExisting(sites,sites.length + 1);
  $("settings").requestSubmit();
};
function lockList() {
  $("baselineOnly").hidden = !locks.length;
  $("count").min = Math.max(1,locks.length);
  $("facilityStatus").textContent = "";
  for (const i of privateSites) if (!locks.includes(i)) privateSites.delete(i);
  $("lockTitle").textContent = "Existing facilities (" + locks.length + ")";
  $("locks").innerHTML = locks
    .map(
      (i) =>
        '<button type="button" data-remove="' +
        i +
        '">' +
        (locks.indexOf(i)+1) + ". " + tracts[i].county +
        " " +
        zoneLabel(tracts[i]) +
        " ×</button>",
    )
    .join(" ");
}
function toggle(i) {
  if (!tracts[i].site || !ready) return;
  if (locks.includes(i)) locks = locks.filter((j) => j !== i);
  else {
    if (!countiesFor("s").includes(tracts[i].county) || locks.length >= 10) {
      $("status").textContent =
        "Check eligible areas and the 10-site limit.";
      return;
    }
    locks.push(i);
    $("count").value = Math.max(locks.length, +$("count").value);
  }
  $("fixed").open = true;
  preferredCount = +$("count").value;
  lockList();
  dirty();
}
$("locks").onclick = (e) => {
  if (e.target.dataset.remove) toggle(+e.target.dataset.remove);
};
const example = !new URLSearchParams(location.search).has("lab");
let step = 1,
  preview = false,
  profile,
  furthest = 1,
  valid = false;
document.body.className = example ? "example" : "workspace";
$(example ? "introLink" : "labLink").setAttribute("aria-current", "page");
$("controls").hidden = $("steps").hidden = example;
$("launch").hidden = !example;
const ageNames = country.ages.map((start, i) =>
  !i && country.ages.length > 1 ? "Under " + country.ages[1]
    : i === country.ages.length - 1 ? start + "+" : start + "–" + (country.ages[i+1] - 1));
if (country.unallocated) ageNames.push("Age unallocated");
const incomeNames = country.indicator?.labels ?? ["All"];
const available = {
  population: true, homes: country.households, older: country.ages.includes(60),
  young: country.ages.includes(20) && country.ages.includes(40),
  uploaded: true, study: isUS, bands: !!ageNames.length, mix: true,
};
function configureCountry() {
  for (const d of Object.values(datasets.registry))
    $("country").add(new Option(d.name, d.code));
  $("country").value = country.code;
  $("countryLabel").hidden = $("country").options.length === 1;
  $("country").onchange = () => location.assign("?lab&country=" + $("country").value);
  $("labLink").href = labPath;
  $("region").replaceChildren(...Object.entries(packages).map(([key,p]) =>
    new Option(p.name,key)), $("custom"));
  $("region").value = Object.keys(packages)[0];
  if (isUS) return;
  if (country.code === "AR") {
    labels.population = "Residents in private dwellings";
    $("population").querySelector('[value="population"]').text = labels.population;
    for (const file of ["demand-example.csv", "facilities-example.csv"]) {
      const link = document.querySelector('a[href="' + file + '"]');
      link.href = "ar/" + file;
      link.textContent = "Buenos Aires City example CSV";
    }
  }
  if (country.homesLabel) $("population").querySelector('[value="homes"]').text = country.homesLabel;
  if (country.roads?.branch) {
    $("roadArchive").href = "https://github.com/benjaminbelaunde/facility-location-lab/tree/" + country.roads.branch;
    $("roadIntro").textContent = "For " + country.name + ", the browser downloads OpenStreetMap road tiles";
  }
  if (!country.roads) {
    $("roadNotes").textContent = "This dataset uses straight-line distances. Times use the selected speed without road detours or traffic.";
    $("experimentNotes").hidden = true;
    $("prepareRoad").parentElement.hidden = true;
    $("osmCredit").hidden = true;
  }
  $("areaHelp").textContent = "Select " + country.areas + " on the map or in the list.";
  $("areaHeading").textContent = country.areas[0].toUpperCase() + country.areas.slice(1);
  $("browse").textContent = "Search cities & " + country.areas;
  $("pickerHelp").textContent = country.pickerHelp || "Select whole " + country.areas + " for this study.";
  $("query").placeholder = "City, " + country.area + " or code";
  $("query").setAttribute("aria-label", $("query").placeholder);
  $("state").setAttribute("aria-label", country.division);
  $("state").options[0].text = "All " + country.division + "s";
  $("prepare").textContent = "Use these " + country.areas + " →";
  $("matches").textContent = "Loading areas…";
  $("income").hidden = $("indicatorHelp").hidden = !country.indicator;
  if (country.indicator) {
    $("income").querySelector("legend").textContent = country.indicator.name;
    $("indicatorHelp").textContent = country.indicator.help;
  }
  for (const option of $("population").options)
    option.hidden = option.disabled = !available[option.value];
  $("preset").querySelector('[value="health"]').disabled = !available.older;
  for (const key of Object.keys(labels)) {
    $("w"+key).parentElement.hidden = !available[key];
    if (!available[key]) $("w"+key).value = 0;
  }
  $("dataNotes").textContent = country.notes;
  $("bayNotes").hidden = true;
  $("dataSource").textContent = $("sources").textContent = country.source;
}
configureCountry();
function filters(id, names) {
  names.forEach((name, i) => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = i;
    box.checked = true;
    label.append(box, name);
    $(id).append(label);
  });
}
filters("ages", ageNames);
filters("income", incomeNames);
const checked = (id) =>
  Array.from($(id).querySelectorAll("input:checked"), (box) => +box.value);
function defaults() {
  preset();
  $("kind").value = $("preset").value;
  for (const box of document.querySelectorAll("fieldset input"))
    box.checked = true;
  syncAges();
}
let imported, importError = "", importId = 0;
function clearImport() {
  if (pinned?.privateDemand) {
    pinned = null;
    $("scenarioMaps").replaceChildren();
    $("scenarioRows").replaceChildren();
    $("scenarios").hidden = true;
  }
  importId++;
  imported = null;
  importError = "";
  $("csv").value = "";
  $("clearCsv").hidden = true;
  if (tracts) for (const t of tracts) delete t.uploaded;
}
$("clearCsv").onclick = () => { clearImport(); dirty(); };
$("csv").onchange = async event => {
  event.stopPropagation();
  const file = event.target.files[0];
  clearImport();
  const id = importId;
  if (!file) return dirty();
  importError = "Reading CSV…";
  dirty();
  try {
    if (file.size > 5000000) throw Error("Choose a CSV no larger than 5 MB.");
    const text = await file.text();
    if (id !== importId) return;
    imported = importDemand(text, tracts);
    tracts.forEach((t,i) => t.uploaded = imported.weights[i]);
    $("clearCsv").hidden = false;
    importError = "";
  } catch (e) {
    if (id !== importId) return;
    importError = e.message;
  }
  dirty();
};
function syncAges() {
  const measure = $("population").value;
  const uploading = measure === "uploaded";
  $("uploadBox").hidden = !uploading;
  $("income").hidden = $("indicatorHelp").hidden = uploading || !country.indicator;
  if (uploading) {
    $("ages").hidden = $("ageHelp").hidden = true;
    return;
  }
  $("ages").hidden = !ageNames.length || ["homes", "mix"].includes(measure);
  $("ageHelp").hidden = country.unallocated ? $("ages").hidden : measure !== "study";
  if (country.unallocated) $("ageHelp").textContent =
    "Age unallocated covers residents outside the published age counts. Include it for the full population.";
  if (measure === "bands") return;
  for (const box of $("ages").querySelectorAll("input")) {
    box.checked =
      measure === "older"
        ? country.ages[+box.value] >= 60
        : ["study", "young"].includes(measure)
          ? country.ages[+box.value] >= 20 && country.ages[+box.value] < 40
          : true;
  }
}
function areaName() {
  const chosen = [...new Set([...config.area, ...config.sites])];
  if (chosen.length === counties.length)
    return $("region").selectedOptions[0].text;
  return chosen.length === 1 ? chosen[0] : chosen.length + " selected " + country.areas;
}
function settings() {
  const key = $("population").value,
    ageBands = checked("ages"),
    incomeBands = key === "uploaded" ? incomeNames.map((_,i) => i) : checked("income");
  const area = countiesFor("a");
  if (key === "uploaded" && imported) {
    const included = new Set(area);
    const matched = imported.counts.reduce((sum,n,i) => sum + (included.has(tracts[i].county) ? n : 0), 0);
    $("match").textContent = matched + " of " + imported.rows + " rows included · " +
      (imported.rows - matched) + " outside selected zones";
  } else $("match").textContent = importError;
  let demandLabel =
    key === "bands"
      ? country.unallocated && ageBands.length === ageNames.length
        ? "All residents"
        : "Ages " + ageBands.map((i) => ageNames[i]).join(", ")
      : $("population").selectedOptions[0].text;
  if (incomeBands.length !== incomeNames.length)
    demandLabel +=
      " · " + country.indicator.name + " · " +
      incomeBands.map((i) => incomeNames[i]).join(", ");
  return {
    country: country.code, datasetVersion: country.version,
    region,
    scenario: $("kind").value,
    demandLabel: key === "uploaded" ? "CSV · " + $("match").textContent : demandLabel,
    version: "2026.12.30",
    countyIds: region === "custom" ? currentIds : packages[region].ids,
    method: $("method").value,
    area,
    sites: countiesFor("s"),
    locks: locks.slice(),
    metric: $("metric").value,
    speed: quantity("speed"),
    speedUnit: $("speedUnit").value,
    threshold: quantity("threshold"),
    count: +$("count").value,
    inbound: $("direction").value === "in",
    objective: $("objective").value === "target" ? "coverage" : $("objective").value,
    ...($("objective").value === "target" ? {target:+$("coverageTarget").value} : {}),
    weights:
      key === "mix"
        ? Object.fromEntries(
            Object.keys(labels).map((k) => [k, +$("w" + k).value]),
          )
        : { [key]: 1 },
    measure: key,
    ageBands,
    incomeBands,
  };
}
const countLabel = (n, name) =>
  n.toLocaleString("en-US") + " " + name + (n === 1 ? "" : "s");
function sizeLabel(plan) {
  return plan.bytes < 1e6
    ? Math.ceil(plan.bytes / 1000) + " KB"
    : (plan.bytes / 1e6).toFixed(1) + " MB";
}
function progress() {
  for (const b of $("steps").children) {
    b.disabled = !ready || +b.dataset.step > furthest;
    b.setAttribute("aria-current", +b.dataset.step === step ? "step" : "false");
  }
}
let networkIndex,
  plan,
  task,
  allowRoad = true;
function stopRoads() {
  task?.controller.abort();
  task?.router?.terminate();
  task = null;
  $("roadBox").hidden = true;
}
function planFor(cfg) {
  if (!activePack) return tilePlan(tracts, cfg, networkIndex);
  // Prepare both directions if demand and site counties differ, so a
  // subsequent change of scenario can't silently use the wrong matrix.
  const union = [...new Set([...cfg.area, ...cfg.sites])];
  return roadPlan(tracts, activePack, { area: union, sites: union });
}
function roadStatus(text, i, total, failed = false) {
  $("roadBox").hidden = step === 1;
  $("roadText").textContent = text;
  $("roadBar").hidden = !total;
  if (total) {
    $("roadBar").max = total;
    $("roadBar").value = i;
  }
  $("cancelRoad").hidden = !!task?.roads;
  $("retryRoad").hidden = !failed;
}
function roadError(job, message) {
  if (task !== job) return;
  job.router?.terminate();
  job.failed = true;
  roadStatus(message + " Retry or use straight-line distances.", 0, 0, true);
  syncRun();
}
function syncRun() {
  const waiting = step === 3 && $("method").value === "road" && !task?.roads;
  $("run").disabled = !valid || waiting || !ready;
  if (step === 3)
    $("run").textContent = waiting
      ? task?.failed
        ? "Roads unavailable"
        : "Preparing roads…"
      : config?.target ? "Find fewest sites ↗"
      : !locks.length ? "Compare layouts ↗" : config.count === locks.length
        ? "Analyze current network ↗" : "Compare expansion ↗";
  if (!example) $("compareRoad").disabled = !!task && !task.roads;
}
function startRoads() {
  if (!plan || plan.error || task) return;
  const job = (task = { controller: new AbortController() });
  roadStatus("Loading OpenStreetMap · " + sizeLabel(plan), 0, 1);
  const complete = (roads, missing = 0, cached = false) => {
    if (job !== task) return;
    job.router?.terminate();
    job.roads = roads;
    job.missing = missing;
    roadStatus(
      "Roads ready · " +
        (cached ? "saved on this device" : sizeLabel(plan)) +
        (missing
          ? " · " + countLabel(missing, country.zone) + " without a road match"
          : ""),
    );
    syncRun();
    if (job.shared && ready) compare(job.shared.both, job.shared);
    else if (job.compareWhenReady && layouts && ready) compare(true);
  };
  if (activePack) {
    roadsFor(plan, job.controller.signal)
      .then((roads) => complete(roads))
      .catch(() => roadError(job, "Could not load road distances."));
  } else {
    try {
      const router = (job.router = new Worker("router.js"));
      router.onmessage = ({ data }) => {
        if (job !== task) return;
        if (data.error) return roadError(job, data.error);
        if (data.phase)
          return roadStatus(
            data.phase +
              " · " +
              data.i.toLocaleString() +
              " of " +
              data.total.toLocaleString(),
            data.i,
            data.total,
          );
        const mapping = new Int32Array(tracts.length).fill(-1);
        plan.indices.forEach((i, k) => (mapping[i] = k));
        complete(
          {
            cells: data.cells,
            origins: mapping,
            destinations: mapping,
            width: plan.indices.length,
          },
          data.missing,
          data.cached,
        );
      };
      router.onerror = () => roadError(job, "Routing worker stopped.");
      const points = plan.indices.map((i) => ({
        x: tracts[i].x,
        y: tracts[i].y,
      }));
      router.postMessage({ plan, points });
    } catch (e) {
      roadError(job, "Browser routing unavailable.");
    }
  }
  syncRun();
}
$("cancelRoad").onclick = () => {
  stopRoads();
  allowRoad = false;
  $("method").value = "direct";
  $("prepareRoad").checked = false;
  if (layouts) {
    syncRun();
    return;
  }
  dirty();
};
$("retryRoad").onclick = () => {
  const request = task?.compareWhenReady;
  stopRoads();
  startRoads();
  if (task) task.compareWhenReady = request;
};
$("prepareRoad").onchange = () => {
  allowRoad = $("prepareRoad").checked;
  if (!allowRoad) stopRoads();
};
function dirty() {
  if (!ready || example) return;
  $("pdfError").textContent = "";
  $("targetResult").hidden = $("pin").hidden = true;
  $("pdf").hidden = $("share").hidden = true;
  if (task) delete task.shared;
  preview = true;
  layouts = alternate = null;
  $("detail").hidden =
    $("tip").hidden =
    $("tables").hidden =
    $("layer").hidden =
    $("save").disabled =
      true;
  $("options").replaceChildren();
  config = settings();
  $("targetField").hidden = $("objective").value !== "target";
  $("coverageTarget").disabled = step !== 3 || $("targetField").hidden;
  const eligible = tracts.filter(
    (t) => t.site && config.sites.includes(t.county),
  ).length;
  const count = tracts.filter((t) => config.area.includes(t.county)).length;
  let error =
    !count || !eligible
      ? "Choose at least one demand area and one eligible site area."
      : "";
  if (step === 1) {
    plan = planFor(config);
    $("prepareRoad").disabled = !!plan.error;
    $("prepareRoad").checked = allowRoad && !plan.error;
    $("method").disabled = $("direction").disabled = !!plan.error;
    $("method").value = $("prepareRoad").checked ? "road" : "direct";
    $("roadBox").hidden = true;
  }
  const roadInfo =
    plan.error || "OpenStreetMap · " + sizeLabel(plan) + " of road data.";
  if (step > 1 && config.method === "road" && !task) startRoads();
  $("location").textContent =
    step === 1 ? $("region").selectedOptions[0].text : areaName();
  $("mapTitle").textContent =
    step === 1 ? areaTitle + " selection" : "Demand intensity";
  $("hint").textContent =
    step === 1
      ? "Select a " + country.area + " to include or exclude it"
      : step === 2
        ? "Select a " + country.zone + " to inspect demand"
        : "Select a " + country.zone + " to mark an existing facility";
  $("metrics").textContent = "";
  $("liveTotal").textContent = "";
  profile = null;
  if (step === 1) {
    const n = config.area.length;
    $("title").textContent =
      n +
      " demand " +
      (n === 1 ? country.area : country.areas) +
      " · " +
      countLabel(eligible, "candidate site");
    $("answer").textContent =
      countLabel(count, country.zone) + " in the demand area. " + roadInfo;
  } else {
    try {
      if (config.measure === "uploaded") {
        if (!imported) throw Error(importError || "Choose a demand CSV to continue.");
        if (!tracts.some(t => t.uploaded > 0 && config.area.includes(t.county)))
          throw Error("No matching points. Check the selected area and coordinates.");
      }
      if (!config.incomeBands.length)
        throw Error("Select at least one category.");
      if (config.measure === "bands" && !config.ageBands.length)
        throw Error("Select at least one age group.");
      if (
        config.measure === "mix" &&
        (!Object.values(config.weights).some(Boolean) ||
          Object.values(config.weights).some((w) => w < 0 || w > 1000))
      )
        throw Error(
          "Use weights from 0 to 1,000 with at least one positive weight.",
        );
      profile = demandProfile(tracts, config);
    } catch (e) {
      error = e.message;
    }
    const total = profile?.totals[config.measure];
    const description = !profile
      ? "No matching demand"
      : (config.measure === "uploaded" ? total.toLocaleString(undefined,{maximumSignificantDigits:8}) + " total weight"
          : ["study", "mix"].includes(config.measure)
          ? "Weighted demand"
          : countLabel(
              total,
              config.measure === "homes" ? (country.homesLabel ? "occupied private dwelling" : "household") : "resident",
            )) +
        " across " +
        countLabel(profile.demand.length, country.zone);
    $("title").textContent = description;
    $("liveTotal").textContent = description;
    $("answer").textContent = config.demandLabel;
    $("review").textContent = description + " · " + config.demandLabel;
    $("availability").textContent =
      config.method === "road"
        ? roadInfo
        : !plan.error
          ? "Straight-line distances use zone reference points."
          : roadInfo;
    $("goal").textContent =
      config.target != null
        ? "Find the fewest sites reaching the target, up to Max total sites. The search is approximate and keeps existing sites fixed."
        : config.objective === "median"
        ? "Find sites that minimize average travel to the nearest facility."
        : "Reach as much demand as possible within the threshold.";
    if (step === 3) {
      $("metrics").textContent = $("goal").textContent;
      const extra = config.count - locks.length;
      $("expansionPlan").hidden = !locks.length;
      $("expansionPlan").textContent = locks.length + " existing · " +
        (extra > 0 ? "up to " + extra + " new" : "current network only") +
        (privateSites.size ? " · Private CSV sites" : "");
      if (config.target != null && !(config.target >= 0.1 && config.target <= 100))
        error = "Enter a coverage target between 0.1% and 100%.";
      else if (locks.some(i => !config.sites.includes(tracts[i].county))) {
        $("fixed").open = true;
        error = "Restore the existing site areas in Geography or remove those facilities.";
      } else if (config.count > eligible || config.count < Math.max(1, locks.length))
        error =
          "Choose a facility count that fits your eligible and locked sites.";
    }
  }
  valid = !error;
  if (!valid) furthest = Math.min(furthest, step);
  $("status").textContent = error;
  $("run").disabled = !valid;
  $("run").textContent = [
    "",
    "Next · Define demand →",
    "Next · Set logistics →",
    !locks.length ? "Compare layouts ↗" : config.count === locks.length
      ? "Analyze current network ↗" : "Compare expansion ↗",
  ][step];
  progress();
  syncRun();
  draw();
}
function go(n) {
  if (!ready || (n > step && !valid)) return;
  if (step === 1 && n === 3 && $("population").value === "uploaded") n = 2;
  if (n === 1 || step === 1) fitCounties(n);
  step = n;
  if (step === 1 && task && !task.roads) stopRoads();
  $("roadBox").hidden = step === 1 || !task;
  furthest = Math.max(step, furthest);
  for (const [i, id] of ["geo", "demand", "logistics"].entries())
    $(id).hidden = i + 1 !== step;
  $("edit").hidden = step === 1;
  $("liveTotal").hidden = step !== 2;
  for (const input of $("logistics").querySelectorAll("input"))
    input.disabled =
      step !== 3 || (input.id === "speed" && $("metric").value !== "min");
  for (const input of $("mix").querySelectorAll("input"))
    input.disabled = step !== 2 || $("population").value !== "mix";
  document.querySelector(".inputs").scrollTop = 0;
  dirty();
  window.scrollTo(0, 0);
}
$("steps").onclick = (e) => {
  const b = e.target.closest("button");
  if (b && +b.dataset.step !== step) go(+b.dataset.step);
};
$("edit").onclick = () => go(step - 1);
function setCounties(value, index) {
  counties.forEach((c, i) => {
    if (index === undefined || index === i)
      $("a" + i).checked = $("s" + i).checked = value;
  });
  update();
}
$("all").onclick = () => setCounties(true);
$("none").onclick = () => setCounties(false);
$("resetDemand").onclick = () => {
  defaults();
  update();
};
function update() {
  // Keep existing facilities intact when the eligible geography changes.
  lockList();
  syncAges();
  $("mix").hidden = $("population").value !== "mix";
  syncUnits();
  for (const input of $("mix").querySelectorAll("input"))
    input.disabled = step !== 2 || $("mix").hidden;

  if (step === 1) {
    furthest = 1;
    stopRoads();
  }
  dirty();
}
$("settings").onchange = (e) => {
  const id = e.target.id;
  if (id === "region") return load();
  if (id === "method") {
    allowRoad = $("method").value === "road";
    if (!allowRoad && task && !task.roads) stopRoads();
  }
  if (!ready) return;
  if (id === "preset") defaults();
  if (id === "metric" && $("threshold").value) {
    const next = $("metric").value;
    const old = config.metric;
    const kmh = quantity("speed") * ($("speedUnit").value === "mph" ? KM_PER_MILE : 1);
    const factor = unit => unit === "mi" ? KM_PER_MILE : unit === "min" ? kmh / 60 : 1;
    if (kmh > 0 || (old !== "min" && next !== "min")) {
      const value = quantity("threshold") * factor(old) / factor(next);
      setQuantity("threshold", value);
    }
  }
  if (id === "speedUnit" && $("speed").value) {
    const mph = $("speedUnit").value === "mph";
    setQuantity("speed", mph ? quantity("speed") / KM_PER_MILE : quantity("speed") * KM_PER_MILE);
  }
  if ($("ages").contains(e.target)) $("population").value = "bands";
  if (id === "population" && $("population").value === "bands")
    for (const input of $("ages").querySelectorAll("input"))
      input.checked = true;
  if (id === "kind") {
    const hospital = $("kind").value === "health";
    $("direction").value = hospital ? "in" : "out";
    $("objective").value = hospital ? "coverage" : "median";
    $("metric").value = hospital ? "min" : "km";
    setQuantity("threshold", hospital ? 30 : (packages[region]?.radiusKm ?? 50));
  }
  if (id === "objective") {
    const sites = countiesFor("s");
    const cap = Math.min(10,tracts.filter(t=>t.site && sites.includes(t.county)).length);
    if ($("objective").value === "target") $("count").value = cap;
    else if (config?.target != null) $("count").value = Math.max(locks.length,Math.min(cap,preferredCount));
  }
  if (id === "count") preferredCount = +$("count").value || 3;
  update();
};
$("settings").oninput = (e) => {
  converted.delete(e.target.id);
  if (e.target.type === "number" && ready) dirty();
};
$("settings").onsubmit = (e) => {
  e.preventDefault();
  if (!ready || !valid || $("run").disabled) return;
  if (step < 3) go(step + 1);
  else compare();
};
$("compareRoad").onclick = () => {
  if (task?.roads) return compare(true);
  if (!task) startRoads();
  if (task) task.compareWhenReady = true;
  if (innerWidth <= 760) $("roadBox").scrollIntoView();
};
function finish(error) {
  ready = true;
  $("settings").inert = false;
  $("run").disabled = false;
  $("status").textContent = error || "";
  progress();
}
async function compare(both = false, shared = null) {
  const id = generation;
  const index = both ? selected : -1;
  config = settings();
  ready = false;
  progress();
  $("settings").inert = true;
  $("pdfError").textContent = "";
  $("targetResult").hidden = $("pin").hidden = true;
  $("pdf").hidden = $("share").hidden = true;
  $("run").disabled = $("save").disabled = true;
  $("tables").hidden = $("detail").hidden = $("layer").hidden = true;
  $("options").replaceChildren();
  $("answer").textContent = $("metrics").textContent = "";
  if (shared) $("contrast").open = shared.open;
  else if (both) $("contrast").open = true;
  $("title").textContent = $("status").textContent = "Comparing layouts…";
  worker?.terminate();
  try {
    const needRoad = both || config.method === "road";
    const roads = needRoad ? task?.roads : null;
    if (needRoad && !roads) throw Error("Wait for roads to finish loading.");
    if (roads)
      config.roadSource = activePack
        ? { package: activePack }
        : {
            version: plan.version,
            base: plan.base,
            tiles: plan.files.map(([name, bytes, revision = plan.version]) => ({
              name,
              bytes,
              revision,
            })),
            missing: task.missing,
          };
    if (id !== generation) return;
    worker = new Worker("solver.js");
    const fail = (error) => {
      finish();
      dirty();
      $("status").textContent = error;
    };
    worker.onerror = () => fail("Calculation failed. Please retry.");
    worker.onmessage = ({ data }) => {
      if (id !== generation) return;
      if (data.error) return fail(data.error);
      finish();
      layouts = data.layouts;
      alternate = data.alternate;
      $("save").disabled = false;
      const target = shared
        ? layouts.findIndex(row => row.chosen.length === shared.layout)
        : index < 0 && config.target ? planning.firstMeeting(layouts,config.target) : index;
      show(target < 0 ? layouts.length - 1 : target);
      if (innerWidth <= 760) $("lab").scrollIntoView();
    };
    worker.postMessage(
      { config, roads, tracts: tracts.map(({ paths, path, ...t }) => t) },
      [],
    );
  } catch (e) {
    finish();
    dirty();
    $("status").textContent = e.message + " Retry the comparison.";
  }
}
async function load(shared = null) {
  clearImport();
  const id = ++generation;
  stopRoads();
  plan = null;
  region = $("region").value;
  ready = false;
  preview = false;
  step = furthest = 1;
  progress();
  worker?.terminate();
  locks = [];
  privateSites.clear();
  $("fixed").open = false;
  layouts = null;
  download?.abort();
  download = new AbortController();
  $("title").textContent = example
    ? "Preparing the Bay Area example…"
    : "Loading geography…";
  $("status").textContent = "Loading…";
  $("pdfError").textContent = "";
  $("targetResult").hidden = $("pin").hidden = true;
  $("pdf").hidden = $("share").hidden = true;
  $("run").disabled = $("save").disabled = true;
  $("tables").hidden = $("detail").hidden = $("layer").hidden = true;
  for (const k of [
    "answer",
    "metrics",
    "location",
    "counties",
    "legend",
    "canvas",
    "mapTitle",
  ])
    $(k).replaceChildren();
  try {
    const signal = download.signal;
    const [{ rows, pack }, saved] = await Promise.all([
      regionalData(region, signal),
      example ? resource("example.json", signal).then((r) => r.json()) : null,
    ]);
    if (!example) {
      await demographics(rows, signal);
      if (!pack && !networkIndex && country.roads)
        networkIndex = await fetch(country.roads.manifest, { signal })
          .then((r) => r.json())
          .catch(() => null);
      if (!pack && isUS) await includePublishedStates(networkIndex, rows, signal);
      if (!isUS && networkIndex) networkIndex.base = country.roads.base;
    }
    if (id !== generation) return;
    activePack = pack;
    tracts = rows;
    if (!isUS || region === "custom" || !bounds[region]) {
      bounds[region] = fitRegion(rows);
      cities[region] = [];
    }
    geometry();
    counties = [...new Set(rows.map((t) => t.county))].sort();
    if (example) {
      config = saved.config;
      layouts = saved.layouts;
      alternate = saved.alternate;
      for (const row of [...layouts, ...alternate])
        for (const r of row.records) if (r.d === null) r.d = Infinity;
      ready = true;
      $("save").disabled = false;
      show(layouts.length - 1);
      return;
    }
    $("population").options[0].disabled = !isUS || pack !== "bay";
    $("method").value = pack ? "road" : "direct";
    $("method").disabled = $("direction").disabled = !pack;
    defaults();
    const capacity = Math.min(10, rows.filter((t) => t.site).length);
    $("count").max = capacity;
    $("count").value = Math.min(capacity, preferredCount);
    $("counties").innerHTML =
      "<div>" + areaTitle + " <span>Demand</span><span>Sites</span></div>" +
      counties
        .map(
          (c, i) =>
            "<div>" +
            c +
            '<input aria-label="' +
            c +
            ' demand" type="checkbox" checked id="a' +
            i +
            '"><input aria-label="' +
            c +
            ' sites" type="checkbox" checked id="s' +
            i +
            '"></div>',
        )
        .join("");
    finish();
    lockList();
    go(1);
    if (shared) {
      try {
        restoreStudy(shared);
      } catch {
        invalidStudy();
      }
    }
  } catch (e) {
    if (id !== generation) return;
    $("title").textContent = "Region unavailable";
    $("answer").textContent = "Try another region or reload to retry.";
    $("status").textContent = e.message;
  }
}
const ordinal = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
function noun(count) {
  if (config.scenario === "health")
    return count === 1 ? "hospital" : "hospitals";
  if (config.scenario === "delivery") return count === 1 ? "hub" : "hubs";
  return count === 1 ? "facility" : "facilities";
}
function travel(value) {
  return isFinite(value) ? number(value) + " " + config.metric : "—";
}
function renderExperiment(row, index) {
  $("contrast").hidden = !alternate || $("save").disabled;
  if ($("contrast").hidden) return;
  const road = config.method === "road" ? row : alternate[index];
  const direct = config.method === "direct" ? row : alternate[index];
  const unique = (a, b) => a.chosen.filter((j) => !b.chosen.includes(j));
  const changed = unique(road, direct);
  $("difference").textContent = changed.length
    ? changed.length +
      " of " +
      road.chosen.length +
      " proposed sites change when the selection method changes."
    : "Both methods select the same sites.";
  $("average").textContent = $("mean").textContent;
  $("experiment").innerHTML = [
    ["Road network", "Road network", road],
    ["Straight-line", "Road network", direct.onRoads],
    ["Straight-line", "Straight-line", direct],
  ]
    .map(
      ([method, evaluation, result]) =>
        "<tr><td>" +
        method +
        "</td><td>" +
        evaluation +
        "</td><td>" +
        travel(result.mean) +
        "</td><td>" +
        percent(result.coverage) +
        "</td></tr>",
    )
    .join("");
  $("changes").replaceChildren();
  if (changed.length) {
    for (const [label, sites] of [
      ["Road network only", changed],
      ["Straight-line only", unique(direct, road)],
    ]) {
      const line = document.createElement("p");
      line.textContent =
        label +
        " — " +
        sites
          .map((j) => tracts[j].county + " " + country.zone + " " + zoneLabel(tracts[j]))
          .join(", ");
      $("changes").append(line);
    }
  }
  $("switch").textContent =
    config.method === "road" ? "Show straight-line layout" : "Show road layout";
}
let pinned = null;
function tableRow(body, values) {
  const tr = document.createElement("tr");
  for (const value of values) {
    const td = document.createElement("td");
    td.append(value);
    tr.append(td);
  }
  body.append(tr);
}
function siteBreakdown(row) {
  const demand = demandProfile(tracts,config);
  return planning.byFacility(row,demand,config).map(site => ({
    ...site, id:tracts[site.index].id, existing:config.locks.includes(site.index),
  }));
}
function showFacilities(row) {
  const stats = siteBreakdown(row);
  const weighted = stats[0].assigned == null;
  $("assignedLabel").hidden = weighted;
  $("assignedLabel").textContent = config.measure === "uploaded" ? "CSV weight" :
    config.measure === "homes" ? "Households" : "Residents";
  $("siteSummary").textContent = countLabel(stats.length,"site") + " · " +
    percent(1-row.unreachable) + " of demand assigned" +
    (weighted ? " · Relative demand weights" : "");
  $("siteRows").replaceChildren();
  stats.forEach((s,k) => {
    const t = tracts[s.index];
    const label = document.createElement("button");
    label.type = "button";
    label.textContent = (k+1) + ". " + t.county + " · " + (t.name || t.id) +
      (s.existing ? " (existing)" : config.locks.length ? " (proposed)" : "");
    label.onclick = () => {
      const [x,y] = project(t.x,t.y);
      const w = initial[2]/3, h = initial[3]/3;
      view = [x-w/2,y-h/2,w,h];
      position();
      inspectTract(s.index);
      $("map").scrollIntoView({block:"center"});
    };
    const cells = [label];
    if (!weighted) cells.push(config.measure === "uploaded"
      ? s.assigned.toLocaleString(undefined,{maximumSignificantDigits:7})
      : Math.round(s.assigned).toLocaleString());
    cells.push(percent(s.share),s.mean == null ? "—" : travel(s.mean),
      s.coverage == null ? "—" : percent(s.coverage));
    tableRow($("siteRows"),cells);
  });
}
function snapshotScenario() {
  const row = layouts[selected];
  const method = config.method === "road" ? "Road" : "Straight-line";
  const limit = displayValue(config.threshold)+" "+config.metric;
  const speed = config.metric === "min" ? " at "+displayValue(config.speed)+" "+(config.speedUnit || "km/h") : "";
  return {
    image:coverageMap(row,config.threshold,tracts,initial,project),
    privateDemand:config.measure === "uploaded",
    coverage:row.coverage,
    // Compare definitions, including actual selected weights for private CSVs.
    basis:JSON.stringify([country.code,config.area.slice().sort(),config.measure,
      config.ageBands,config.incomeBands,config.weights,config.metric,config.threshold,
      config.measure === "uploaded" ? tracts.filter(t=>config.area.includes(t.county) && t.uploaded)
        .map(t=>[t.id,t.uploaded]) : null]),
    values:{
      "Total sites": row.chosen.length,
      "Existing sites": config.locks.length,
      "Coverage": percent(row.coverage),
      "Mean travel": travel(row.mean),
      "90th percentile": travel(row.p90),
      "No modeled route": percent(row.unreachable),
      "Area": areaName(),
      "Demand areas": config.area.length <= 12 ? config.area.join(", ") : countLabel(config.area.length,country.area),
      "Site areas": config.sites.length <= 12 ? config.sites.join(", ") : countLabel(config.sites.length,country.area),
      "Demand": config.demandLabel,
      "Threshold": limit + speed,
      "Travel": method + (config.inbound ? " to sites" : " from sites"),
      "Objective": config.target ? "Fewest sites for "+config.target+"%" :
        config.objective === "median" ? "P-median" : "Maximum coverage",
      "Locations": row.chosen.map(j=>tracts[j].name || tracts[j].id).join(", "),
    }
  };
}
function renderComparison() {
  $("pin").hidden = false;
  $("pin").textContent = pinned ? "Replace pinned layout" : "Pin for comparison";
  $("scenarios").hidden = !pinned;
  $("scenarioMaps").replaceChildren();
  $("scenarioRows").replaceChildren();
  if (!pinned) return;
  const current = snapshotScenario();
  const change = (current.coverage-pinned.coverage)*100;
  $("scenarioDelta").textContent = pinned.basis !== current.basis
    ? "Demand, geography or thresholds differ. Compare the assumptions below before interpreting coverage."
    : Math.abs(change)<.05 ? "Coverage is unchanged to one decimal place."
    : "Selected coverage is "+Math.abs(change).toFixed(1)+" percentage points "+(change>0?"higher":"lower")+" than the pinned layout.";
  for (const [label,item] of [["Pinned",pinned],["Selected",current]]) {
    const figure = document.createElement("figure");
    const caption = document.createElement("figcaption");
    caption.textContent = label+" · "+countLabel(item.values["Total sites"],"site")+" · "+item.values.Coverage;
    const image = document.createElement("img");
    image.src = item.image;
    image.alt = label+" coverage in "+item.values.Area;
    figure.append(caption,image);
    $("scenarioMaps").append(figure);
  }
  for (const [key,value] of Object.entries(current.values)) {
    tableRow($("scenarioRows"),[key,pinned.values[key],value]);
    if (value !== pinned.values[key]) $("scenarioRows").lastElementChild.className="different";
  }
}
$("pin").onclick = () => {
  pinned = snapshotScenario();
  renderComparison();
  $("scenarios").scrollIntoView({block:"nearest"});
};
$("unpin").onclick = () => {
  pinned = null;
  renderComparison();
  $("pin").focus();
};
function showCoverageTarget() {
  $("targetResult").hidden = !config.target;
  if (!config.target) return;
  const index = planning.firstMeeting(layouts,config.target);
  const best = layouts.reduce((a,b)=>a.coverage>=b.coverage?a:b);
  const limit = config.target+"% within "+displayValue(config.threshold)+" "+config.metric;
  const size = index < 0 ? best.chosen.length : layouts[index].chosen.length;
  const extra = config.locks.length ? " ("+(size-config.locks.length)+" new)" : "";
  const bestPct = (100*best.coverage).toFixed(2);
  const result = index < 0
    ? "Target missed. Best found with "+countLabel(size,"site")+": "+
      (+bestPct >= config.target ? "just under "+config.target : bestPct)+"%."
    : "Smallest layout found for "+limit+" · "+countLabel(size,"site")+extra+
      " covering "+percent(layouts[index].coverage)+".";
  $("targetResult").textContent = (index < 0 ? "Target "+limit+" · " : "")+
    result+" Tested up to "+countLabel(config.count,"site")+".";
}

function show(index) {
  $("pdf").hidden = false;
  $("share").hidden = config.measure === "uploaded" || privateSites.size > 0;
  preview = false;
  $("tables").hidden = $("layer").hidden = false;
  if (!example) $("status").textContent = "";
  $("mapTitle").textContent = areaName();
  $("hint").textContent = example
    ? "Select a " + country.zone + " for details · Drag to pan"
    : "Select a " + country.zone + " for details or to mark an existing facility";
  $("compareRoad").hidden = example || !!plan?.error || !!alternate;
  $("compareRoad").disabled = !!task && !task.roads;
  if (!example && !alternate && !plan?.error)
    $("compareRoad").textContent = task?.roads
      ? "Compare distance methods"
      : "Compare distance methods · Load " + sizeLabel(plan);
  $("liveTotal").textContent = "";
  if (!example)
    $("availability").textContent =
      config.method === "direct"
        ? "Straight-line distances between zones."
        : "Directed road distances from OpenStreetMap.";
  selected = index;
  const row = layouts[index],
    count = row.chosen.length,
    previous = layouts[index - 1];
  const method = config.method === "road" ? "by road" : "in a straight line";
  const unit = config.metric;
  const limit = displayValue(config.threshold) + " " + unit;
  const subject = config.scenario === "delivery" ? "delivery hub" : noun(1);
  const population = config.measure === "bands" || labels[config.measure];
  const target =
    {
      bands: "selected residents",
      older: "residents aged 60+",
      young: "residents aged 20–39",
      population: "residents",
      homes: labels.homes.toLowerCase(),
    }[config.measure] || "modeled demand";
  const quantity = population ? "How many" : "How much";
  $("location").textContent =
    areaName() +
    " · " +
    (config.objective === "median" ? "P-median" : "Maximum coverage");
  const article = count === 8 ? "an" : "a";
  $("title").textContent = previous
    ? quantity +
      " more " +
      (population ? "people" : "demand") +
      " can " +
      article +
      " " +
      ordinal[count] +
      " " +
      subject +
      " reach?"
    : quantity +
      " " +
      (population ? "people" : "demand") +
      " can " +
      words[count] +
      " " +
      (count === 1 ? subject : noun(count)) +
      " reach?";
  if (config.measure === "homes")
    $("title").textContent = $("title").textContent.replace(
      "people",
      labels.homes.toLowerCase(),
    );
  if (config.scenario === "health" && config.inbound) {
    $("title").textContent = previous
      ? "How does " +
        article +
        " " +
        ordinal[count] +
        " hospital change access?"
      : "Who can reach " + words[count] + " " + noun(count) + "?";
  }
  let summary =
    percent(row.coverage) +
    " of " +
    target +
    (population ? " are" : " is") +
    " within " +
    limit +
    " " +
    method;
  if (previous) {
    const delta = (row.coverage - previous.coverage) * 100;
    const gain = Math.abs(delta).toFixed(1);
    const change =
      gain === "0.0"
        ? "unchanged at this precision"
        : (delta > 0 ? "up " : "down ") +
          gain +
          " percentage point" +
          (gain === "1.0" ? "" : "s");
    summary +=
      ", " + change + " from " + words[count - 1] + " " + noun(count - 1);
  }
  const existing = config.locks.length;
  const layoutName = n => !existing ? n + " " + noun(n) :
    n === existing ? "Current (" + n + ")" : "+" + (n-existing) + " new (" + n + " total)";
  if (existing) {
    $("title").textContent = index ? "Add " + (count-existing) + " " + noun(count-existing) +
      " to the current network" : "Current network · " + count + " " + noun(count);
    const base = layouts[0];
    summary = percent(row.coverage) + " within " + limit + " " + method;
    if (index) {
      const delta = (row.coverage - base.coverage)*100;
      summary += " vs. " + percent(base.coverage) + " today (" +
        (delta>0?"+":"") + delta.toFixed(1) + " pp)";
    }
    summary += " · Mean travel " + travel(row.mean);
    if (index) summary += " vs. " + travel(base.mean) + " today";
  }
  $("gainHeading").textContent = existing ? "Gain vs. current" : "Coverage gain";
  $("answer").textContent = summary + ".";
  if (example) {
    $("location").textContent = "Worked example · Bay Area delivery";
    $("bars").innerHTML =
      "<h3>Coverage within " +
      limit +
      "</h3>" +
      layouts
        .map(
          (l, i) =>
            '<div class="' +
            (i === index ? "emphasis" : "") +
            '">' +
            l.chosen.length +
            " " +
            noun(l.chosen.length) +
            '<div><span style="width:' +
            percent(l.coverage) +
            '"></span></div>' +
            percent(l.coverage) +
            "</div>",
        )
        .join("");
  }

  $("options").replaceChildren(
    ...layouts.map((layout, i) => {
      const button = document.createElement("button");
      const n = layout.chosen.length;
      button.textContent = layoutName(n);
      button.setAttribute("aria-pressed", i === index);
      button.onclick = () => {
        show(i);
        $("options").children[i].focus({ preventScroll: true });
      };
      return button;
    }),
  );
  $("metrics").textContent = [
    config.demandLabel,
    config.method === "road" ? "Road network" : "Straight-line",
    limit + (unit === "min" ? " at " + displayValue(config.speed) + " " + (config.speedUnit || "km/h") : ""),
    row.unreachable > 0.000001 ? percent(row.unreachable) + " without a modeled route" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  $("mean").textContent = unit === "min" ? "Mean time" : "Mean distance";
  renderExperiment(row, index);
  $("results").innerHTML = layouts
    .map((r, i) => {
      const n = r.chosen.length;
      const gain = i
        ? ((r.coverage - layouts[existing ? 0 : i - 1].coverage) * 100).toFixed(1) + " pp"
        : "—";
      return (
        '<tr class="' +
        (i === index ? "active" : "") +
        '" data-index="' +
        i +
        '"><td><button aria-pressed="' +
        (i === index) +
        '">' +
        layoutName(n) +
        "</button></td><td>" +
        travel(r.mean) +
        "</td><td>" +
        travel(r.p90) +
        '</td><td><span style="width:' +
        r.coverage * 65 +
        'px"></span>' +
        percent(r.coverage) +
        "</td><td>" +
        gain +
        "</td><td>" +
        percent(r.unreachable) +
        "</td></tr>"
      );
    })
    .join("");
  showFacilities(row);
  showCoverageTarget();
  renderComparison();
  const capacity = Math.min(10,tracts.filter(t => t.site && config.sites.includes(t.county)).length);
  $("expand").hidden = example || count >= capacity;
  $("expansionNote").hidden = example;
  $("expansionNote").textContent = (existing ? "Gold rings mark existing sites. Each expansion is optimized separately. " : "") +
    (count < capacity ? "Keep this layout fixed and test one more site." : "Site limit reached.");
  $("detail").hidden = true;
  $("tip").hidden = true;
  draw();
}
function inspectTract(i) {
  const t = tracts[i],
    layout = layouts?.[selected];
  if (preview && step === 1) {
    const k = counties.indexOf(t.county);
    setCounties(!($("a" + k).checked || $("s" + k).checked), k);
    return;
  }
  const record = layout?.records.find((r) => r.i === i);
  const assigned = record ? layout.chosen.indexOf(record.assigned) : -1;
  $("tip").hidden = true;
  $("detail").hidden = false;
  $("tractName").textContent = t.county + " · " + (isUS ? "Tract" : country.zone) + " " + zoneLabel(t);
  const trip = preview
    ? tractDemand(i)
    : !record
      ? "Outside demand area"
      : assigned < 0
        ? "No modeled route"
        : travel(record.d) + " · " + noun(1) + " " + (assigned + 1);
  $("facts").textContent =
    trip +
    " · " +
    t.population.toLocaleString() +
    " residents · " +
    (available.older ? t.older.toLocaleString() + " aged 60+" : country.zone + " " + zoneLabel(t));
  if (config.measure === "uploaded" && imported)
    $("facts").textContent = trip + " · CSV weight " + t.uploaded;
  else if (!example && country.indicator)
    $("facts").textContent +=
      " · " +
      (!isUS ? country.indicator.name + " · " + incomeNames[t.incomeBand]
        : t.income != null
        ? t.income.toLocaleString(country.locale, {style:"currency", currency:country.indicator.currency, maximumFractionDigits:0}) + " median household income"
        : "Median income unavailable");
  if (config.method === "road" && t.roadMatch) {
    const {offsetM,inZone} = t.roadMatch;
    $("facts").textContent += " · Estimated from a connected road " +
      offsetM.toLocaleString() + " m from the tract reference point" +
      (inZone ? "" : " (outside tract)") + ". Offset excluded from travel.";
  }
  $("lock").hidden = example || step !== 3;
  if ($("lock").hidden) return;
  const locked = locks.includes(i);
  const eligible = t.site && countiesFor("s").includes(t.county);
  $("lock").disabled = !locked && (!eligible || locks.length >= 10);
  $("lock").textContent = locked
    ? "Remove existing facility"
    : !eligible
      ? "Ineligible site"
      : locks.length >= 10
        ? "Site limit reached"
        : "Mark as existing";
  $("lock").onclick = () => {
    toggle(i);
    $("detail").hidden = true;
  };
}
$("hideDetail").onclick = () => ($("detail").hidden = true);
$("switch").onclick = () => {
  if (!alternate || $("save").disabled) return;
  [layouts, alternate] = [alternate, layouts];
  config.method = config.method === "road" ? "direct" : "road";
  $("method").value = config.method;
  if (!example) allowRoad = config.method === "road";
  finish();
  show(selected);
};
$("results").onclick = (e) => {
  const tr = e.target.closest("tr");
  if (tr) show(+tr.dataset.index);
};
function project(x, y) {
  const [west, south, east, north] = bounds[region];
  return [
    (x - west) * 1000 * Math.cos(((north + south) * Math.PI) / 360),
    (north - y) * 1000,
  ];
}
let regionView, countyEdges, countyLabels;
function fitCounties(n) {
  const included = new Set([...countiesFor("a"), ...countiesFor("s")]);
  if (n === 1 || included.size === counties.length) initial = regionView;
  else {
    const [west, south, east, north] = fitRegion(
      tracts.filter((t) => included.has(t.county)),
    );
    const [x, y] = project(west, north),
      [right, bottom] = project(east, south);
    const pad = Math.max(right - x, bottom - y) * 0.08;
    initial = [x - pad, y - pad, right - x + 2 * pad, bottom - y + 2 * pad];
  }
  view = initial.slice();
}
// Cancel edges shared by tracts in one county, retaining county boundaries.
function countyGeometry() {
  const grouped = new Map();
  for (const t of tracts) {
    if (!grouped.has(t.county))
      grouped.set(t.county, { edges: new Set(), x: 0, y: 0, n: 0 });
    const g = grouped.get(t.county);
    g.x += t.x;
    g.y += t.y;
    g.n++;
    for (const ring of t.path.split("Z")) {
      if (!ring) continue;
      const points = ring.slice(1).split("L");
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        const edge = a < b ? a + "L" + b : b + "L" + a;
        if (!g.edges.delete(edge)) g.edges.add(edge);
      }
    }
  }
  countyEdges = Array.from(
    grouped.values(),
    (g) => "M" + Array.from(g.edges).join("M"),
  ).join("");
  countyLabels = Array.from(grouped, ([c, g]) => [c, g.x / g.n, g.y / g.n]);
}
function geometry() {
  for (const t of tracts) {
    t.path = t.paths
      .map(
        (ring) =>
          "M" +
          ring
            .map(([x, y]) =>
              project(x, y)
                .map((v) => v.toFixed(1))
                .join(","),
            )
            .join("L") +
          "Z",
      )
      .join("");
  }
  const [, south, east] = bounds[region];
  const [w, h] = project(east, south);
  const padding = Math.max(w, h) * 0.035;
  initial = [-padding, -padding, w + 2 * padding, h + 2 * padding];
  regionView = initial;
  view = initial.slice();
  if (!example) countyGeometry();
}
function tractDemand(i) {
  if (!profile?.demand.includes(+i)) return "Outside selected demand";
  return percent(profile.mass[i] / profile.total) + " of demand";
}
function draw() {
  if (!layouts && !preview) return;
  const row = layouts?.[selected],
    layer = preview ? (step === 1 ? "county" : "demand") : $("layer").value;
  const records = new Map(row?.records.map((r) => [r.i, r]));
  const result = preview ? profile : demandProfile(tracts, config);
  const scores = result?.mass || [];
  const max = Math.max(0, ...scores);
  const geoColors = ["#e6e5dc", "#83cbbb", "#f3b776", "#176d61"];
  const countyColor = (c) =>
    geoColors[
      Number(config.area.includes(c)) + 2 * Number(config.sites.includes(c))
    ];
  const colors = ["#edf5e9", "#bde3cc", "#75c3ac", "#269685", "#09544f"];
  const polygons = tracts.map((t, i) => {
    const r = records.get(i);
    let fill = "#f1f0e8";
    if (layer === "county") fill = countyColor(t.county);
    else if (layer === "demand" && scores[i] > 0)
      fill = colors[Math.min(4, Math.floor(5 * Math.sqrt(scores[i] / max)))];
    else if (r && layer !== "demand") {
      if (r.assigned < 0) fill = "#89979a";
      else if (layer === "gaps")
        fill = r.d <= config.threshold ? "#57b6a3" : "#efa368";
      else fill = palette[row.chosen.indexOf(r.assigned)];
    }
    return '<path data-i="' + i + '" fill="' + fill + '" d="' + t.path + '"/>';
  });
  const legend =
    layer === "county"
      ? geoColors.map((c, i) => [
          c,
          ["Excluded", "Demand only", "Sites only", "Both"][i],
        ])
      : layer === "areas"
        ? row.chosen.map((_, i) => [palette[i], "Site " + (i + 1)])
        : layer === "gaps"
          ? [
              ["#57b6a3", "Within"],
              ["#efa368", "Beyond"],
            ]
          : [
              ["#f1f0e8", "No demand"],
              [colors[0], "Lower"],
              [colors[1], ""],
              [colors[2], ""],
              [colors[3], ""],
              [colors[4], "Higher"],
            ];
  if (layer === "areas" || layer === "gaps")
    legend.push(["#89979a", "No modeled route"]);
  $("legend").innerHTML = legend
    .map(
      ([color, label]) =>
        '<span><i style="background:' + color + '"></i>' + label + "</span>",
    )
    .join("");
  $("canvas").innerHTML =
    polygons.join("") +
    (layer === "county"
      ? '<path class="boundary" d="' + countyEdges + '"/>'
      : "") +
    '<g id="markers"></g>';
  $("canvas").onpointermove = (e) => {
    if (drag) {
      const scale = mapScale();
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      view[0] = drag.left - dx * scale;
      view[1] = drag.top - dy * scale;
      position();
      return;
    }
    if (!$("detail").hidden) return;
    const i = e.target.dataset.i;
    $("tip").hidden = i === undefined;
    if (i === undefined) return;
    const t = tracts[i],
      r = records.get(+i);
    if (preview) {
      $("tip").textContent =
        t.county +
        " · " +
        (step === 1 ? "Click to toggle " + country.area : tractDemand(i));
      return;
    }
    $("tip").textContent =
      t.county +
      " · " +
      (t.name || t.id) +
      " · " +
      (r
        ? isFinite(r.d)
          ? number(r.d) + " " + config.metric
          : "No modeled route"
        : config.measure === "uploaded" ? "No selected demand" : "Outside demand area") +
      " · " +
      (config.measure === "uploaded" ? "CSV weight " + t.uploaded : available.older ? t.older.toLocaleString() + " aged 60+" : t.population.toLocaleString() + " residents") +
      (t.site ? "" : " · Ineligible site");
  };
  position();
}
function mapScale() {
  return Math.max(
    view[2] / $("canvas").clientWidth,
    view[3] / $("canvas").clientHeight,
  );
}
function position() {
  if (!layouts && !preview) return;
  $("canvas").setAttribute("viewBox", view.join(" "));
  const scale = mapScale(),
    chosen = layouts?.[selected]?.chosen || [];
  const places = preview && step === 1 ? countyLabels : cities[region];
  const placed = [];
  const names = places.map(([name, x, y]) => {
    const [cx, cy] = project(x, y);
    const margin = (name.length * 3.1 + 2) * scale;
    const center = view[0] + view[2] / 2;
    if (
      Math.abs(cx - center) + margin > (scale * $("canvas").clientWidth) / 2 ||
      Math.abs(cy - view[1] - view[3] / 2) + 9 * scale >
        (scale * $("canvas").clientHeight) / 2
    )
      return "";
    if (
      placed.some(
        ([px, py, w]) =>
          Math.abs(px - cx) < (w + name.length) * 3.1 * scale &&
          Math.abs(py - cy) < 14 * scale,
      )
    )
      return "";
    placed.push([cx, cy, name.length]);
    const nearby = chosen.some((j) => {
      const [sx, sy] = project(tracts[j].x, tracts[j].y);
      return Math.abs(cx - sx) < scale * 55 && Math.abs(cy - sy) < scale * 21;
    });
    return (
      '<text transform="translate(' +
      [cx, cy + (nearby ? scale * 33 : 0)] +
      ") scale(" +
      scale +
      ')" text-anchor="middle" font-size="11" font-weight="600" stroke="white" stroke-width="3" paint-order="stroke" fill="#413630">' +
      name +
      "</text>"
    );
  });
  const dots = [...new Set([...chosen, ...(step === 3 ? locks : [])])].map(
    (j) => {
      const t = tracts[j],
        index = chosen.indexOf(j);
      return (
        '<g transform="translate(' +
        project(t.x, t.y) +
        ") scale(" +
        scale +
        ')"><circle r="13" fill="#59473c" stroke="' +
        (locks.includes(j) ? "#f0c777" : "white") +
        '" stroke-width="3"/><text fill="white" text-anchor="middle" y="4" font-weight="700" font-size="12">' +
        (index < 0 ? locks.indexOf(j) + 1 : index + 1) +
        "</text></g>"
      );
    },
  );
  $("markers").style.pointerEvents = "none";
  $("markers").innerHTML = names.concat(dots).join("");
}
function zoom(factor) {
  if (
    !view ||
    view[2] * factor < initial[2] / 40 ||
    view[2] * factor > initial[2] * 1.5
  )
    return;
  view = [
    view[0] + (view[2] * (1 - factor)) / 2,
    view[1] + (view[3] * (1 - factor)) / 2,
    view[2] * factor,
    view[3] * factor,
  ];
  position();
}
$("plus").onclick = () => zoom(0.7);
$("minus").onclick = () => zoom(1 / 0.7);
$("home").onclick = () => {
  if (initial) {
    view = initial.slice();
    position();
  }
};
$("canvas").onpointerdown = (e) => {
  if (!layouts && !preview) return;
  moved = false;
  drag = {
    x: e.clientX,
    y: e.clientY,
    left: view[0],
    top: view[1],
    i: e.target.dataset.i,
  };
  $("canvas").setPointerCapture(e.pointerId);
  $("tip").hidden = true;
};
$("canvas").onpointerup = () => {
  const i = ready ? drag?.i : undefined;
  drag = null;
  if (!moved && i !== undefined) inspectTract(+i);
};
$("canvas").onpointercancel = () => (drag = null);
$("canvas").onpointerleave = () => ($("tip").hidden = true);
window.onresize = position;
$("layer").onchange = draw;

$("help").onclick = () => $("info").showModal();
$("close").onclick = () => $("info").close();
$("save").onclick = () => {
  const output = {
    app: "Facility Location Lab",
    country: country.code, datasetVersion: country.version, source: country.source,
    ageGroups: ageNames, indicator: country.indicator ?? null,
    areaIds: config.countyIds,
    selectedSites: layouts[selected].chosen.length,
    facilityStats: siteBreakdown(layouts[selected]),
    config,
    [isUS ? "tractIds" : "zoneIds"]: tracts.map((t) => t.id),
    ...(config.measure === "uploaded" ? {zoneWeights: tracts.map(t => config.area.includes(t.county) ? t.uploaded : 0)} : {}),
    layouts,
    alternate,
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(output)], { type: "application/json" }),
  );
  link.download = "facility-location-lab-" + (isUS ? "" : country.code + "-") + region + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

function studyUrl() {
  const code = new Map(tracts.map(t => [areaId(t), t.county]));
  const state = {
    region, counties: config.countyIds.map(id => id +
      (Number(config.area.includes(code.get(id))) + 2 * Number(config.sites.includes(code.get(id))))),
    preset: example ? config.scenario : $("preset").value,
    kind: config.scenario, population: config.measure,
    ages: config.ageBands || [1], income: config.incomeBands || [0, 1, 2, 3, 4],
    weights: Object.keys(labels).map(key => config.weights[key] ?? (available[key] ? 1 : 0)),
    count: config.count, metric: config.metric, method: config.method,
    threshold: config.threshold, speed: config.metric === "min" ? config.speed : 35,
    speedUnit: config.metric === "min" ? config.speedUnit : "km/h",
    objective: config.objective, target: config.target, direction: config.inbound ? "in" : "out",
    locks: config.locks.map(i => tracts[i].id),
    layout: layouts[selected].chosen.length, layer: $("layer").value,
    both: !!alternate, open: !!alternate && $("contrast").open,
  };
  return location.origin + location.pathname + labPath + studyLinks.encode(state);
}

$("share").onclick = () => {
  $("shareUrl").value = studyUrl();
  $("copyStatus").textContent = "";
  $("shareBox").showModal();
  $("shareUrl").select();
};
$("shareUrl").onclick = () => $("shareUrl").select();
$("closeShare").onclick = () => $("shareBox").close();
$("copyLink").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("shareUrl").value);
    $("copyStatus").textContent = "Link copied.";
  } catch {
    $("shareUrl").focus();
    $("shareUrl").select();
    $("copyStatus").textContent = "Copy the selected link using your device’s Copy command.";
  }
};

function restoreStudy(s) {
  const check = studyLinks.check;
  const flags = new Map(s.counties.map(c => [c.slice(0, -1), +c.at(-1)]));
  const byName = new Map(tracts.map(t => [t.county, flags.get(areaId(t))]));
  check(s.population !== "study" || isUS && activePack === "bay");
  const fixed = s.locks.map(id => tracts.findIndex(t => t.id === id && t.site));
  check(fixed.every(i => i >= 0 && (byName.get(tracts[i].county) & 2)));
  counties.forEach((name, i) => {
    $("a" + i).checked = !!(byName.get(name) & 1);
    $("s" + i).checked = !!(byName.get(name) & 2);
  });
  for (const key of ["preset", "kind", "population", "count", "metric",
    "objective", "direction", "layer"]) $(key).value = s[key];
  if (s.target) {
    $("objective").value = "target";
    $("coverageTarget").value = s.target;
  }
  $("speedUnit").value = s.speedUnit || "km/h";
  setQuantity("threshold", s.threshold);
  setQuantity("speed", s.speed);
  for (const key of ["ages", "income"])
    for (const box of $(key).querySelectorAll("input"))
      box.checked = s[key].includes(+box.value);
  Object.keys(labels).forEach((key, i) => $("w" + key).value = available[key] ? s.weights[i] : 0);
  preferredCount = s.count;
  locks = fixed;
  allowRoad = s.method === "road";
  update();
  check(valid && (!(allowRoad || s.both) || !plan.error));
  go(3);
  check(valid);
  if (allowRoad || s.both) {
    if (!task) startRoads();
    task.shared = s;
  } else compare(false, s);
}

function invalidStudy() {
  history.replaceState(null, "", location.pathname + labPath);
  $("region").value = Object.keys(packages)[0];
  allowRoad = true;
  preferredCount = 3;
  $("preset").value = "general";
  load().then(() => {
    if (ready) $("status").textContent =
      "This shared analysis is invalid or no longer available. Check the link or start a new study.";
  });
}

async function start() {
  if (datasets.requested !== country.code) return invalidStudy();
  if (example || !location.hash) return load();
  try {
    const s = studyLinks.decode(location.hash);
    const ids = s.counties.map(c => c.slice(0, -1));
    if (s.population === "mix") studyLinks.check(Object.keys(labels).every((key,i) => available[key] || !s.weights[i]));
    if (s.region === "custom") {
      await loadCatalog();
      studyLinks.check(ids.every(id => Object.hasOwn(catalog, id)) &&
        ids.reduce((n, id) => n + catalog[id].count, 0) <= MAX_TRACTS);
      currentIds = ids.sort();
      $("custom").hidden = false;
      $("custom").textContent = ids.length === 1 ? countyName(ids[0]) : ids.length + " selected " + country.areas;
    } else {
      studyLinks.check(ids.join() === packages[s.region].ids.join());
    }
    $("region").value = s.region;
    return load(s);
  } catch {
    invalidStudy();
  }
}
window.addEventListener("hashchange", () => {
  if (!example) location.reload();
});
start();

$("pdf").onclick = async () => {
  const button = $("pdf");
  button.disabled = true;
  button.textContent = "Preparing PDF…";
  $("pdfError").textContent = "";
  try {
    const report = {
      cfg: config, rows: layouts, index: selected, zones: tracts, extent: initial,
      projectPoint: project, area: areaName(), source: country.source,
      metrics: $("metrics").textContent, summary: $("answer").textContent,
      weight: config.measure === "uploaded" ? demandProfile(tracts,config).totals.uploaded : null,
    };
    await loadPdf();
    if (report.rows !== layouts || report.index !== selected || !ready) return;
    const bytes = await makeReport(report);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], {type:"application/pdf"}));
    link.download = "facility-location-lab-" + report.cfg.region + "-" +
      report.rows[report.index].chosen.length + "-sites.pdf";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) {
    console.error(error);
    $("pdfError").textContent = "PDF export failed. Please retry.";
  } finally {
    button.disabled = false;
    button.textContent = "Export PDF";
  }
};
