# Argentina • 2022-v1

Open `/?lab&country=AR`. Buenos Aires City starts at 5 km for distance studies. Greater Buenos Aires includes CABA and the 24 surrounding partidos. Custom selections use whole departments, partidos and comunas. City names help find districts and do not clip their boundaries.

## Sources and population

- Instituto Nacional de Estadística y Censos (2022). [Cartografía y códigos geográficos del Sistema Estadístico Nacional](https://portalgeoestadistico.indec.gob.ar/). The [fracciones censales layer](https://geonode.indec.gob.ar/layers/geonode%3Afracciones_censales) is simplified for statistical visualization. Use estimates at your own discretion.
- INDEC Censo 2022, REDATAM aggregates via [Nissim Lebovits](https://github.com/nlebovits/ciut-redatam). Sum PERSONA_EDADQUI for nine age groups (ten years each through 79, then 80+) and HOGAR_TOTPOBH for households. Checks require 45,618,787 residents of private dwellings and 15,932,302 households. Collective dwellings and people living on the street are outside the population measure. No local income measure is included.
- Radio census geography from Gonzalo Martín Rodríguez and Pablo Ernesto de Grande (CONICET, 2022) via the same export informs point placement only. Counts use all matching fraction codes, independent of radio geometry availability. We retain 6,536 fractions with counts in 527 districts, excluding 35 polygons without counts. Argentina's Georef API supplies district, province and locality names.

Each fraction has one demand and potential facility point. Start with the populated radio bounding-box center inside the fraction nearest the population-weighted center. Prefer a nearby alternative within 3 km if the first has no road match or snaps to a small directed component (under 1,000 junctions). Keep the original if no alternative qualifies. Use an interior point if no radio center lies inside. Rural fractions may be large. The router still requires a junction within 3 km and a connected driving path. Islands, remote areas and cross-border detours can lack modeled routes. Straight-line analysis remains available.

## Rebuild from repository root

Use a clean temporary directory. The remote census files and Georef API can change. Check totals and issue new versions when changing inputs. Install C++17, zlib, libosmium 2.22 and protozero 1.8 headers. Use a Python virtual environment.

```sh
python -m pip install duckdb numpy osmium pyshp scipy shapely
D=$(mktemp -d)
curl -fL 'https://geonode.indec.gob.ar/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=geonode:fracciones_censales&outputFormat=SHAPE-ZIP&srsName=EPSG:4326' -o "$D/frac.zip"
for file in censo-2022-largo.parquet radios-2022.parquet
do
  curl -fL "https://arg-fulbright-data.s3.us-east-2.amazonaws.com/censo-argentino-2022/$file" -o "$D/$file"
done
curl -fL 'https://apis.datos.gob.ar/georef/api/departamentos?max=600' -o "$D/dept"
curl -fL 'https://apis.datos.gob.ar/georef/api/localidades?max=5000' -o "$D/loc"
curl -fL https://download.geofabrik.de/south-america/argentina/argentina-261229.osm.pbf -o "$D/ar.pbf"
python argentina/filter.py "$D/ar.pbf" "$D/roads.osm.pbf"
c++ -std=c++17 -O3 network/build.cpp -lz -pthread -o "$D/assemble"
mkdir "$D/tiles"
(cd "$D/tiles" && ../assemble ../roads.osm.pbf && gzip -n -6 -- ./*.net)
python argentina/build.py "$D"
python argentina/package_roads.py "$D/tiles"
node network/test-ar.js --live
```

[Road data attribution and license](../dist/ar/osm-20261229/README.md). The browser fetches only the selected tiles. The live test uses the local files and the production WebAssembly router.
