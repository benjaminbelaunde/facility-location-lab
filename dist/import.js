// Aggregate locally. Keep only counts and weights by zone after parsing.
function importDemand(text, zones, facilities = false) {
  const lines = text.trim().split(/\r?\n/);
  function cells(line, n) {
    const fields = [];
    let rest = line;
    do {
      const match = /^(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/.exec(rest);
      if (!match) throw Error("Check CSV quoting on line " + n + ".");
      fields.push((match[1] ?? match[2]).trim());
      if (!match[3]) break;
      rest = rest.slice(match[0].length);
    } while (true);
    return fields;
  }
  const headers = cells(lines.shift(), 1).map(s => s.toLowerCase());
  function column(...names) {
    const indices = headers.flatMap((key,i) => names.includes(key) ? [i] : []);
    if (indices.length > 1) throw Error("Duplicate column for " + names[0] + ".");
    return indices[0];
  }
  const lat = column("latitude","lat"), lon = column("longitude","lon","lng");
  const weight = facilities ? undefined : column("weight","demand");
  if (lat == null || lon == null) throw Error("Include latitude and longitude columns.");
  if (lines.length > 25000) throw Error("Use up to 25,000 rows per file.");
  const boxes = zones.map(t => {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (const ring of t.paths) for (const [x,y] of ring) {
      west = Math.min(west,x); east = Math.max(east,x);
      south = Math.min(south,y); north = Math.max(north,y);
    }
    return {west,east,south,north};
  });
  function contains(i,x,y) {
    const b = boxes[i];
    if (x < b.west || x > b.east || y < b.south || y > b.north) return false;
    let inside = false;
    for (const ring of zones[i].paths) {
      let [a,b] = ring[ring.length-1];
      for (const [c,d] of ring) {
        if ((b > y) !== (d > y) && x < a + (c-a)*(y-b)/(d-b)) inside = !inside;
        a = c; b = d;
      }
    }
    return inside;
  }
  const weights = zones.map(() => 0), counts = zones.map(() => 0);
  const locations = [];
  let rows = 0, total = 0;
  lines.forEach((line,index) => {
    if (!line.trim()) return;
    const n = index + 2, fields = cells(line,n);
    const numeric = s => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
    const x = numeric(fields[lon]), y = numeric(fields[lat]);
    const w = weight == null ? 1 : numeric(fields[weight]);
    total += w;
    if (fields.length !== headers.length || !(Math.abs(x)<=180 && Math.abs(y)<=90 && w>0 && Number.isFinite(total)))
      throw Error("Line " + n + " needs valid coordinates, matching columns and a positive weight.");
    const i = boxes.findIndex((_,i) => contains(i,x,y));
    if (facilities) {
      if (i < 0) throw Error("Line " + n + " is outside the loaded zones.");
      if (counts[i]) throw Error("Line " + n + " repeats a zone. Use one facility per zone.");
      locations.push(i);
      if (locations.length > 10) throw Error("Use up to 10 facilities.");
    }
    rows++;
    if (i >= 0) { weights[i] += w; counts[i]++; }
  });
  if (facilities && !rows) throw Error("Add at least one facility.");
  if (facilities) return locations;
  if (!rows) throw Error("Add at least one demand row.");
  return {rows, counts, weights};
}
function importFacilities(text, zones, areas, existing) {
  const added = importDemand(text, zones, true);
  for (const i of added) {
    const zone = zones[i];
    if (!zone.site || !areas.includes(zone.county))
      throw Error("Ineligible site in " + zone.county + ". Check site areas in Geography.");
    if (existing.includes(i)) throw Error("A facility already exists in zone " + zone.id + ".");
  }
  if (existing.length + added.length > 10) throw Error("The combined network exceeds 10 facilities.");
  return existing.concat(added);
}
if (typeof module !== "undefined") {
  module.exports = importDemand;
  module.exports.importFacilities = importFacilities;
}
