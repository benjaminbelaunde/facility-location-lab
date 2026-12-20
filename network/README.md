# Browser road routing

The [data branch](https://github.com/benjaminbelaunde/facility-location-lab/tree/road-data) holds compressed public driving graphs. See [data attribution](DATA.md) and the state source files. The static app pins one revision in `dist/network.json`. Use `git clone --single-branch` for code without the graph archive.

## Reproduce the build

1. On a fork, initialize a separate `road-data` branch with the attribution from DATA.md. Update the repository in index.js and the URL in dist/router.js.
2. Use the manual **Build road tiles** GitHub workflow. Supply a JSON array of space-separated groups of names from states.txt. Each runner fetches its own group sequentially and skips states already present. The input is checked against the state list. Use a new data branch or remove the state in a new commit before refreshing a completed state. Use the dated URLs in the archive to reproduce a snapshot instead of requesting the latest extracts.
3. On the main branch run `node network/index.js` with the GitHub CLI authenticated. Review the coverage report. Commit the new catalog only after testing a new region. The browser requests tiles by immutable Git commit.
4. Compile the freestanding C routing kernel with Zig 0.13.0. Run the tests at the repository root.

```sh
zig cc -target wasm32-freestanding -O3 -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=base -Wl,--export=route -Wl,--strip-all network/routes.c -o dist/routes.wasm
node network/test.js
node test.js
```

## Brazil

Use the same manual workflow with **country** set to **BR**. The five [Geofabrik Brazil extracts](https://download.geofabrik.de/south-america/brazil.html) listed in brazil.txt are processed separately. To retry individual regions, set brazil_regions to a JSON array of names. The [br-road-data branch](https://github.com/benjaminbelaunde/facility-location-lab/tree/br-road-data) starts with DATA.md as its README. Completed regions are skipped on subsequent runs.

Run `node network/index.js BR` to generate the catalog pinned to the archive commit. It requires all five regions and supports both positive and negative tile latitudes. Each tile can contain multiple regional fragments. The router merges their shared OSM node IDs. Brazil uses municipality codes for eligibility and IBGE district reference points for routing. The offline audit `node network/test-br.js` checks municipality download plans and all presets. Add `--live` to download each preset's real road data and run the WebAssembly routing and optimization checks with Node 22 or newer.

## Data format and assumptions

Files are half-degree tiles named by floor of twice the start longitude and latitude. Every fragment uses gzip and little-endian 32-bit words. Three header words hold magic 0x314c4c46, vertex count and edge count. Vertices contain the low and high words of an OSM node ID and signed longitude and latitude in ten-millionths of a degree. Each edge stores two local vertex indexes and a packed value. Its upper 30 bits give distance in decimeters. Its low bits indicate both directions (0), forward (1) or reverse (2).

The converter retains way ends, shared junctions and points near tile boundaries. It sums lengths along the original shape before dropping intermediate points. One-way streets, motorway defaults and basic motor access tags affect routing. Merging uses OSM node IDs, so geometrically crossing roads remain separate unless they share a node. Overlapping extracts can contribute parallel edges. This is a simplified driving model that omits turn restrictions, service roads, time-varying rules, ferries and traffic.

The worker reads the tiles around the selected tract reference points with a 15 km margin. It snaps each point to a node with incoming and outgoing roads within roughly 3 km. Unmatched or disconnected pairs keep infinite distances, including when a route requires a detour beyond the buffered tiles. Points sharing a node have zero modeled separation. Dijkstra uses a radix queue in WebAssembly and stops when all reachable targets have been settled. Each result uses kilometers. Travel times assume a constant speed.

To protect browser memory, the Lab caps the selection at 4,000 tracts and the dynamic graph at 40 MB compressed, 160 files and 1.1 million unique junctions. Large or geographically dispersed selections can use straight-line distances. Canceling stops the worker. The browser caches immutable road files and at most one derived matrix when storage is available. The static host receives requests for the geography and state demographics, and GitHub receives road tile requests that can reveal the approximate study area. Demand filters and model calculations stay in the browser.
