"""Paths, closed value lists, and the output schema for the tree pipeline.

The output files are a public contract read by the viewer and by anyone who
downloads the CSVs.  Add or change a field in ``OUTPUT_SCHEMA`` before the
pipeline writes it; ``io.write_rows`` refuses columns the schema doesn't
list.  Paths resolve from the repository root, not the working directory.
"""

from __future__ import annotations

from pathlib import Path

# ``config.py`` lives at ``code/tree_pipeline/config.py``.
BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
INPUT_DIR = DATA_DIR / "input"
INTERMEDIARY_DIR = DATA_DIR / "intermediary"
OUTPUT_DIR = DATA_DIR / "output"

TREES_CSV = OUTPUT_DIR / "trees.csv"
SPECIES_CSV = OUTPUT_DIR / "species.csv"
NEIGHBORHOODS_CSV = OUTPUT_DIR / "neighborhoods.csv"
NEIGHBORHOODS_GEOJSON = OUTPUT_DIR / "neighborhoods.geojson"
HERITAGE_TREES_CSV = OUTPUT_DIR / "heritage_trees.csv"
OUTPUT_SCHEMA_CSV = OUTPUT_DIR / "output_schema.csv"
STATISTICS_JSON = OUTPUT_DIR / "statistics.json"

# Equal-area projection for neighborhood areas (CONUS Albers, metres).  The
# Oregon state-plane CRSs are in feet, which would misstate km2.
AREA_CRS = "EPSG:5070"

# A tree at or above this trunk diameter (inches at breast height) counts as
# large in neighborhood metrics.
LARGE_TREE_DBH_IN = 24.0

# Santamour's 10-20-30 guideline for urban forest diversity: no species above
# 10% of trees, no genus above 20%, no family above 30%.
DIVERSITY_LIMITS = {"species": 0.10, "genus": 0.20, "family": 0.30}

# Closed value lists.  Source values outside these are normalized or blanked.
SOURCE_VALUES = ("street", "park")
CONDITION_VALUES = ("Excellent", "Good", "Fair", "Poor", "Dead")
FUNCTIONAL_TYPE_VALUES = (
    "Broadleaf deciduous", "Broadleaf evergreen", "Coniferous deciduous", "Coniferous evergreen",
)
MATURE_SIZE_VALUES = ("Small", "Medium", "Large")
DBH_BINS = ((0, 6, "<6 in"), (6, 12, "6-12 in"), (12, 24, "12-24 in"), (24, 36, "24-36 in"), (36, None, "36+ in"))

