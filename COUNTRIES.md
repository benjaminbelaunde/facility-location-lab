# Adding a country to Facility Location Lab

The Lab supports the United States, [Argentina](argentina/README.md) and [Brazil](brazil/README.md). The Intro always opens the Bay Area study. In the Lab, a country picker appears when a second dataset is registered. Switching country starts a fresh study. Each study uses one country's definitions.

## Prepare the data offline

1. Choose a census release and corresponding boundary release. Record source URLs, dates, licenses, attribution, suppression rules and transformations. Confirm that redistribution is allowed.
2. Choose **areas** that users can select together and **zones** for demand and candidate sites. Use stable string identifiers, preserving leading zeros. Keep zone IDs unique across the country. Reproject to WGS84, simplify shared edges consistently, and choose an interior reference point per zone.
3. Join published aggregate counts to geometry. Reconcile totals with the original tables. Avoid treating suppressed values as zeros. If a measure cannot be represented consistently, omit it in the country configuration. Generalize the geometry or aggregate small zones before release if a preset exceeds 4,000 zones.
4. Save a catalog and one JSON array per area in a versioned directory under `dist/`. To share a file across areas, set each catalog entry’s `bundle` to the same file stem and `size` to the whole file size. Store a JSON object keyed by area ID in that file. The browser fetches only the files containing selected areas, up to six at a time. Optimization stays in the browser.

## Register the dataset

Add a key to `registry` in [countries.js](dist/countries.js). The example below uses fictional data. The first preset opens by default. Visit `?lab&country=XX` locally after registering it.

```js
XX: {
  code: "XX", name: "Example", version: "demo-1",
  source: "Example census · 2024", notes: "Synthetic geography for testing.",
  area: "district", areas: "districts", division: "region", zone: "zone",
  catalog: "xx/demo-1/catalog.json", directory: "xx/demo-1/",
  ages: [0, 15, 65], households: false,
  presets: { metro: { name: "Sample metro", ids: ["D-01"], tiled: true } }
}
```

Use a two-letter uppercase country code. Versions, area IDs, zone IDs and preset keys use up to 64 ASCII letters, digits, underscores or hyphens. Reserve `custom` for manual selection. Labels can contain accented characters. Avoid double quotes, ampersands and angle brackets in geographic labels. The pair of area name and division must be unique. Use `tiled: true` for new presets even when roads are unavailable. This bypasses the legacy U.S. matrix packages.

### Catalog and zone examples

In `xx/demo-1/catalog.json`, count is the number of zones, size is the estimated geography download in bytes and places are alternative search names.

```json
{
  "D-01": {
    "name": "Example District", "division": "Central", "count": 1,
    "size": 200, "places": ["Ciudad Ejemplo"], "roadKey": "R1"
  }
}
```

In `xx/demo-1/D-01.json`, points and polygon rings use longitude followed by latitude. The site flag defaults to true. An excluded site can still contribute demand.

```json
[
  {
    "id": "Z7", "point": [-70.6, -33.4], "population": 100,
    "bands": [25, 60, 15], "site": true,
    "paths": [[[-70.61,-33.41],[-70.59,-33.41],[-70.59,-33.39],[-70.61,-33.39]]]
  }
]
```

- **Age** uses inclusive lower bounds starting at zero. Here the groups are under 15, 15–64 and 65+. Counts must sum to population. For incomplete age allocations, set `unallocated: true` and append the residual count after the last age band. This value never contributes to age-specific presets. Use `ages: []` and omit bands for population-only data. The 60+ preset needs a boundary at 60.
- **Households** require a nonnegative integer `homes` per zone when enabled.
- **Optional socioeconomic filter** uses an indicator such as `indicator: { name: "Deprivation", labels: ["Low", "High", "Unknown"], help: "Classifies whole zones." }`. Each zone's `category` is a zero-based index. Missing categories use the last label. Explain the local definition and limitations in the notes. A zone category cannot identify individual household income.
- **Roads** are optional. A same-origin base can use the lower-case country code followed by a slash, such as `ar/`. Without a manifest, only straight-line comparisons are available. To enable roads, set `roads: { manifest: "xx/demo-1/network.json", base: "https://example.org/tiles/" }`. Use the [road tile format](network/README.md) and preserve OpenStreetMap attribution. The manifest supplies a version, a covered list of road keys (defaulting to area IDs), and tiles keyed by half-degree longitude and latitude indices. Each file entry contains its relative path, compressed bytes and optional revision. The worker fetches base + revision + "/" + path, using the manifest version by default. Include neighboring roads for boundary crossings. Check one-way routes and unmatched zones locally.

## Verify and release

Run `node test.js` and `node network/test.js` from the repository root. [The synthetic integration test](test-countries.js) exercises loading, optimization, road selection and link validation. It also checks all registered portable catalogs and their local area files. Verify totals, map alignment, candidate eligibility, filters and shared links in the browser before publishing.

Increment the version and use new asset paths when data, geography or category meanings change. International links include the country and version and reject mismatches. U.S. links retain their original v1 format. Exports record dataset provenance. The adapter maps area names and categories to the solver's legacy county and incomeBand fields so the optimization code can stay shared.
