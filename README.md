# Bay Area Same-Day Fulfillment

Where should a same-day delivery service put its first hub, and at what order volume does another hub pay for itself?

This project applies facility location and route simulation to the nine-county San Francisco Bay Area. Bridges, shorelines, and one-way streets can change which hub serves a neighborhood. The analysis follows that choice through to driver shifts, fleet mileage, warehouse costs, and the share of orders delivered.

**Status:** This README previews the planned open-source release. The notebooks, data preparation instructions, and figures are forthcoming.

## How the analysis compares hub layouts

| Decision | Method and criteria |
| --- | --- |
| Estimate where orders originate | Build Census tract demand scenarios from American Community Survey population, household, and income estimates. Compare an age-only baseline with scenarios that give higher-income tracts more weight. |
| Choose hub locations | Use a demand-weighted p-median model to select candidate hubs by straight-line or directed OpenStreetMap road distance. Evaluate both sets of sites on the road network using mean distance and the distance needed to reach 90% of estimated demand. |
| Check delivery feasibility | Simulate the same daily orders for each layout. Build routes with drive time, time per stop, and a return-to-hub shift limit. Compare driver shifts and mileage at a 90% daily delivery target. |
| Compare operating costs | Add driver labor, fleet and mileage costs, warehouse staffing, rent, and overhead. Test one-, two-, and three-hub layouts across order volumes. |

## What the first release will include

- A Python notebook that walks through demand weighting, hub selection, route simulation, and scenario comparison.
- Data sources and preparation instructions for rebuilding the Census tract inputs and directed road network.
- Selected demand and service-area maps, plus a scenario comparison showing how the cost ranking changes with daily order volume.
- A guide to the decision criteria for an Alameda County pilot and regional expansion, including assumptions to test with observed order demand and delivery times.

The study uses tract-level demand proxies, a fixed driving speed, and modeled warehouse costs. The release will document these assumptions so readers can see where local data would change the decision.

## Project origin

Developed by Benjamin Belaunde for the Human Mobility & Network Science course at UC Berkeley in December 2026.
