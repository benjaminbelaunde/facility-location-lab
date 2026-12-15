const $ = (id) => document.getElementById(id);
const labels = {
  population: "All residents",
  older: "Ages 60+",
  young: "Ages 20–39",
  homes: "Households",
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

function preset() {
  const hospital = $("preset").value === "health";
  $("layer").value = hospital ? "gaps" : "areas";
  $("population").value = hospital
    ? "older"
    : activePack === "bay"
      ? "study"
      : "homes";
  $("objective").value = hospital ? "coverage" : "median";
  $("direction").value = hospital ? "in" : "out";
  $("metric").value = hospital ? "min" : "km";
  $("threshold").value = hospital ? 30 : 50;
  $("mix").hidden = true;
  $("speedLabel").hidden = !hospital;
  $("speed").disabled = !hospital;
}
function countiesFor(key) {
  return counties.filter((_, i) => $(key + i).checked);
}
function lockList() {
  $("lockTitle").textContent = "Locked sites (" + locks.length + ")";
  $("locks").innerHTML = locks
    .map(
      (i) =>
        '<button type="button" data-remove="' +
        i +
        '">' +
        tracts[i].county +
        " " +
        tracts[i].id.slice(5) +
        " ×</button>",
    )
    .join(" ");
}
function dirty() {
  $("save").disabled = true;
  $("contrast").hidden = true;
  $("status").textContent =
    "Settings changed. Compare to update the map and results.";
  $("summary").textContent =
    countiesFor("a").length +
    " demand counties · " +
    countiesFor("s").length +
    " site counties";
}
function toggle(i) {
  if (!tracts[i].site || !ready) return;
  if (locks.includes(i)) locks = locks.filter((j) => j !== i);
  else {
    if (!countiesFor("s").includes(tracts[i].county) || locks.length >= 10) {
      $("status").textContent =
        "Check eligible counties and the 10-site limit.";
      return;
    }
    locks.push(i);
    $("count").value = Math.max(locks.length, +$("count").value);
  }
  $("fixed").open = true;
  lockList();
  dirty();
  draw();
}
$("locks").onclick = (e) => {
  if (e.target.dataset.remove) toggle(+e.target.dataset.remove);
};
$("settings").onchange = (e) => {
  if (e.target.id === "count") preferredCount = +$("count").value || 3;
  if (e.target.id === "region") return load();
  if (e.target.id === "preset") preset();
  $("mix").hidden = $("population").value !== "mix";
  $("speedLabel").hidden = $("metric").value !== "min";
  $("speed").disabled = $("speedLabel").hidden;
  if (e.target.id === "population" && $("mix").hidden) {
    for (const key of Object.keys(labels))
      $("w" + key).value = Math.max(0, Math.min(1000, +$("w" + key).value));
  }
  if (ready) dirty();
};
function compare(data) {
  const key = $("population").value;
  config = {
    region,
    version: "2026.12.2",
    countyIds: region === "custom" ? currentIds : packages[region].ids,
    method: $("method").value,
    area: countiesFor("a"),
    sites: countiesFor("s"),
    locks: locks.slice(),
    metric: $("metric").value,
    speed: +$("speed").value,
    threshold: +$("threshold").value,
    count: +$("count").value,
    inbound: $("direction").value === "in",
    objective: $("objective").value,
    weights:
      key === "mix"
        ? Object.fromEntries(
            Object.keys(labels).map((k) => [k, +$("w" + k).value]),
          )
        : { [key]: 1 },
    measure: key,
  };
  ready = false;
  $("contrast").hidden = true;
  $("settings").inert = true;
  $("tip").hidden = true;
  $("run").disabled = $("save").disabled = true;
  $("status").textContent = "Comparing layouts…";
  $("results").innerHTML =
    $("metrics").innerHTML =
    $("canvas").innerHTML =
    $("sites").innerHTML =
    $("legend").innerHTML =
      "";
  layouts = null;
  worker.postMessage(
    { ...data, config },
    data?.roads ? [data.roads.buffer] : [],
  );
}
$("settings").onsubmit = (e) => {
  e.preventDefault();
  if (ready) compare();
};
function finish(error) {
  ready = true;
  $("settings").inert = false;
  $("run").disabled = false;
  $("status").textContent =
    error ||
    (config.method === "direct"
      ? "Great-circle estimates · 2023 Census tracts"
      : "Directed road distances · 2023 Census tracts");
}
async function load() {
  const id = ++generation;
  region = $("region").value;
  ready = false;
  worker?.terminate();
  locks = [];
  layouts = null;
  download?.abort();
  download = new AbortController();
  $("contrast").hidden = true;
  $("availability").textContent = "";
  $("tip").hidden = true;
  $("title").textContent = "Preparing region…";
  $("summary").textContent = "Counties";
  lockList();
  $("run").disabled = $("save").disabled = true;
  $("status").textContent = "Loading regional data…";
  for (const key of [
    "canvas",
    "metrics",
    "results",
    "legend",
    "sites",
    "counties",
  ])
    $(key).innerHTML = "";
  $("location").textContent = $("region").selectedOptions[0].text.toUpperCase();
  try {
    const { rows, roads, pack } = await regionalData(region, download.signal);
    if (id !== generation) return;
    activePack = pack;
    $("population").options[0].disabled = pack !== "bay";
    $("method").options[0].disabled = !roads;
    $("method").value = roads ? "road" : "direct";
    $("method").disabled = !roads;
    $("direction").disabled = !roads;
    const missing = roads
      ? rows.filter((t, i) => !Number.isFinite(roads[i * rows.length + i]))
          .length
      : 0;
    $("availability").textContent = roads
      ? "Both methods available." +
        (missing ? " " + missing + " tracts lack a road match." : "")
      : "Straight-line only. Road data is unavailable for this selection.";
    if (region === "custom" || !bounds[region]) {
      bounds[region] = fitRegion(rows);
      cities[region] = [];
    }
    preset();
    tracts = rows;
    const capacity = Math.min(10, rows.filter((t) => t.site).length);
    $("count").max = capacity;
    $("count").value = Math.min(capacity, preferredCount);
    counties = [...new Set(tracts.map((t) => t.county))].sort();
    $("counties").innerHTML =
      "<div>County <span>Demand</span><span>Sites</span></div>" +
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
    lockList();
    dirty();
    geometry();
    worker = new Worker("solver.js");
    worker.onerror = () => {
      if (id === generation) finish("Worker failed. Reload to retry.");
    };
    worker.onmessage = ({ data }) => {
      if (id !== generation) return;
      finish(data.error);
      alternate = data.alternate;
      if (data.error) return;
      layouts = data.layouts;
      $("save").disabled = false;
      show(layouts.length - 1);
    };
    compare({ roads, tracts: tracts.map(({ paths, path, ...row }) => row) });
  } catch (error) {
    if (id === generation) {
      $("title").textContent = "Region unavailable";
      $("status").textContent =
        error.message + " Choose the region again to retry.";
    }
  }
}

function show(index) {
  selected = index;
  const row = layouts[index],
    unit = config.metric,
    limit = config.threshold + " " + unit;
  $("location").textContent =
    $("region").selectedOptions[0].text.toUpperCase() +
    " · " +
    (config.method === "direct" ? "STRAIGHT-LINE" : "ROAD NETWORK");
  if (alternate && !$("save").disabled) {
    const road = config.method === "road" ? row : alternate[index];
    const direct = config.method === "direct" ? row : alternate[index];
    const changed = road.chosen.filter(
      (j) => !direct.chosen.includes(j),
    ).length;
    $("contrast").hidden = false;
    $("difference").textContent =
      changed +
      " of " +
      row.chosen.length +
      " sites change. Mean " +
      (unit === "km" ? "distance" : "time") +
      " is " +
      number(road.mean) +
      " " +
      unit +
      " by road and " +
      number(direct.mean) +
      " " +
      unit +
      " in a straight line. Coverage is " +
      percent(road.coverage) +
      " and " +
      percent(direct.coverage) +
      ", respectively.";
    $("difference").textContent +=
      " Using roads to evaluate both layouts, the straight-line sites cover " +
      percent(direct.onRoads.coverage) +
      " with a mean of " +
      number(direct.onRoads.mean) +
      " " +
      unit +
      ".";
    $("switch").textContent =
      config.method === "road"
        ? "Show straight-line layout"
        : "Show road layout";
  }
  const raw = labels[config.measure];
  const covered = row.records.reduce(
    (sum, r) =>
      sum + (r.d <= config.threshold ? tracts[r.i][config.measure] : 0),
    0,
  );
  $("title").textContent =
    row.chosen.length +
    " " +
    (row.chosen.length === 1 ? "facility" : "facilities") +
    " · " +
    (config.objective === "median" ? "P-median" : "Maximum coverage");
  $("metrics").innerHTML = [
    ["Mean · " + unit, number(row.mean)],
    ["90th percentile · " + unit, number(row.p90)],
    ["Within " + limit, percent(row.coverage)],
    raw
      ? [
          config.measure === "homes" ? "Households served" : "Residents served",
          covered.toLocaleString("en-US"),
        ]
      : ["Unreachable", percent(row.unreachable)],
  ]
    .map(
      ([name, value]) =>
        "<div>" + name + "<strong>" + value + "</strong></div>",
    )
    .join("");
  $("results").innerHTML = layouts
    .map(
      (r, i) =>
        '<tr class="' +
        (i === index ? "active" : "") +
        '" data-index="' +
        i +
        '"><td><button>' +
        r.chosen.length +
        "</button></td><td>" +
        number(r.mean) +
        " " +
        unit +
        "</td><td>" +
        number(r.p90) +
        " " +
        unit +
        '</td><td><span style="width:' +
        r.coverage * 80 +
        'px"></span>' +
        percent(r.coverage) +
        "</td><td>" +
        (i
          ? ((r.coverage - layouts[i - 1].coverage) * 100).toFixed(1) + " pp"
          : "—") +
        "</td><td>" +
        percent(r.unreachable) +
        "</td></tr>",
    )
    .join("");
  $("sites").textContent = row.chosen
    .map(
      (j, i) =>
        i +
        1 +
        ". " +
        tracts[j].county +
        " · " +
        tracts[j].id +
        (config.locks.includes(j) ? " (locked)" : ""),
    )
    .join("     /     ");
  draw();
}
$("switch").onclick = () => {
  if (!alternate || $("save").disabled) return;
  [layouts, alternate] = [alternate, layouts];
  config.method = config.method === "road" ? "direct" : "road";
  $("method").value = config.method;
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
  view = initial.slice();
}
function draw() {
  if (!layouts) return;
  const row = layouts[selected],
    layer = $("layer").value;
  const records = new Map(row.records.map((r) => [r.i, r]));
  const scores = new Float64Array(tracts.length);
  for (const [k, w] of Object.entries(config.weights)) {
    const sum = row.records.reduce((s, r) => s + tracts[r.i][k], 0);
    if (w)
      for (const r of row.records) scores[r.i] += (tracts[r.i][k] * w) / sum;
  }
  const max = Math.max(...scores);
  const colors = ["#edf5e9", "#bde3cc", "#75c3ac", "#269685", "#09544f"];
  const polygons = tracts.map((t, i) => {
    const r = records.get(i);
    let fill = "#f1f0e8";
    if (r) {
      if (layer === "demand")
        fill = colors[Math.min(4, Math.floor(5 * Math.sqrt(scores[i] / max)))];
      else if (r.assigned < 0) fill = "#89979a";
      else if (layer === "gaps")
        fill = r.d <= config.threshold ? "#57b6a3" : "#efa368";
      else fill = palette[row.chosen.indexOf(r.assigned)];
    }
    return '<path data-i="' + i + '" fill="' + fill + '" d="' + t.path + '"/>';
  });
  const legend =
    layer === "areas"
      ? row.chosen.map((_, i) => [palette[i], "Site " + (i + 1)])
      : layer === "gaps"
        ? [
            ["#57b6a3", "Within"],
            ["#efa368", "Beyond"],
          ]
        : [
            [colors[0], "Lower"],
            [colors[4], "Higher"],
          ];
  if (layer !== "demand") legend.push(["#89979a", "Unreachable"]);
  $("legend").innerHTML = legend
    .map(
      ([color, label]) =>
        '<span><i style="background:' + color + '"></i>' + label + "</span>",
    )
    .join("");
  $("canvas").innerHTML = polygons.join("") + '<g id="markers"></g>';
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
    const i = e.target.dataset.i;
    $("tip").hidden = i === undefined;
    if (i === undefined) return;
    const t = tracts[i],
      r = records.get(+i);
    $("tip").textContent =
      t.county +
      " · " +
      t.id +
      " · " +
      (r
        ? isFinite(r.d)
          ? number(r.d) + " " + config.metric
          : "Unreachable"
        : "Outside demand area") +
      " · " +
      t.older.toLocaleString() +
      " aged 60+" +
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
  if (!layouts) return;
  $("canvas").setAttribute("viewBox", view.join(" "));
  const scale = mapScale(),
    chosen = layouts[selected].chosen;
  const names = cities[region].map(([name, x, y]) => {
    const [cx, cy] = project(x, y);
    const nearby = chosen.some((j) => {
      const [sx, sy] = project(tracts[j].x, tracts[j].y);
      return Math.abs(cx - sx) < scale * 55 && Math.abs(cy - sy) < scale * 21;
    });
    return (
      '<text transform="translate(' +
      [cx, cy + (nearby ? scale * 33 : 0)] +
      ") scale(" +
      scale +
      ')" text-anchor="middle" font-size="11" font-weight="600" stroke="white" stroke-width="3" paint-order="stroke" fill="#344749">' +
      name +
      "</text>"
    );
  });
  const dots = [...new Set([...chosen, ...locks])].map((j) => {
    const t = tracts[j],
      index = chosen.indexOf(j);
    return (
      '<g transform="translate(' +
      project(t.x, t.y) +
      ") scale(" +
      scale +
      ')"><circle r="13" fill="#153e3a" stroke="' +
      (locks.includes(j) ? "#ffdb77" : "white") +
      '" stroke-width="3"/><text fill="white" text-anchor="middle" y="4" font-weight="700" font-size="12">' +
      (index < 0 ? "+" : index + 1) +
      "</text></g>"
    );
  });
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
  if (!layouts) return;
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
  const i = drag?.i;
  drag = null;
  if (!moved && i !== undefined) toggle(+i);
};
$("canvas").onpointercancel = () => (drag = null);
$("canvas").onpointerleave = () => ($("tip").hidden = true);
window.onresize = position;
$("layer").onchange = draw;
$("help").onclick = () => $("info").showModal();
$("close").onclick = () => $("info").close();
$("save").onclick = () => {
  const output = {
    config,
    tractIds: tracts.map((t) => t.id),
    layouts,
    alternate,
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(output)], { type: "application/json" }),
  );
  link.download = "atlas-" + region + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
load();
