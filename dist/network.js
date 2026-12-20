// Select only tiles within the tract endpoint envelope plus ~15 km on every
// side. All state fragments in each tile are needed for interstate travel.
function tilePlan(tracts, config, manifest) {
  const counties = new Set([...config.area, ...config.sites]);
  const indices = [];
  let west = Infinity,
    east = -Infinity,
    north = -Infinity,
    south = Infinity;
  for (let i = 0; i < tracts.length; i++) {
    const { x, y, county, id } = tracts[i];
    if (!counties.has(county)) continue;
    if (!manifest?.covered.includes(tracts[i].roadKey ?? id.slice(0, 2)))
      return {
        error:
          "Road files are unavailable for this area. You can use straight-line distances.",
      };
    indices.push(i);
    west = Math.min(west, x);
    east = Math.max(east, x);
    north = Math.max(north, y);
    south = Math.min(south, y);
  }
  const pad = 15 / (111 * Math.max(0.01, Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180))),
    files = [];
  let bytes = 0;
  for (
    let x = Math.floor(2 * (west - pad));
    x <= Math.floor(2 * (east + pad));
    x++
  )
    for (
      let y = Math.floor(2 * (south - 15 / 111));
      y <= Math.floor(2 * (north + 15 / 111));
      y++
    ) {
      const key = (x < -360 ? x + 720 : x) + "_" + y;
      for (const file of manifest.tiles[key] || []) {
        files.push(file);
        bytes += file[1];
      }
    }
  if (!files.length)
    return {
      error:
        "No road segments near the selected points. Use straight-line distances or change the study area.",
    };
  if (bytes > 40000000 || files.length > 160)
    return {
      error:
        "This road network is too large for one browser run. Select closer areas or use straight-line distances.",
    };
  return { version: manifest.version, base: manifest.base, files, bytes, indices };
}
if (typeof module !== "undefined") module.exports = { tilePlan };

// A catalog can be deployed while the national archive is building. For a
// missing state, check its small index without fetching roads in Geography.
async function includePublishedStates(index, rows, signal) {
  if (!index?.pending) return;
  const ids = [...new Set(rows.map((t) => t.id.slice(0, 2)))].filter(
    (id) => index.pending[id],
  );
  for (const id of ids) {
    const state = index.pending[id];
    if (!state || signal.aborted) continue;
    try {
      const response = await fetch(
        "https://raw.githubusercontent.com/benjaminbelaunde/facility-location-lab/road-data/" +
          state +
          "/index.json",
        { signal, credentials: "omit" },
      );
      if (!response.ok) continue;
      const entries = Object.entries(await response.json());
      if (
        !entries.length ||
        entries.some(
          ([key, size]) =>
            !/^[-]?\d+_\d+$/.test(key) ||
            !Number.isSafeInteger(size) ||
            size <= 0,
        )
      )
        continue;
      if (signal.aborted || !index.pending[id]) continue;
      for (const [key, size] of entries)
        (index.tiles[key] ??= []).push([
          state + "/" + key + ".net.gz",
          size,
          "road-data",
        ]);
      index.covered.push(id);
      delete index.pending[id];
    } catch {
      /* The pinned catalog still works offline. */
    }
  }
}
