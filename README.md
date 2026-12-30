# Facility Location Lab

<img src="dist/facility-location-lab-logo.webp" alt="Facility Location Lab logo" width="360" />

Compare facility locations, travel distances, and service coverage.

[Open the Bay Area example](https://facility-location-lab.vercel.app/). Choose **2 hubs** and **3 hubs** in the Intro to see which tracts each hub serves. At 50 km by road, modeled coverage rises from 86.3% to 92.2%. Open **Compare distance methods** to see which sites change when straight-line distance guides the selection and how both layouts perform on roads.

[Start a Lab analysis](https://facility-location-lab.vercel.app/?lab). Move back and forth to see how assumptions change the map.

1. **Geography** — Choose a country and search for U.S. counties, Argentine districts or Brazilian municipalities. Click an area to toggle demand and sites together or use the two columns independently.
2. **Demand** — Choose a scenario. Use **Choose age groups** to combine age bands. Income filters select whole tracts by median household income in 2023 dollars. They cannot determine how many individuals fall into a personal income bracket. The preview and solver use the same demand weights.
3. **Logistics** — Set a facility limit, travel assumptions and objective. Click a tract to lock a site. Compare layouts, inspect coverage gaps and export PDF or JSON.

Compare up to ten sites across the United States. Select **Search U.S. cities & counties** and choose up to 4,000 tracts in whole counties. A place search selects the county nearest the Census Gazetteer reference point. Include additional counties for cities that cross boundaries. The browser runs the solver in a Web Worker using packaged road distances. No API key or database service is required.

## Compare network options

- **Pin for comparison** keeps a snapshot of one layout while you select a different layout or rerun the Lab. Compare coverage maps, sites, demand definitions, thresholds and travel metrics side by side. The pin stays in the current tab and is excluded from share links and exports. Clearing or replacing imported demand also clears a pin based on it.
- **Facility statistics** shows assigned demand, its share of all selected demand, weighted mean travel and coverage within each site’s assigned demand. Click a site to locate it on the map. Relative demand scores have no headcount. A dash indicates no assigned demand. JSON exports include the selected layout’s site statistics.
- In **Logistics → Objective**, choose **Fewest sites for a coverage target**. Set a target percentage and adjust the total site limit if needed. The solver maximizes coverage at each tested count up to ten, keeps existing facilities fixed and selects the first layout meeting the unrounded target. The heuristic can miss a better solution. When the target is missed the result reports the best coverage found.

## Analyze and expand an existing network

In **Logistics → Existing facilities**, add sites on the map or import a [facility CSV](dist/facilities-example.csv) with latitude and longitude. Use one site per eligible zone. Imported sites use zone reference points and disable share links. Demand can come from Census data or a separate CSV.

Choose **Analyze current network only** to measure coverage, mean travel, the 90th percentile and unreachable demand. Choose **Find the next facility** to hold the selected layout fixed and test one more site.

For multiple alternatives, set **Max total sites** to include existing and new facilities, up to ten total. With two existing sites and a limit of four, the solver compares the current network with one and two additions. Gains are percentage points relative to the current network. Proposed locations can differ between alternatives. Only existing facilities stay fixed throughout.

## Bring your own demand

In Demand, select **My data · CSV**. Try the [Bay Area sample](dist/demand-example.csv) with the default region. Use UTF-8, comma-separated decimal latitude and longitude in degrees, one point per line. An optional positive weight defaults to 1. The limits are 25,000 rows and 5 MB. Malformed rows stop the import. Review the included and excluded counts before comparing layouts.

The browser aggregates points inside the simplified map polygons. Points outside selected demand zones are excluded. Near boundaries, assignments may differ from official boundaries. Routing and candidate sites use the existing zone reference points. A single zone can contain several orders. Census filters do not apply to CSV weights.

The browser retains only counts and weights by zone in memory. Remove data, load a new region or reload to clear it. CSV analyses disable share links. JSON includes aggregate zone weights. PDFs show results, site locations and summary counts. Review exports before sharing sensitive results.

Select **Export PDF** on a completed comparison or the example. The report shows the active distance method, selected layout, coverage map and all facility counts tested. PDF generation loads the local pdf-lib browser bundle on demand. See [dependency licenses](dist/pdf-licenses.txt).

## Run locally

```sh
git clone --single-branch https://github.com/benjaminbelaunde/facility-location-lab.git
cd facility-location-lab
```

From this directory run `python3 -m http.server 8000 --directory dist` and visit [localhost](http://localhost:8000). Run `node test.js` to verify the study benchmarks and coverage calculations.

## Reproduce two examples

- **Delivery hubs** — Open the default Bay Area layout. With income-adjusted ages 20–39, outbound roads and all nine counties, the one-, two- and three-site means are 45.16, 28.23 and 23.46 km. Their weighted 90th percentiles are 73.70, 60.21 and 45.76 km.
- **Hospital access** — In the Lab, continue to Demand, choose Hospital access, then proceed to Logistics and compare layouts. At 35 km/h a 30-minute threshold corresponds to 17.5 road km. Travel runs from residents aged 60+ to hypothetical facilities. Click an eligible tract and select **Lock this site** for each existing facility, then compare again to see the locked baseline and possible additions. Real hospitals, clinical capacity and traffic are outside this model.

Choose demand and candidate counties independently. Routes can cross unselected counties. The demand layer shows relative totals per tract. A custom score combines normalized regional shares in proportion to the weights entered. It can mix overlapping groups and has no headcount interpretation. The original study weights ages 20–39 by 0.75 plus half the regional income percentile. The reference population, road snap and selected site are tract-level approximations. Markers identify tracts at interior points.

## How selection works

P-median minimizes weighted travel, penalizing unreachable pairs at twice the maximum finite travel value plus one unit. Maximum coverage minimizes the weighted share outside the threshold. Each addition starts from the preceding layout and allows improving single-site swaps, except for locked sites. The algorithm can settle at a local optimum. Each row shows coverage change in percentage points. The mean excludes unreachable demand, while the 90th percentile includes it. A dash denotes an undefined or infinite result.

JSON exports contain the settings, an ordered GEOID array, layouts and assignments. Site and demand indexes are zero-based positions in that array. A destination of -1 indicates no reachable site. Nonfinite values serialize as null. To rerun with Node, pass the saved config to the solver as in test.js with the same data version.

## Nationwide and road analysis

The planner fetches and locally caches the selected Census files using the browser Cache API. Straight-line distances use the haversine formula, calculated in a worker. Minutes apply one speed to the chosen distance. Straight-line minutes can substantially underestimate driving time.

The Intro uses saved results and downloads no road matrix. In Geography, check the size estimate and leave **Prepare roads during Step 2** selected to download the network while defining demand. You can turn this off before continuing or cancel during preparation. Browser storage can reuse road files and the most recent computed matrix.

The **New York City – North Jersey** preset includes all five boroughs, Nassau and Westchester in New York, plus Bergen, Essex, Hudson, Passaic and Union in New Jersey. Use the Demand and Sites columns to adjust which counties contribute residents and which can host facilities. The browser prepares roads on demand.

Bay Area, Portland–Vancouver, Denver County and Washington, DC preserve their study matrices. Other covered selections use [OpenStreetMap road tiles](https://github.com/benjaminbelaunde/facility-location-lab/tree/road-data) that cross county and state boundaries. The browser joins the tiles and computes directed distances in a WebAssembly worker. A 15 km margin accommodates local detours. Routing may miss longer detours. A missing road match or disconnected trip counts as unreachable. Use smaller selections for large or dispersed networks. See [routing details and limits](network/README.md).

Compare the two sets of proposed sites under the same road evaluation to isolate the effect of site selection. The Bay Area study uses Census reference points snapped to roads, which may differ from the interior points used for straight-line distances.

The national catalog includes 50 states and DC. To regenerate it, run `python3 national.py INPUT_DIRECTORY` with the ACS inputs below, the [2023 place Gazetteer](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_place_national.zip) as atlas-places.zip, and the 2023 cartographic county file cb_2023_us_county_500k.zip as atlas-counties.zip. Place each state tract zip in atlas-us/ named by its two-digit state FIPS code with the .zip extension. The script checks that all populated ACS tracts are represented. Increment the cache version in dist/regions.js when refreshing the inputs.

Denver County and Washington, DC use December 2026 BBBike Denver and WashingtonDC extracts. Run prepare.py with the input directory and denver or dc, respectively, using Denver.osm.pbf or WashingtonDC.osm.pbf. One Denver tract exceeds the road snap limit.

## Rebuilding the Lab assets

Run `python3 build-lab.py atlas-age.dat acsdt5y2023-b19013.dat` using ACS 2019–23 B01001 and B19013 summary tables. State files map each tract GEOID to its median household income (null for missing estimates) and five population counts for under 20, 20–39, 40–59, 60–74 and 75+. Exported age and income filters use zero-based indexes in display order. Join the state data by tract ID before replaying a filtered configuration. Income indexes 0–3 represent intervals starting at $0, $50,000, $100,000 and $150,000. Index 4 covers unknown values.

After updating the road data or solver, run `node build-example.js` to regenerate the Intro and county blocks. Keep the original row order within each county. Change the browser cache version in regions.js when replacing assets.

## International datasets

[Open Brazil](https://facility-location-lab.vercel.app/?lab&country=BR) to explore all 5,570 municipalities in the IBGE 2022 census, starting with São Paulo. Districts represent demand and candidate sites. Brazil supports population, age groups and occupied private dwellings. Compare straight-line distances with [Brazilian road routes](https://github.com/benjaminbelaunde/facility-location-lab/tree/br-road-data). Income filters are currently available in the U.S. only. See [Brazil data and limitations](brazil/README.md) and the [national district table](brazil/districts-2022.csv).

[Argentina](argentina/README.md) includes 527 districts across all 23 provinces and Buenos Aires City. Choose from 11 presets or search for a locality. Model households or age groups in private dwellings using 2022 census data and OpenStreetMap roads.
The [country data guide](COUNTRIES.md) describes how to add another census geography, local age bands, optional socioeconomic filters and road tiles. The same browser solver runs every dataset.

## Regional data

The bundled files are ready to run. Each region uses one JSON array of tracts and a little-endian Float32 matrix in km. Entry i × N + j is the directed distance from tract i to tract j. Infinity represents a missing route. Use the same ordering for both files.

- U.S. Census Bureau, [2019–2023 ACS five-year tables](https://www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/) B01001, B11001 and B19013. Boundaries use [2023 Census cartographic files](https://www2.census.gov/geo/tiger/GENZ2023/shp/) at 1:500,000. Water-only tracts may have no polygon.
- Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The road matrices are distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Original code and documentation use the [MIT License](LICENSE).
- Bay Area uses the November 21, 2026 Northern California Geofabrik study graph and the original 1,737 candidates. The package preserves the study's candidate restrictions even for alternative populations.
- Portland–Vancouver uses the December 12, 2026 [BBBike Portland extract](https://download.bbbike.org/osm/bbbike/Portland/). A 3 km snap limit leaves 71 of 533 tracts unmatched across Clackamas, Multnomah, Washington and Clark. These gaps reduce modeled coverage. They do not establish actual lack of access. The road model uses simplified driving permissions and one-way rules.

## Prepare another package

Use Python with numpy, scipy, pyshp, shapely and osmium. To reproduce the Portland workflow, download acsdt5y2023-b01001.dat as atlas-age.dat, acsdt5y2023-b11001.dat, cb_2023_41_tract_500k.zip, cb_2023_53_tract_500k.zip and Portland.osm.pbf into one input directory. Run `python3 prepare.py INPUT_DIRECTORY portland`. The latest road extract changes over time. For another metro, adapt the state files, county FIPS codes, road extract and longitude scaling in prepare.py. Register the metro in index.html and supply its bounds and labels in app.js. Check the snap gaps and benchmark the resulting matrix before use.

Rebuilding the historical Bay Area matrix with `python3 prepare.py INPUT_DIRECTORY bay STUDY_DIRECTORY` also requires the California tract zip as atlas-ca.zip and original study intermediates (three_hub_tract_assignments.csv, tract_road_distances_connected.npz, road_nodes.npz and road_graph.npz). To refresh just the affected routes run `python3 repair_bay.py STUDY_DIRECTORY` then `node build-example.js`. Keep the original candidate set. For disconnected reference points, choose the nearest node in the largest strongly connected component inside the mapped tract within 5 km, with a 1.5 km fallback across tract boundaries. The 2026-12-29 update uses that fallback for 06013351101. The offset is excluded from route length. Each updated tract stores its road point and offset in `roadMatch`. Recalculate both directions with Dijkstra on the original directed graph. The repository includes the finished matrix. The source graph and intermediate files are external.

Based on Benjamin Belaunde’s December 2026 Human Mobility & Network Science project at UC Berkeley.

### Travel units

In Logistics, select **mi (miles)** or **km** for distance. Choose **min** to enter a travel speed in **mph** or **km/h**. Switching units converts the current values using 1 mile = 1.609344 km. Displayed conversions are rounded to four decimal places. Minute estimates assume a constant speed. Exported travel values and thresholds use `config.metric`, and `config.speedUnit` defaults to km/h for older studies.

### Share an analysis

Choose a layout in Intro or after running the Lab, then select **Share analysis → Copy link**. The link opens an editable Lab comparison, including the selected layout, map layer, county eligibility, demand filters, locked census tracts, travel settings and objective. The recipient downloads the necessary public data and runs the solver locally. Results can change when data or algorithms change. Use Export to keep a snapshot.

The versioned URL fragment contains the settings. Anyone with the link can read them. No account or saved server record is required. Vercel Analytics receives only the page label. Use Share analysis again after editing to generate an updated link.
