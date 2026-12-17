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
    if (!manifest?.covered.includes(id.slice(0, 2)))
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
  const pad = 15 / (111 * Math.cos((north * Math.PI) / 180)),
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
        "No road segments in this area. Choose nearby counties or use straight-line distances.",
    };
  if (bytes > 40000000 || files.length > 160)
    return {
      error:
        "This road network is too large for one browser run. Select closer counties or use straight-line distances.",
    };
  return { version: manifest.version, files, bytes, indices };
}
if (typeof module !== "undefined") module.exports = { tilePlan };
