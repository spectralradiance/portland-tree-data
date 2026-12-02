# portland-tree-data

Pipeline and map viewer for City of Portland tree data. The pipeline joins three City inventories with neighborhood boundaries:
- the street tree inventory: 252k trees, inventoried 2022–2024
- the park tree inventory: 25.7k trees, with i-Tree benefit estimates
- Heritage Trees

It writes schema-checked CSV/GeoJSON tables plus citywide statistics. The viewer has two tabs:
- **Map:** a neighborhood choropleth, and individual trees once zoomed in, on a canvas layer.
- **Statistics:** charts and a sortable neighborhood table.

Same stack and layout as the Factory Farm Facts facility pipeline: a Python pipeline under `code/`, and a React + Vite + Tailwind + DaisyUI + React Leaflet + Chart.js viewer served by Express.

## Commands

```powershell
pip install -r requirements.txt
python tree_data_pipeline.py                      # download (first run, ~1 min) and build data/output
python tree_data_pipeline.py --refresh-downloads  # re-download every source
python tree_data_pipeline.py --write-schema       # write output_schema.csv only
```

```powershell
npm --prefix viewer install
npm --prefix viewer start          # build, then serve on http://localhost:3000
```

Frontend iteration: run Express on 3001 (`$env:PORT=3001; npm --prefix viewer run serve`) and Vite with `npm --prefix viewer run dev`, which proxies `/data`.

The basemap is Esri's light gray canvas. Put `CARTO_API_KEY=...` in a repo-root `.env` to use CARTO Voyager instead.

## Sources

All of them come from City of Portland ArcGIS open data (`portlandmaps.com/od/rest/services`). The City moved these services in 2025, and the old `/arcgis/rest/services/Public/...` URLs return 404.

| Source | Layer | Used for |
|---|---|---|
| Street Tree Inventory – Active Records | `COP_OpenData_Environment/MapServer/1415` | Street trees (2022–2024 re-inventory) |
| Parks Tree Inventory | `COP_OpenData_Environment/MapServer/220` | Park trees; family, native, edible; i-Tree benefits |
| Heritage Trees | `COP_OpenData_Environment/MapServer/26` | Heritage and Merit trees |
| Neighborhood Boundaries | `COP_OpenData_Boundary/MapServer/3` | Point-in-polygon neighborhood, area |
| Street Trees (2010–2016) | `COP_OpenData_Environment/MapServer/25` | Taxonomy only (family/edible for genera parks lack) |

The layers cap queries at 200 records. `code/data_download_manager.py` lists each layer's object IDs, then fetches them in parallel batches.

## Outputs (`data/output/`)

`output_schema.csv` documents every field.

| File | Rows | Notes |
|---|---|---|
| `trees.csv` | one per street or park tree | Carries only `species_id`; species attributes live in `species.csv` |
| `species.csv` | one per species | Cultivars fold into their species; `<genus>-spp` when only the genus is known |
| `neighborhoods.csv` | one per neighborhood polygon | Density, diversity (Shannon H′, 10-20-30 rule), native share, size, condition |
| `neighborhoods.geojson` | neighborhood shapes | Shapes and keys only; join metrics from `neighborhoods.csv` |
| `heritage_trees.csv` | one per Heritage/Merit/Removed tree | |
| `statistics.json` | citywide summaries | Read by the viewer's Statistics tab |
| `source_downloads.json` | source cache status | |

## Layout

```text
tree_data_pipeline.py          # entry point (adds code/ to sys.path)
code/
  data_download_manager.py     # step 0: ArcGIS downloads into data/input
  tree_pipeline/
    cli.py                     # flags
    config.py                  # paths, closed value lists, OUTPUT_SCHEMA
    runner.py                  # steps 1-5
    species.py                 # species-name parsing and the species table
    statistics.py              # statistics.json
    io.py                      # schema-checked atomic writes
viewer/
  server.js                    # Express: dist/ + whitelisted data/output files
  src/
    App.jsx                    # state, filters, tabs
    data/treeStore.js          # streams trees.csv into typed columns + grid index
    hooks/useTreeData.js       # loads every output
    map/                       # TreeLayer (canvas tiles), NeighborhoodLayer, HeritageLayer
    components/                # Sidebar, SelectionCard, SpeciesPicker, StatsPage, MapView
```
