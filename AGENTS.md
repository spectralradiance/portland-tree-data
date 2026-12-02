# Portland Tree Pipeline

Builds tree, species, neighborhood and heritage tables from City of Portland open data, and serves a Leaflet viewer. It mirrors the layout and conventions of the Factory Farm Facts facility pipeline (`narn/datapipeline`).

## Commands

```powershell
python tree_data_pipeline.py                 # uses cached data/input; ~20 s
python tree_data_pipeline.py --write-schema
npm --prefix viewer start                    # build + serve on 3000
```

Pass `--refresh-downloads` only if the user asks; it re-fetches about 160 MB. Use Python 3.10+ (developed on 3.14). There is no test suite. Verify a change by running the pipeline and checking the files in `data/output/`.

## Where to edit

| Area | Path |
|---|---|
| Source URLs, ArcGIS paging, source status | `code/data_download_manager.py` |
| Paths, `OUTPUT_SCHEMA`, closed value lists, 10-20-30 limits | `code/tree_pipeline/config.py` |
| Step order and per-source normalization | `code/tree_pipeline/runner.py` |
| Species parsing, family fallbacks (`GENUS_FAMILY_SUPPLEMENT`) | `code/tree_pipeline/species.py` |
| Citywide numbers for the Statistics tab | `code/tree_pipeline/statistics.py` |
| Viewer | `viewer/src/` (React, Vite, Tailwind, DaisyUI, React Leaflet, Chart.js) |

## Contracts

- **`OUTPUT_SCHEMA` is the public contract.** Add a field there before writing it: `io.write_rows` writes exactly the schema's columns and fails on missing ones.
- **Trees carry only `species_id`.** Genus, family, native and edible live in `species.csv`; join on `species_id` instead of copying attributes onto trees. Likewise, neighborhood metrics live in `neighborhoods.csv`, and `neighborhoods.geojson` holds only shapes and keys.
- **`tree_id` is `S`/`P` + the source OBJECTID; `heritage_id` is `H` + OBJECTID.** Merit trees have no City TREEID, which is kept separately as `tree_number`.
- **Species level.** Cultivars, forms and varieties fold into their species; hybrids keep `x` (`acer-x-freemanii`). `Genus spp.` and parentheticals become `<genus>-spp`. Dead or unknown trees have a blank `species_id`.
- **Neighborhood polygons tile the city.** Shared areas are their own polygons, so each tree gets at most one `neighborhood_id`; about 800 trees fall outside all of them. Areas are computed in EPSG:5070; the Oregon state-plane CRSs are in feet.
- **`statistics.json` is derived from the finished tables** and never feeds back into them. Add a citywide number there rather than aggregating trees in the browser.
- **Never commit generated or secret files.** `data/input/`, `data/intermediary/`, `data/output/`, `.env` and `node_modules/` are gitignored.

## Style

- **Python:** `from __future__ import annotations`, type hints, and a module docstring that says why the file exists. Paths resolve from the repo root.
- **Viewer data:** `trees.csv` (~278k rows) streams into typed columns plus a z14 grid index (`data/treeStore.js`). Don't hold per-tree objects or Leaflet markers. Trees draw on canvas tiles (`map/TreeLayer.jsx`) from `TREE_MIN_ZOOM`, and clicks hit-test the grid.
- **Viewer colors** (see `constants.js`):
  - neighborhoods: the sequential blue ramp
  - tree identity: at most three categorical slots
  - condition: the status palette
  - legends: always present for tree colors and the choropleth

  Text never takes a series color.
- **Map panes:** a canvas renderer spans the whole map and swallows clicks meant for layers below it. Interactive overlays above the neighborhood polygons use SVG, or `pointer-events: none` panes.
