"""Run from repo root with the raw files listed in argentina/README.md."""
from collections import defaultdict
from pathlib import Path
import json
import sys

import duckdb
import numpy as np
import shapefile
import shapely as geo
from shapely.geometry import shape

src = Path(sys.argv[1])
out = Path('dist/ar/2022-v1')
out.mkdir(parents=True, exist_ok=True)
def write(file, data):
    file.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    return file.stat().st_size

def clean(name):
    return name.replace('"','').replace('&','y').strip()

# Aggregate at the seven-digit fracción level before joining geometry.
db = duckdb.connect()
db.read_parquet(str(src/'censo-2022-largo.parquet')).create_view('counts')
stats = {}
for code, variable, group, n in db.sql("""
    select id_geo[:7], codigo_variable,
      case when codigo_variable='PERSONA_EDADQUI' then
        least(8, (cast(valor_categoria as int)-1)//2) else 9 end as band,
      sum(conteo)
    from counts where codigo_variable in ('PERSONA_EDADQUI','HOGAR_TOTPOBH')
    group by 1,2,3
""").fetchall():
    stats.setdefault(code,[0]*10)[group] += n
assert len(stats)==6536
assert sum(sum(v[:9]) for v in stats.values())==45618787
assert sum(v[9] for v in stats.values())==15932302
deps = {d['id']:d for d in json.loads((src/'dept').read_text())['departamentos']}
places = defaultdict(set)
for loc in json.loads((src/'loc').read_text())['localidades']:
    code = loc['departamento']['id']
    for place in [loc['nombre'],loc['localidad_censal']['nombre']]:
        if place:
            places[code].add(clean(place))
# Use populated radio centers to avoid putting rural demand in empty countryside.
db.read_parquet(str(src/'radios-2022.parquet')).create_view('radios')
centers = defaultdict(list)
for code, x, y, n in db.sql("""
    select cod_2022[:7],(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,pob_tot_p
    from radios where pob_tot_p>0 order by cod_2022
""").fetchall():
    centers[code].append((x,y,n))
print('Preparing official boundaries',flush=True)
shapes = {}
for rec in shapefile.Reader(str(src/'frac.zip'),encoding='latin1').iterShapeRecords():
    key = rec.record.cod_indec
    if key not in stats:
        continue
    geom = shape(rec.shape.__geo_interface__)
    if not geom.is_valid:
        geom = geom.buffer(0)
    shapes[key] = geom
assert shapes.keys() == stats.keys()
codes = sorted(shapes)
print('Simplifying boundaries',flush=True)
simple = geo.coverage_simplify([shapes[c] for c in codes],0.00038)
from junctions import build_index
connected = build_index(src/'tiles')
files = defaultdict(list)
for code, geom in zip(codes,simple):
    geom = geo.set_precision(geom,0.00001)
    assert not geom.is_empty and geom.is_valid, code
    parts = list(geo.get_parts(geom))
    rings = [list(map(list,r.coords)) for p in parts for r in [p.exterior,*p.interiors]]
    point = max(parts,key=lambda p:p.area).representative_point()
    if centers[code]:
        items = np.array(centers[code])
        xy = items[:,:2]
        center = np.average(xy,axis=0,weights=items[:,2])
        # Prefer the populated cluster near the weighted center to an empty midpoint.
        candidates = [xy[i] for i in np.argsort(np.linalg.norm(xy-center,axis=1))
                      if geo.contains_xy(geom,*xy[i])]
        if candidates:
            first = candidates[0]
            # Avoid isolated road fragments if another populated radio is nearby.
            scale = [111.32*np.cos(np.radians(first[1])), 111.32]
            point = geo.Point(next((p for p in candidates
                                    if np.linalg.norm((p-first)*scale) <= 3 and connected(p)), first))
    bands = stats[code][:9]
    pt = [round(point.x,6),round(point.y,6)]
    assert geo.contains_xy(geom,*pt), code
    files[code[:5]].append(dict(id=code,point=pt,population=sum(bands),homes=stats[code][9],
                                bands=bands,paths=rings))
catalog = {}
for code,zones in files.items():
    dep = deps[code]
    division = dep['provincia']['nombre']
    if code.startswith('02'):
        division='CABA'
        places[code].update(['Ciudad Autónoma de Buenos Aires','Capital Federal'])
    size = write(out/(code+'.json'),zones)
    catalog[code] = dict(name=clean(dep['nombre']),division=clean(division),size=size,
                         count=len(zones),places=sorted(places[code]))
write(out/'catalog.json',catalog)
print(len(catalog),'districts',len(codes),'zones')
