# Brazil · IBGE Census 2022

[Open São Paulo](https://facility-location-lab.vercel.app/?lab&country=BR) or [download the national CSV](https://raw.githubusercontent.com/benjaminbelaunde/facility-location-lab/main/brazil/districts-2022.csv).

The table covers all 5,570 census municipalities and 27 federative units. Each row represents one district. The Lab groups municipalities into eight starting studies using the census urban concentration code (CD_CONCURB). These boundaries can differ from metropolitan administrative limits. Search by municipality or district to make a custom selection.

## Data dictionary

| Fields | Definition |
| --- | --- |
| state_id, municipality_id, district_id | IBGE geographic codes, stored as strings. District ID is the primary key. |
| state, municipality, district | Published geographic names |
| longitude, latitude | Interior point of the largest polygon component, decimal degrees, SIRGAS 2000 |
| population | Total people from basic table V0001 |
| occupied_private_dwellings | Occupied permanent and improvised private dwellings, V0007 |
| age_0_4 through age_70_plus | Eleven published age counts from V01031 through V01041. Endpoints are inclusive. |
| age_unallocated | Population minus the sum of the eleven published age counts |

The 10,696 included districts contain 203,080,756 people and 72,522,372 occupied private dwellings. The age columns account for 202,389,481 people. The remaining 691,275 are included in full-population runs and excluded from age-specific presets. The difference is an accounting residual. Its cause cannot be determined from the counts alone. Two district records with missing population and age totals were omitted, Braço do Sul (320465810) and Ilha Comprida (500830520).

## Interpretation

A district supplies one demand point and one candidate location. Some municipalities have just one district, so a single-municipality analysis can show zero modeled distance by construction. For those places, select surrounding municipalities for a regional comparison. Points are geometric proxies. They do not represent building sites or population-weighted centers. Large rural districts can distort access estimates. Boundaries are simplified for display. Small detached parts may be omitted. Choose road-network or straight-line distances. Minutes use a constant speed. This release includes no income classification.

## Road routing

Leave **Prepare roads during Step 2** checked in Geography. After selecting municipalities, the browser downloads compressed road tiles from the [Brazil road archive](https://github.com/benjaminbelaunde/facility-location-lab/tree/br-road-data). The [routing engine](../network/README.md) uses directed OpenStreetMap roads. The colored map represents assignments by district. It does not draw individual streets.

Each district uses one reference point. A point with no suitable junction within 3 km stays unmatched. Disconnected routes count as unreachable demand. Long detours beyond the tile margin, ferries, traffic and turn restrictions can affect real access. Use straight-line mode when roads are unavailable or the selection exceeds the browser limits. Previously shared straight-line studies retain their distance method. Switch to Road network in Logistics to rerun them.

## Sources and rebuild

Source credit goes to IBGE, Censo Demográfico 2022. Facility Location Lab joined, transformed and simplified the original files. The software license covers the code. Retain IBGE attribution when reusing these data.

- [District census aggregates](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Distrito_csv/) — basic release dated 2026-05-20 and demography tables, joined by CD_DIST.
- [IBGE variable dictionary](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/dicionario_de_dados_agregados_por_setores_censitarios_20261113.xlsx)
- [IBGE 2022 district boundaries](https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/distritos/shp/BR/)

Run from the repository root with Python 3.11 or newer and curl. The build verifies archive hashes, geography joins and population totals. It generates the CSV and 510 regional JSON files grouped by immediate geographic region (CD_RGI) plus a catalog. The browser fetches the catalog and just the regions needed for a study. No server-side database is used.

```sh
python3 -m venv /tmp/fll-br
/tmp/fll-br/bin/pip install shapely==2.2.0 pyogrio==0.13.0
/tmp/fll-br/bin/python brazil/build.py /tmp/fll-br/archives
node test.js
node network/test.js
```
