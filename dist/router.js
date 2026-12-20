// Road data © OpenStreetMap contributors, ODbL. See network/DATA.md.
const dataset =
  "https://raw.githubusercontent.com/benjaminbelaunde/facility-location-lab/";
const limit = 1100000;
async function tileBytes(response, expected) {
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== expected) throw Error("Incomplete road tile.");
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const data = new Uint32Array(await new Response(stream).arrayBuffer());
  if (data[0] !== 0x314c4c46 || data.length !== 3 + 4 * data[1] + 3 * data[2])
    throw Error("Invalid road tile.");
  return data;
}
async function graph(plan, progress) {
  const cache = await self.caches?.open("lab-osm-1").catch(() => null);
  const lookup = new Map(),
    tiles = [];
  let cursor = 0,
    done = 0,
    n = 0,
    m = 0,
    longitude = new Int32Array(limit),
    latitude = new Int32Array(limit);
  async function load() {
    while (cursor < plan.files.length) {
      const [path, bytes, revision = plan.version] = plan.files[cursor++];
      const url = (plan.base || dataset) + revision + "/" + path;
      let data;
      const hit = await cache?.match(url).catch(() => null);
      if (hit) data = await tileBytes(hit, bytes).catch(() => null);
      for (let retry = 0; !data; retry++) {
        try {
          const response = await fetch(url, {
            signal: AbortSignal.timeout(40000),
            credentials: "omit",
          });
          if (!response.ok) throw Error("Road file unavailable.");
          const copy = cache && response.clone();
          data = await tileBytes(response, bytes);
          if (copy) await cache.put(url, copy).catch(() => {});
        } catch (error) {
          if (retry) throw error;
        }
      }
      const ids = new Uint32Array(data[1]);
      for (let i = 0; i < ids.length; i++) {
        const p = 3 + 4 * i;
        const id = data[p] + 4294967296 * data[p + 1];
        let idx = lookup.get(id);
        if (idx === undefined) {
          if (n >= limit)
            throw Error("Too many junctions. Select fewer areas.");
          idx = n++;
          lookup.set(id, idx);
          longitude[idx] = data[p + 2];
          latitude[idx] = data[p + 3];
        }
        ids[i] = idx;
      }
      const edges = data.subarray(3 + 4 * ids.length);
      for (let i = 0; i < edges.length; i += 3) {
        edges[i] = ids[edges[i]];
        edges[i + 1] = ids[edges[i + 1]];
        m += edges[i + 2] & 3 ? 1 : 2;
      }
      tiles.push(edges);
      progress("Reading road files", ++done, plan.files.length);
    }
  }
  await Promise.all(Array.from({ length: 4 }, load));
  lookup.clear();
  return { n, m, tiles, longitude, latitude };
}
function buildCSR(engine, graph) {
  const { tiles, n, m } = graph;
  const { memory, base } = engine;
  const offset = base(),
    end = offset + 4 * (5 * n + 1 + 2 * m);
  if (end > memory.buffer.byteLength)
    memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
  const data = new Uint32Array(memory.buffer, offset);
  const start = data.subarray(0, n + 1),
    to = data.subarray(n + 1, n + 1 + m),
    cost = data.subarray(n + 1 + m, n + 1 + 2 * m);
  const targets = data.subarray(n + 1 + 2 * m, 2 * n + 1 + 2 * m),
    dist = data.subarray(2 * n + 1 + 2 * m, 3 * n + 1 + 2 * m);
  start.fill(0);
  targets.fill(0);
  for (const edges of tiles)
    for (let i = 0; i < edges.length; i += 3) {
      const d = edges[i + 2] & 3;
      if (d !== 2) start[edges[i] + 1]++;
      if (d !== 1) start[edges[i + 1] + 1]++;
    }
  for (let i = 1; i <= n; i++) start[i] += start[i - 1];
  const cursor = start.slice(),
    incoming = new Uint8Array(n);
  function add(a, b, meters) {
    const j = cursor[a]++;
    to[j] = b;
    cost[j] = meters;
    incoming[b] = 1;
  }
  for (const edges of tiles)
    for (let i = 0; i < edges.length; i += 3) {
      const u = edges[i],
        v = edges[i + 1],
        tag = edges[i + 2],
        d = tag & 3;
      if (d !== 2) add(u, v, tag >>> 2);
      if (d !== 1) add(v, u, tag >>> 2);
    }
  return { start, incoming, targets, dist };
}
// Search a geographic grid for the closest road node with both an incoming
// and an outgoing edge. Unmatched points retain infinite travel distance.
function snap(points, graph, csr) {
  const { n, longitude, latitude } = graph;
  const bins = new Map();
  // Match the continuous longitude interval used by this study.
  const center = points[0].x;
  const unwrap = lon => lon + 360 * Math.round((center - lon) / 360);
  const key = (x, y) => x + 16384 * y;
  for (let i = 0; i < n; i++) {
    if (!csr.incoming[i] || csr.start[i] === csr.start[i + 1]) continue;
    const x = longitude[i] / 1e7,
      y = latitude[i] / 1e7;
    const cell = key(
      Math.floor(unwrap(x) * 20),
      Math.floor(y * 20),
    );
    let list = bins.get(cell);
    if (!list) bins.set(cell, (list = []));
    list.push(i);
  }
  return points.map(({ x, y }) => {
    const scale = 111.32 * Math.cos((y * Math.PI) / 180);
    let best = 9,
      nearest = -1;
    for (
      let a = Math.floor((x - 3 / scale) * 20);
      a <= Math.floor((x + 3 / scale) * 20);
      a++
    )
      for (
        let b = Math.floor((y - 0.028) * 20);
        b <= Math.floor((y + 0.028) * 20);
        b++
      ) {
        const list = bins.get(key(a, b));
        if (!list) continue;
        for (const i of list) {
          const lon = longitude[i] / 1e7;
          const d =
            ((x - unwrap(lon)) * scale) ** 2 +
            ((y - latitude[i] / 1e7) * 111.32) ** 2;
          if (d < best) {
            best = d;
            nearest = i;
          }
        }
      }
    return nearest;
  });
}
function matrix(engine, graph, csr, vertices, progress) {
  const size = vertices.length;
  const result = new Float32Array(size * size).fill(Infinity);
  const origins = new Map();
  vertices.forEach((v, i) => {
    if (v >= 0) {
      csr.targets[v] = 1;
      origins.set(v, i);
    }
  });
  if (origins.size === 0) throw Error("No study points matched the road network.");
  let count = 0;
  for (const [v, i] of origins) {
    engine.route(graph.n, graph.m, v, origins.size);
    for (let j = 0; j < size; j++) {
      const d = csr.dist[vertices[j]];
      if (d !== undefined && d !== 0xffffffff) result[i * size + j] = d / 10000;
    }
    if (++count % 8 === 0 || count === origins.size)
      progress("Calculating routes", count, origins.size);
  }
  vertices.forEach((v, i) => {
    if (v >= 0 && origins.get(v) !== i)
      result.copyWithin(
        i * size,
        origins.get(v) * size,
        (origins.get(v) + 1) * size,
      );
  });
  return result;
}
async function route(plan, points, progress) {
  // Keep only the latest matrix to bound storage even for a 4,000-tract study.
  const cache = await self.caches?.open("lab-route-matrix-1").catch(() => null);
  const key = new URL("last-matrix", self.location.href);
  const signature =
    cache && crypto.subtle
      ? Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(
                JSON.stringify([plan.base || dataset, plan.version, plan.files, points]),
              ),
            ),
          ),
        ).join("-")
      : null;
  const hit = signature && (await cache.match(key).catch(() => null));
  if (hit && hit.headers.get("x-study") === signature) {
    const buffer = await hit.arrayBuffer().catch(() => null);
    if (buffer?.byteLength === points.length ** 2 * 4)
      return {
        cells: new Float32Array(buffer),
        missing: Number(hit.headers.get("x-missing")),
        cached: true,
      };
  }

  const [{ instance }, network] = await Promise.all([
    fetch("routes.wasm")
      .then((r) => r.arrayBuffer())
      .then((bytes) => WebAssembly.instantiate(bytes)),
    graph(plan, progress),
  ]);
  const csr = buildCSR(instance.exports, network);
  network.tiles = [];
  const vertices = snap(points, network, csr);
  const cells = matrix(instance.exports, network, csr, vertices, progress);
  const missing = vertices.filter((v) => v === -1).length;
  if (signature)
    await cache
      .put(
        key,
        new Response(cells, {
          headers: { "x-study": signature, "x-missing": String(missing) },
        }),
      )
      .catch(() => {});
  return { cells, missing };
}
if (typeof module !== "undefined")
  module.exports = { buildCSR, snap, matrix, tileBytes };
else
  self.onmessage = async ({ data: { plan, points } }) => {
    try {
      const result = await route(plan, points, (phase, i, total) =>
        postMessage({ phase, i, total }),
      );
      postMessage(result, [result.cells.buffer]);
    } catch (error) {
      postMessage({ error: error.message || "Road connection failed." });
    }
  };
