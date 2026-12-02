"""Pipeline orchestration: steps 0-5 from cached sources to output files.

Step order is the contract: trees must be normalized before species can be
built, and neighborhood metrics need both.  Each step is a function so it can
be read (and debugged) on its own; ``run_pipeline`` is the only place that
knows the order.
"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd

from data_download_manager import PipelineDownloads, prepare_pipeline_downloads, write_source_download_status

from .config import (
    AREA_CRS,
    CONDITION_VALUES,
    DIVERSITY_LIMITS,
    HERITAGE_TREES_CSV,
    LARGE_TREE_DBH_IN,
    NEIGHBORHOODS_CSV,
    NEIGHBORHOODS_GEOJSON,
    SPECIES_CSV,
    STATISTICS_JSON,
    TREES_CSV,
)
from .io import epoch_ms_to_date, read_point_layer, write_geojson, write_rows, write_schema
from .species import (
    EDIBLE_VALUES,
    FUNCTIONAL_TYPE_CODES,
    MATURE_SIZE_CODES,
    build_species_table,
    parse_scientific,
    split_street_species,
)
from .statistics import build_statistics


def _clean_text(series: pd.Series) -> pd.Series:
    return series.fillna("").astype(str).str.strip()


def _condition(series: pd.Series) -> pd.Series:
    cleaned = _clean_text(series).str.capitalize()
    return cleaned.where(cleaned.isin(CONDITION_VALUES), "")


def _positive(series: pd.Series, decimals: int = 1) -> pd.Series:
    values = pd.to_numeric(series, errors="coerce")
    return values.where(values > 0).round(decimals)


def _name_columns(scientific_raw: pd.Series, common: pd.Series) -> pd.DataFrame:
    """Species-level name columns shared by street and park rows."""
    parsed = [parse_scientific(value) for value in scientific_raw]
    raw = _clean_text(scientific_raw)
    return pd.DataFrame({
        "species_id": [p[1] if p else "" for p in parsed],
        "_scientific": [p[0] if p else "" for p in parsed],
        "_genus": [p[2] if p else "" for p in parsed],
        "_common": _clean_text(common).values,
        # A common name from "Acer rubrum 'October Glory'" names the cultivar.
        "_common_preferred": ~raw.str.contains(r"['‘’\"]", regex=True).values,
    }, index=scientific_raw.index)


def normalize_street_trees(path: Path) -> pd.DataFrame:
    """Step 1a: the 2022-2024 street inventory in trees.csv shape (plus ``_`` name columns)."""
    raw = read_point_layer(path)
    split = raw["SPECIES"].map(split_street_species)
    names = _name_columns(split.str[0], split.str[1])
    trees = pd.DataFrame({
        "tree_id": "S" + raw["OBJECTID"].astype(int).astype(str),
        "source": "street",
        "dbh_in": _positive(raw["DIAMETER"]),
        "condition": _condition(raw["Condition"]),
        "address": _clean_text(raw["Address"]).str.replace(r",\s*PORTLAND, OR,?\s*\d{5}(-\d{4})?$", "", regex=True),
        "site_type": _clean_text(raw["Site_Type"]),
        "site_width_ft": _positive(raw["Site_Width"]),
        # The City records both "High voltage" and "High Voltage".
        "wires": _clean_text(raw["Wires"]).str.capitalize(),
        "height_ft": np.nan,
        "crown_width_ft": np.nan,
        "carbon_storage_lb": np.nan,
        "annual_benefits_usd": np.nan,
        "inventory_date": epoch_ms_to_date(raw["Date_Inventoried"]),
        "_lon": raw["_lon"],
        "_lat": raw["_lat"],
        "_family": "",
        "_functional_type": _clean_text(raw["FUNCTIONAL_TYPE"]),
        "_mature_size": _clean_text(raw["MATURE_SIZE"]).replace("Unknown", ""),
        "_native": "",
        "_edible": "",
    })
    return pd.concat([trees, names], axis=1)


def normalize_park_trees(path: Path) -> pd.DataFrame:
    """Step 1b: the park inventory in trees.csv shape (plus ``_`` name columns)."""
    raw = read_point_layer(path)
    names = _name_columns(raw["Genus_species"], raw["Common_name"])
    crown = pd.concat([_positive(raw["CrownWidthNS"]), _positive(raw["CrownWidthEW"])], axis=1).mean(axis=1)
    trees = pd.DataFrame({
        "tree_id": "P" + raw["OBJECTID"].astype(int).astype(str),
        "source": "park",
        "dbh_in": _positive(raw["DBH"]),
        "condition": _condition(raw["Condition"]),
        "address": "",
        "site_type": "",
        "site_width_ft": np.nan,
        "wires": "",
        "height_ft": _positive(raw["TreeHeight"], 0),
        "crown_width_ft": crown.round(1),
        "carbon_storage_lb": _positive(raw["Carbon_Storage_lb"]),
        "annual_benefits_usd": _positive(raw["Total_Annual_Benefits"], 2),
        "inventory_date": epoch_ms_to_date(raw["Inventory_Date"]),
        "_lon": raw["_lon"],
        "_lat": raw["_lat"],
        "_family": _clean_text(raw["Family"]),
        "_functional_type": _clean_text(raw["Functional_type"]).map(FUNCTIONAL_TYPE_CODES).fillna(""),
        "_mature_size": _clean_text(raw["Size"]).map(MATURE_SIZE_CODES).fillna(""),
        "_native": _clean_text(raw["Native"]).where(lambda s: s.isin(["Yes", "No"]), ""),
        "_edible": _clean_text(raw["Edible"]).str.lower().map(EDIBLE_VALUES).fillna(""),
    })
    return pd.concat([trees, names], axis=1)


def load_neighborhoods(path: Path) -> gpd.GeoDataFrame:
    """Neighborhood polygons with ids, labels and area (EPSG:4326 geometry)."""
    frame = gpd.read_file(path).to_crs(4326)
    frame = frame.rename(columns={"ID": "neighborhood_id"})
    frame["neighborhood_id"] = frame["neighborhood_id"].astype(int)
    frame["name"] = _clean_text(frame["MAPLABEL"]).where(lambda s: s != "", _clean_text(frame["NAME"]).str.title())
    frame["coalition"] = _clean_text(frame["COALIT"])
    frame["shared"] = _clean_text(frame["SHARED"]).eq("Y")
    frame["area_km2"] = (frame.to_crs(AREA_CRS).area / 1e6).round(3)
    return frame[["neighborhood_id", "name", "coalition", "shared", "area_km2", "geometry"]]


def assign_neighborhoods(points: pd.DataFrame, neighborhoods: gpd.GeoDataFrame) -> pd.Series:
    """Step 2: neighborhood_id for each ``_lon``/``_lat`` row (point in polygon).

    Neighborhood polygons tile the city without overlapping (shared areas
    are their own polygons), so a point gets at most one id.  If an edge
    point lands in two, the lower id wins so the result is deterministic.
    """
    located = points[["_lon", "_lat"]].dropna()
    geometry = gpd.points_from_xy(located["_lon"], located["_lat"], crs=4326)
    joined = gpd.sjoin(
        gpd.GeoDataFrame(index=located.index, geometry=geometry),
        neighborhoods[["neighborhood_id", "geometry"]],
        how="left", predicate="within",
    )
    first = joined["neighborhood_id"].groupby(level=0).min()
    return first.reindex(points.index).astype("Int64")


def _shannon(counts: pd.Series) -> float:
    shares = counts / counts.sum()
    return float(-(shares * np.log(shares)).sum())


def _top(values: pd.Series) -> tuple[str, float]:
    values = values[values != ""]
    if values.empty:
        return "", math.nan
    counts = values.value_counts()
    return str(counts.index[0]), round(float(counts.iloc[0] / counts.sum()), 4)


def neighborhood_metrics(
    trees: pd.DataFrame,
    species: pd.DataFrame,
    heritage: pd.DataFrame,
    neighborhoods: gpd.GeoDataFrame,
) -> pd.DataFrame:
    """Step 4: one metrics row per neighborhood polygon."""
    taxonomy = species.set_index("species_id")[["genus", "family", "native"]]
    enriched = trees.join(taxonomy, on="species_id")
    for column in ("genus", "family", "native"):
        enriched[column] = enriched[column].fillna("")
    heritage_counts = (
        heritage[heritage["status"] != "Removed"].groupby("neighborhood_id").size()
    )

    rows = []
    for neighborhood in neighborhoods.itertuples(index=False):
        group = enriched[enriched["neighborhood_id"] == neighborhood.neighborhood_id]
        named = group[group["species_id"] != ""]
        top_species, top_species_share = _top(named["species_id"])
        top_genus, top_genus_share = _top(named["genus"])
        top_family, top_family_share = _top(named["family"])
        known_native = group[group["native"] != ""]
        rated = group[group["condition"] != ""]
        street_count = int((group["source"] == "street").sum())
        rows.append({
            "neighborhood_id": neighborhood.neighborhood_id,
            "name": neighborhood.name,
            "coalition": neighborhood.coalition,
            "shared": neighborhood.shared,
            "area_km2": neighborhood.area_km2,
            "tree_count": len(group),
            "street_tree_count": street_count,
            "park_tree_count": int((group["source"] == "park").sum()),
            "street_trees_per_km2": round(street_count / neighborhood.area_km2, 1) if neighborhood.area_km2 else math.nan,
            "species_count": int(named["species_id"].nunique()),
            "shannon_diversity": abs(round(_shannon(named["species_id"].value_counts()), 3)) if len(named) else math.nan,
            "top_species_id": top_species,
            "top_species_share": top_species_share,
            "top_genus": top_genus,
            "top_genus_share": top_genus_share,
            "top_family": top_family,
            "top_family_share": top_family_share,
            "meets_10_20_30": bool(
                len(named)
                and top_species_share <= DIVERSITY_LIMITS["species"]
                and top_genus_share <= DIVERSITY_LIMITS["genus"]
                and (math.isnan(top_family_share) or top_family_share <= DIVERSITY_LIMITS["family"])
            ),
            "native_share": round(float((known_native["native"] == "Yes").mean()), 4) if len(known_native) else math.nan,
            "mean_dbh_in": round(float(group["dbh_in"].mean()), 1) if group["dbh_in"].notna().any() else math.nan,
            "large_tree_count": int((group["dbh_in"] >= LARGE_TREE_DBH_IN).sum()),
            "poor_or_dead_share": round(float(rated["condition"].isin(["Poor", "Dead"]).mean()), 4) if len(rated) else math.nan,
            "heritage_tree_count": int(heritage_counts.get(neighborhood.neighborhood_id, 0)),
        })
    return pd.DataFrame(rows).sort_values("neighborhood_id")


def normalize_heritage_trees(path: Path, species: pd.DataFrame) -> pd.DataFrame:
    """Step 3: heritage trees, keyed into species.csv where the species is inventoried."""
    raw = read_point_layer(path)
    parsed = raw["SCIENTIFIC"].map(parse_scientific)
    known = set(species["species_id"])
    species_ids = [p[1] if p and p[1] in known else "" for p in parsed]
    # LAT/LON attributes are blank on some rows; the geometry is complete.
    return pd.DataFrame({
        "heritage_id": "H" + raw["OBJECTID"].astype(int).astype(str),
        "tree_number": pd.to_numeric(raw["TREEID"], errors="coerce").astype("Int64"),
        "species_id": species_ids,
        "scientific_name": _clean_text(raw["SCIENTIFIC"]),
        "common_name": _clean_text(raw["COMMON"]),
        "status": _clean_text(raw["STATUS"]),
        "height_ft": _positive(raw["HEIGHT"], 0),
        "spread_ft": _positive(raw["SPREAD"], 0),
        "dbh_in": _positive(raw["DIAMETER"]),
        "year_designated": pd.to_numeric(raw["YEAR_Designated"], errors="coerce").astype("Int64"),
        "native": _clean_text(raw["Native"]),
        "ownership": _clean_text(raw["Ownership"]),
        "address": _clean_text(raw["SITE_ADDRESS"]),
        "tree_fact": _clean_text(raw["Tree_fact_short"]),
        "_lon": raw["_lon"],
        "_lat": raw["_lat"],
    })


def _finish_points(frame: pd.DataFrame) -> pd.DataFrame:
    frame = frame.copy()
    frame["latitude"] = frame["_lat"].round(6)
    frame["longitude"] = frame["_lon"].round(6)
    return frame


def neighborhoods_geojson(neighborhoods: gpd.GeoDataFrame) -> dict:
    """Geometry + keys only; the viewer joins metrics from neighborhoods.csv."""
    shapes = neighborhoods[["neighborhood_id", "name", "geometry"]].copy()
    shapes["geometry"] = shapes.geometry.set_precision(1e-6)
    return json.loads(shapes.to_json(drop_id=True))


def run_pipeline(*, refresh_downloads: bool = False) -> None:
    started = time.monotonic()
    downloads: PipelineDownloads = prepare_pipeline_downloads(force=refresh_downloads)

    print("Step 1: normalizing street and park trees")
    trees = pd.concat(
        [normalize_street_trees(downloads["street_trees"]), normalize_park_trees(downloads["park_trees"])],
        ignore_index=True,
    )
    unlocated = trees["_lon"].isna() | trees["_lat"].isna()
    if unlocated.any():
        print(f"  dropping {int(unlocated.sum()):,} trees without coordinates")
        trees = trees[~unlocated].reset_index(drop=True)
    print(f"  {len(trees):,} trees ({(trees['source'] == 'street').sum():,} street, {(trees['source'] == 'park').sum():,} park)")

    print("Step 2: placing trees in neighborhoods")
    neighborhoods = load_neighborhoods(downloads["neighborhoods"])
    trees["neighborhood_id"] = assign_neighborhoods(trees, neighborhoods)
    outside = int(trees["neighborhood_id"].isna().sum())
    print(f"  {outside:,} trees fall outside every neighborhood polygon")

    print("Step 3: building species and heritage tables")
    legacy_taxonomy = json.loads(Path(downloads["legacy_taxonomy"]).read_text(encoding="utf-8"))
    species = build_species_table(trees, legacy_taxonomy)
    print(f"  {len(species):,} species; {int((species['family'] == '').sum())} without a family")
    heritage = normalize_heritage_trees(downloads["heritage_trees"], species)
    heritage["neighborhood_id"] = assign_neighborhoods(heritage, neighborhoods)

    print("Step 4: neighborhood metrics")
    metrics = neighborhood_metrics(trees, species, heritage, neighborhoods)

    print("Step 5: writing outputs")
    write_rows(_finish_points(trees), TREES_CSV)
    write_rows(species, SPECIES_CSV)
    write_rows(metrics, NEIGHBORHOODS_CSV)
    write_geojson(neighborhoods_geojson(neighborhoods), NEIGHBORHOODS_GEOJSON)
    write_rows(_finish_points(heritage), HERITAGE_TREES_CSV)
    write_schema()
    build_statistics(trees, species, metrics, heritage, STATISTICS_JSON)
    write_source_download_status()
    print(f"Done in {time.monotonic() - started:.0f}s")
