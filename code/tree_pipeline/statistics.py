"""Citywide summary numbers for the viewer's statistics page.

``statistics.json`` is derived from the finished tables, never an input to
them.  Computing it here keeps the browser from aggregating 278k rows and
keeps one definition of each number (the viewer only formats them).
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from .config import CONDITION_VALUES, DBH_BINS, DIVERSITY_LIMITS, FUNCTIONAL_TYPE_VALUES
from .io import write_json

TOP_N = 15


def _counts(values: pd.Series, order: tuple[str, ...] | None = None) -> list[dict]:
    counts = values[values != ""].value_counts()
    keys = order if order else counts.index
    return [{"value": key, "count": int(counts.get(key, 0))} for key in keys]


def _ranked(values: pd.Series, label_by_key: dict[str, str] | None = None) -> list[dict]:
    values = values[values != ""]
    total = len(values)
    counts = values.value_counts().head(TOP_N)
    return [
        {
            "key": key,
            "label": (label_by_key or {}).get(key, key),
            "count": int(count),
            "share": round(count / total, 4),
        }
        for key, count in counts.items()
    ]


def _dbh_bins(dbh: pd.Series) -> list[dict]:
    rows = []
    for low, high, label in DBH_BINS:
        mask = dbh >= low if high is None else (dbh >= low) & (dbh < high)
        rows.append({"value": label, "count": int(mask.sum())})
    return rows


def _number(value: float) -> float | None:
    return None if value is None or math.isnan(value) else round(float(value), 4)


def build_statistics(
    trees: pd.DataFrame,
    species: pd.DataFrame,
    neighborhoods: pd.DataFrame,
    heritage: pd.DataFrame,
    path: Path,
) -> dict:
    taxonomy = species.set_index("species_id")
    enriched = trees.join(taxonomy[["genus", "family", "native", "functional_type"]], on="species_id")
    for column in ("genus", "family", "native", "functional_type"):
        enriched[column] = enriched[column].fillna("")
    named = enriched[enriched["species_id"] != ""]
    species_labels = {
        key: f"{row.common_name} ({row.scientific_name})" if row.common_name else row.scientific_name
        for key, row in taxonomy.iterrows()
    }

    by_source = {}
    for source, group in enriched.groupby("source"):
        named_group = group[group["species_id"] != ""]
        by_source[source] = {
            "tree_count": len(group),
            "species_count": int(named_group["species_id"].nunique()),
            "top_species": _ranked(named_group["species_id"], species_labels)[:5],
        }

    shares = {
        level: _ranked(named[column])[0]["share"] if len(named) else None
        for level, column in (("species", "species_id"), ("genus", "genus"), ("family", "family"))
    }
    parks = trees[trees["source"] == "park"]
    known_native = enriched[enriched["native"] != ""]
    dates = trees.loc[trees["inventory_date"] != "", "inventory_date"]
    active_heritage = heritage[heritage["status"] != "Removed"]

    statistics = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "totals": {
            "tree_count": len(trees),
            "street_tree_count": int((trees["source"] == "street").sum()),
            "park_tree_count": int((trees["source"] == "park").sum()),
            "species_count": int(named["species_id"].nunique()),
            "genus_count": int(named["genus"].nunique()),
            "family_count": int(named[named["family"] != ""]["family"].nunique()),
            "heritage_tree_count": len(active_heritage),
            "neighborhood_count": len(neighborhoods),
            "trees_outside_neighborhoods": int(trees["neighborhood_id"].isna().sum()),
            "inventory_first_date": dates.min() if len(dates) else None,
            "inventory_last_date": dates.max() if len(dates) else None,
        },
        "by_source": by_source,
        "condition": _counts(trees["condition"], CONDITION_VALUES),
        "functional_type": _counts(enriched["functional_type"], FUNCTIONAL_TYPE_VALUES),
        "dbh_bins": _dbh_bins(trees["dbh_in"]),
        "top_species": _ranked(named["species_id"], species_labels),
        "top_genera": _ranked(named["genus"]),
        "top_families": _ranked(named[named["family"] != ""]["family"]),
        "diversity_10_20_30": {
            "limits": DIVERSITY_LIMITS,
            "citywide_top_share": shares,
            "citywide_meets": all(
                shares[level] is not None and shares[level] <= limit for level, limit in DIVERSITY_LIMITS.items()
            ),
            "neighborhoods_meeting": int(neighborhoods["meets_10_20_30"].sum()),
            "neighborhoods_with_trees": int((neighborhoods["tree_count"] > 0).sum()),
        },
        "native_share": _number(float((known_native["native"] == "Yes").mean())) if len(known_native) else None,
        "native_known_count": len(known_native),
        "park_benefits": {
            "tree_count": len(parks),
            "carbon_storage_lb": _number(float(parks["carbon_storage_lb"].sum())),
            "annual_benefits_usd": _number(float(parks["annual_benefits_usd"].sum())),
        },
        "heritage_by_status": _counts(heritage["status"]),
    }
    write_json(statistics, path)
    return statistics
