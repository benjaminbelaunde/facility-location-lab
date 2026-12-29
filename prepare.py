"""Build static, tract-indexed browser inputs. Run from the repository root."""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import shapefile
from shapely.geometry import shape
from scipy.sparse import coo_matrix, load_npz
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

source = Path(sys.argv[1])
region = sys.argv[2]


def census(filename, ids):
    result = {}
    with (source / filename).open() as stream:
        for line in stream:
            if line.startswith("1400000US") and line[9:20] in ids:
                result[line[9:20]] = [0] + list(map(int, line.rstrip().split("|")[1::2]))
    return result


def road_matrix(points):
    import osmium
    roads = set("motorway trunk primary secondary tertiary residential unclassified living_street service".split())
    nodes = {}
    edges = {}
    coords = []

    def node(point):
        if point.ref not in nodes:
            nodes[point.ref] = len(coords)
            coords.append((point.lon, point.lat))
        return nodes[point.ref]

    for way in osmium.FileProcessor(str(source / (region.title() + ".osm.pbf" if region != "dc" else "WashingtonDC.osm.pbf"))).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)):
        tags = way.tags
        road = tags.get("highway", "").removesuffix("_link")
        if road not in roads or tags.get("motor_vehicle", tags.get("access")) in ("no", "private"):
            continue
        oneway = tags.get("oneway", "yes" if road == "motorway" or tags.get("junction") == "roundabout" else "no")
        last = None
        for point in way.nodes:
            if not point.location.valid():
                last = None
                continue
            current = node(point)
            if last is not None:
                length = osmium.geom.haversine_distance(point.location, previous)
                if oneway != "-1":
                    edges[last, current] = length
                if oneway not in ("yes", "1", "true"):
                    edges[current, last] = length
            last = current
            previous = osmium.osm.Location(point.lon, point.lat)
    graph = coo_matrix((list(edges.values()), tuple(zip(*edges))), shape=(len(coords),)*2).tocsr()
    _, labels = connected_components(graph, connection="strong")
    core = np.where(labels == np.bincount(labels).argmax())[0]
    scale = [78 if region == "portland" else 86, 111]
    gaps, indexes = cKDTree(np.array(coords)[core]*scale).query(np.array(points)*scale)
    snapped = core[indexes]
    valid = gaps <= 3
    matrix = np.full((len(points),len(points)), np.inf)
    for i in np.flatnonzero(valid):
        matrix[i,valid] = dijkstra(graph, indices=int(snapped[i]))[snapped[valid]] / 1000
    return matrix, valid


def bay(folder):
    data = np.load(folder / "tract_road_distances_connected.npz")
    nodes = data["tract_nodes"]
    lookup = {node:i for i,node in enumerate(data["candidate_nodes"])}
    graph = load_npz(folder / "road_graph.npz")
    distances = data["distance_km"]
    matrix = np.array([distances[lookup[n]] if n in lookup else
                       dijkstra(graph, indices=int(n))[nodes]/1000 for n in nodes])
    return matrix, np.isin(nodes, data["candidate_nodes"])


if region == "bay":
    folder = Path(sys.argv[3])
    rows = list(csv.DictReader((folder/"three_hub_tract_assignments.csv").open()))
    ids = [row["GEOID"] for row in rows]
    matrix, eligible = bay(folder)
    files = ["atlas-ca.zip"]
elif region in ("denver", "dc"):
    state, county = ("08", "08031") if region == "denver" else ("11", "11001")
    files = [f"atlas-us/{state}.zip"]
    counties = {county}
else:
    files = ["cb_2023_41_tract_500k.zip","cb_2023_53_tract_500k.zip"]
    counties = {"41051","41067","41005","53011"}
shapes = {}
for file in files:
    for item in shapefile.Reader(str(source/file)).iterShapeRecords():
        key = item.record.GEOID
        if (key in ids if region == "bay" else key[:5] in counties):
            shapes[key] = (item.record.NAMELSADCO.replace(" County",""), shape(item.shape.__geo_interface__))
if region != "bay":
    ids = sorted(shapes)
    matrix, eligible = road_matrix([list(shapes[key][1].representative_point().coords)[0] for key in ids])
age = census("atlas-age.dat", set(ids))
homes = census("acsdt5y2023-b11001.dat", set(ids))
tracts = []
for i, key in enumerate(ids):
    if key in shapes:
        county, geom = shapes[key]
        point = geom.representative_point()
    else:
        from shapely.geometry import Point
        county = rows[i]["county"]
        point = Point(float(rows[i]["lng"]), float(rows[i]["lat"]))
        geom = None
    paths = []
    for polygon in getattr(geom, "geoms", [geom]) if geom else []:
        for ring in [polygon.exterior, *polygon.interiors]:
            paths.append([[round(x,5), round(y,5)] for x,y in ring.coords])
    a = age[key]
    tracts.append(dict(id=key,county=county,x=round(point.x,5),y=round(point.y,5),
                       population=a[1],older=sum(a[18:26]+a[42:50]),young=sum(a[8:14]+a[32:38]),
                       homes=homes[key][1],study=float(rows[i]["moderate_income"]) if region=="bay" else 0,
                       site=bool(eligible[i]),paths=paths))
if region == "bay":
    from repair_bay import repair
    repair(folder, tracts, matrix)
Path("dist",region+".json").write_text(json.dumps(tracts,separators=(",",":")))
matrix.astype("<f4").tofile("dist/"+region+".bin")
print(region,len(ids),sum(eligible),sum(t["older"] for t in tracts))
