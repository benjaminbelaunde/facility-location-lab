"""Package the 2023 Census shapefiles, Gazetteer and ACS extracts for static hosting."""
import csv
import io
import json
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

import shapefile
from shapely import STRtree, Point
from shapely.geometry import shape

source = Path(sys.argv[1])
output = Path("dist/us")
output.mkdir(exist_ok=True)


def write(name, data):
    path = output / (name + ".json")
    path.write_text(json.dumps(data, separators=(",", ":")))
    return path.stat().st_size


def estimates(name):
    with (source / name).open() as stream:
        for line in stream:
            if line.startswith("1400000US"):
                yield line[9:20], [0] + list(map(int, line.rstrip().split("|")[1::2]))


ages = {key: [a[1], sum(a[18:26]+a[42:50]), sum(a[8:14]+a[32:38])]
        for key, a in estimates("atlas-age.dat")}
homes = {key: a[1] for key, a in estimates("acsdt5y2023-b11001.dat")}
states = {path.stem for path in (source / "atlas-us").glob("??.zip")}
assert len(states) == 51
catalog = {}
geographies = defaultdict(list)
for item in shapefile.Reader(str(source / "atlas-counties.zip")).iterShapeRecords():
    r = item.record
    if r.STATEFP in states:
        catalog[r.GEOID] = dict(name=r.NAMELSAD, state=r.STUSPS, places=[])
        geographies[r.STUSPS].append((r.GEOID, shape(item.shape.__geo_interface__)))

trees = {state: STRtree([geom for _, geom in rows]) for state, rows in geographies.items()}
with ZipFile(source / "atlas-places.zip") as archive:
    stream = io.TextIOWrapper(archive.open(archive.namelist()[0]), encoding="utf-8")
    for row in csv.DictReader(stream, delimiter="\t"):
        state = row["USPS"]
        if state not in trees:
            continue
        x, y = float(list(row.values())[-1]), float(row["INTPTLAT"])
        index = trees[state].nearest(Point(x, y))
        key = geographies[state][index][0]
        name = row["NAME"].removesuffix(" CDP").removesuffix(" city")
        catalog[key]["places"].append(name)

matched = set()
for state in sorted(states):
    grouped = defaultdict(list)
    for item in shapefile.Reader(str(source / "atlas-us" / (state+".zip"))).iterShapeRecords():
        key = item.record.GEOID
        if key not in ages:
            continue
        matched.add(key)
        geom = shape(item.shape.__geo_interface__)
        point = geom.representative_point()
        paths = []
        for polygon in getattr(geom, "geoms", [geom]):
            for ring in [polygon.exterior, *polygon.interiors]:
                paths.append([[round(x,5), round(y,5)] for x,y in ring.coords])
        grouped[key[:5]].append([key, round(point.x,5), round(point.y,5),
                                  *ages[key], homes[key], paths])
    for county, rows in grouped.items():
        catalog[county].update(size=write(county, sorted(rows)), count=len(rows))
assert all("size" in item for item in catalog.values())
assert not any(a[0] for k,a in ages.items() if k[:2] in states and k not in matched)
write("catalog", catalog)
print(len(catalog), sum(c["count"] for c in catalog.values()))
