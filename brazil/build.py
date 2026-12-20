"""Build the published Brazil table and browser assets from IBGE archives."""
from collections import defaultdict
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import zipfile

import pyogrio
import shapely

ROOT = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
OUT = ROOT.parent / "dist/br/2022-v1"
OUT.mkdir(exist_ok=True, parents=True)
BASE = ("https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/"
        "Agregados_por_Setores_Censitarios/Agregados_por_Distrito_csv/")
GEO = ("https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/"
       "malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/"
       "distritos/shp/BR/BR_distritos_CD2022.zip")


DIGESTS = {
    "shape": "63096f5392bfe361bee67f11bc37de3b788979785047a418e4992968413f53aa",
    "basico_BR_20260520": "c0ce6f26d8dd8dd3d724b11d7b157b5e9392da78edf037971e84005a9dd4d33b",
    "demografia_BR": "3fab5f884e1978d887deef9d23edfcce6fa2a9b8692427721ce205ca61e7139a",
}


def archive(name, url):
    dest = CACHE / (name + ".zip")
    if not dest.exists():
        tmp = dest.with_suffix(".part")
        subprocess.run(["curl", "-fL", "--retry", "3", url, "-o", tmp], check=True)
        tmp.replace(dest)
    with dest.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != DIGESTS[name]:
            raise ValueError(f"Check for a revised IBGE release before rebuilding {name}")
    return dest


def read(name):
    with zipfile.ZipFile(archive(name, BASE + "Agregados_por_distritos_" + name + ".zip")) as z:
        with io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin1") as f:
            data = list(csv.DictReader(f, delimiter=";"))
    rows = {r["CD_DIST"]: r for r in data}
    assert len(rows) == len(data) == 10698
    return rows


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    return path.stat().st_size


basic = read("basico_BR_20260520")
demo = read("demografia_BR")
assert basic.keys() == demo.keys()
bands = ["0_4", "5_9", "10_14", "15_19", "20_24", "25_29", "30_39",
         "40_49", "50_59", "60_69", "70_plus"]
table = {}
groups = defaultdict(list)
for key, row in sorted(basic.items()):
    d = demo[key]
    if row["v0001"] == ".":
        assert key in {"320465810", "500830520"} and d["V01006"] == "."
        continue
    pop = int(row["v0001"])
    ages = [int(d[f"V{i:05}"]) for i in range(1031, 1042)]
    gap = pop - sum(ages)
    assert gap >= 0 and min(ages) >= 0 and key.startswith(row["CD_MUN"])
    table[key] = dict(id=key, name=row["NM_DIST"], population=pop,
                      homes=int(row["v0007"]), bands=ages + [gap])
    groups[row["CD_RGI"]].append(key)
assert sum(t["population"] for t in table.values()) == 203080756
assert sum(t["bands"][-1] for t in table.values()) == 691275
assert sum(t["homes"] for t in table.values()) == 72522372

# SIRGAS 2000 is aligned with WGS84 at the published precision.
path = archive("shape", GEO).resolve()
meta, _, shapes, (codes,) = pyogrio.raw.read("/vsizip/" + str(path), columns=["CD_DIST"])
print(meta["crs"], len(codes), set(table) - set(codes), set(codes) - set(table), flush=True)
assert meta["crs"] == "EPSG:4674" and len(codes) == len(set(codes))
geometry = dict(zip(codes, shapes))
assert table.keys() <= geometry.keys()
catalog = {}
for region, ids in groups.items():
    block = defaultdict(list)
    polygons = shapely.from_wkb([geometry[k] for k in ids])
    # Simplify shared boundaries together within each immediate geographic region.
    reduced = shapely.coverage_simplify(polygons, 0.0015)
    for key, original, simple in zip(ids, polygons, reduced):
        row, z = basic[key], table[key]
        mid = row["CD_MUN"]
        area = catalog.setdefault(mid, dict(name=row["NM_MUN"], division=row["NM_UF"],
                                             count=0, places=[], bundle=region))
        assert area["bundle"] == region
        area["count"] += 1
        if z["name"] != area["name"]:
            area["places"].append(z["name"])
        # Use the largest land component, avoiding offshore islets.
        main = max(shapely.get_parts(original), key=lambda p: p.area)
        point = main.representative_point()
        z["point"] = [round(point.x, 6), round(point.y, 6)]
        paths = []
        for part in shapely.get_parts(simple):
            if part.area < main.area * 0.0001:
                continue
            for ring in [part.exterior, *part.interiors]:
                coords = [[round(x, 5), round(y, 5)] for x, y in ring.coords]
                if len(set(map(tuple, coords))) >= 3:
                    paths.append(coords)
        assert paths, key
        z["paths"] = paths
        block[mid].append(z)
    size = save(OUT / (region + ".json"), block)
    for mid in block:
        catalog[mid]["size"] = size
assert len(catalog) == 5570
save(OUT / "catalog.json", catalog)
with (ROOT / "districts-2022.csv").open("w", encoding="utf8", newline="") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(["state_id", "state", "municipality_id", "municipality", "district_id",
                     "district", "longitude", "latitude", "population", "occupied_private_dwellings",
                     *["age_" + label for label in bands], "age_unallocated"])
    for key, z in table.items():
        r = basic[key]
        writer.writerow([r["CD_UF"], r["NM_UF"], r["CD_MUN"], r["NM_MUN"], key, z["name"],
                         *z["point"], z["population"], z["homes"], *z["bands"]])
print(len(table), len(catalog), len(groups))