# (file, field, type, description).  Order here is column order on disk.
OUTPUT_SCHEMA: tuple[tuple[str, str, str, str], ...] = (
    # trees.csv: one row per inventoried street or park tree.
    ("trees.csv", "tree_id", "string", "Stable key: 'S' (street) or 'P' (park) + source OBJECTID."),
    ("trees.csv", "source", "string", "street or park."),
    ("trees.csv", "species_id", "string", "Key into species.csv; blank when the inventory records no species."),
    ("trees.csv", "dbh_in", "number", "Trunk diameter at breast height, inches."),
    ("trees.csv", "condition", "string", "Excellent, Good, Fair, Poor or Dead."),
    ("trees.csv", "neighborhood_id", "integer", "Key into neighborhoods.csv (point-in-polygon); blank outside every neighborhood."),
    ("trees.csv", "latitude", "number", "WGS84, 6 decimals."),
    ("trees.csv", "longitude", "number", "WGS84, 6 decimals."),
    ("trees.csv", "address", "string", "Street trees: adjacent site address."),
    ("trees.csv", "site_type", "string", "Street trees: planting site (Strip, Cutout, Median, ...)."),
    ("trees.csv", "site_width_ft", "number", "Street trees: planting strip width, feet."),
    ("trees.csv", "wires", "string", "Street trees: overhead wires (None, High voltage, Other)."),
    ("trees.csv", "height_ft", "number", "Park trees: measured height, feet."),
    ("trees.csv", "crown_width_ft", "number", "Park trees: mean of north-south and east-west crown width, feet."),
    ("trees.csv", "carbon_storage_lb", "number", "Park trees: i-Tree stored carbon, pounds."),
    ("trees.csv", "annual_benefits_usd", "number", "Park trees: i-Tree total annual benefits, dollars."),
    ("trees.csv", "inventory_date", "date", "Date the tree was inventoried (YYYY-MM-DD)."),
    # species.csv: one row per species (cultivars folded into their species).
    ("species.csv", "species_id", "string", "Slug of the scientific name; '<genus>-spp' when only the genus is known."),
    ("species.csv", "scientific_name", "string", "Genus and species (or 'Genus spp.'), without cultivar."),
    ("species.csv", "common_name", "string", "Most-used common name across the inventories."),
    ("species.csv", "genus", "string", ""),
    ("species.csv", "family", "string", "From the park inventory, then the 2010-2016 street inventory, then GENUS_FAMILY_SUPPLEMENT."),
    ("species.csv", "functional_type", "string", "Broadleaf/Coniferous, deciduous/evergreen."),
    ("species.csv", "mature_size", "string", "Small, Medium or Large."),
    ("species.csv", "native", "string", "Yes or No when the park inventory classifies the species; else blank."),
    ("species.csv", "edible", "string", "fruit, nut, yes or no as recorded by the City; blank if unrecorded."),
    ("species.csv", "tree_count", "integer", "Trees of this species in trees.csv."),
    ("species.csv", "street_tree_count", "integer", ""),
    ("species.csv", "park_tree_count", "integer", ""),
    ("species.csv", "mean_dbh_in", "number", ""),
    # neighborhoods.csv: one row per City neighborhood polygon.
    ("neighborhoods.csv", "neighborhood_id", "integer", "City neighborhood ID; keys neighborhoods.geojson."),
    ("neighborhoods.csv", "name", "string", "Map label."),
    ("neighborhoods.csv", "coalition", "string", "Neighborhood coalition code."),
    ("neighborhoods.csv", "shared", "boolean", "True for areas shared by two neighborhood associations."),
    ("neighborhoods.csv", "area_km2", "number", "Polygon area (EPSG:5070 equal-area)."),
    ("neighborhoods.csv", "tree_count", "integer", "Street + park trees inside the polygon."),
    ("neighborhoods.csv", "street_tree_count", "integer", ""),
    ("neighborhoods.csv", "park_tree_count", "integer", ""),
    ("neighborhoods.csv", "street_trees_per_km2", "number", "Street trees per km2 of neighborhood area."),
    ("neighborhoods.csv", "species_count", "integer", "Distinct species_id values."),
    ("neighborhoods.csv", "shannon_diversity", "number", "Shannon index H' over species_id."),
    ("neighborhoods.csv", "top_species_id", "string", "Most common species."),
    ("neighborhoods.csv", "top_species_share", "number", "Share of trees (with a species) that are the top species."),
    ("neighborhoods.csv", "top_genus", "string", ""),
    ("neighborhoods.csv", "top_genus_share", "number", ""),
    ("neighborhoods.csv", "top_family", "string", ""),
    ("neighborhoods.csv", "top_family_share", "number", ""),
    ("neighborhoods.csv", "meets_10_20_30", "boolean", "Top species <= 10%, genus <= 20%, family <= 30%."),
    ("neighborhoods.csv", "native_share", "number", "Share of trees with a known native status that are native."),
    ("neighborhoods.csv", "mean_dbh_in", "number", ""),
    ("neighborhoods.csv", "large_tree_count", "integer", f"Trees with dbh_in >= {LARGE_TREE_DBH_IN:g}."),
    ("neighborhoods.csv", "poor_or_dead_share", "number", "Share of trees with a condition rated Poor or Dead."),
    ("neighborhoods.csv", "heritage_tree_count", "integer", "Heritage and Merit trees (not Removed) inside the polygon."),
    # neighborhoods.geojson carries geometry and keys only; metrics live in neighborhoods.csv.
    ("neighborhoods.geojson", "neighborhood_id", "integer", "Joins neighborhoods.csv."),
    ("neighborhoods.geojson", "name", "string", ""),
    # heritage_trees.csv: City-designated Heritage Trees.
    ("heritage_trees.csv", "heritage_id", "string", "Stable key: 'H' + source OBJECTID (Merit trees have no TREEID)."),
    ("heritage_trees.csv", "tree_number", "integer", "City Heritage Tree number (TREEID); blank for Merit trees."),
    ("heritage_trees.csv", "species_id", "string", "Key into species.csv when the species also appears in the inventories; else blank."),
    ("heritage_trees.csv", "scientific_name", "string", ""),
    ("heritage_trees.csv", "common_name", "string", ""),
    ("heritage_trees.csv", "status", "string", "Heritage, Merit or Removed (City STATUS)."),
    ("heritage_trees.csv", "height_ft", "number", ""),
    ("heritage_trees.csv", "spread_ft", "number", ""),
    ("heritage_trees.csv", "dbh_in", "number", ""),
    ("heritage_trees.csv", "year_designated", "integer", ""),
    ("heritage_trees.csv", "native", "string", ""),
    ("heritage_trees.csv", "ownership", "string", ""),
    ("heritage_trees.csv", "address", "string", ""),
    ("heritage_trees.csv", "neighborhood_id", "integer", "Point-in-polygon, as for trees.csv."),
    ("heritage_trees.csv", "latitude", "number", ""),
    ("heritage_trees.csv", "longitude", "number", ""),
    ("heritage_trees.csv", "tree_fact", "string", "City's short note on the tree."),
)


def schema_fields(file_name: str) -> list[str]:
    return [field for name, field, _, _ in OUTPUT_SCHEMA if name == file_name]
