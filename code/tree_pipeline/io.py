"""Reading cached sources and writing schema-checked outputs.

Every output goes through ``write_rows`` / ``write_geojson`` so the columns on
disk always match ``OUTPUT_SCHEMA`` and files are replaced atomically (a
crashed run never leaves a half-written CSV for the viewer to read).
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pandas as pd

from .config import OUTPUT_SCHEMA, OUTPUT_SCHEMA_CSV, schema_fields


def read_point_layer(path: Path) -> pd.DataFrame:
    """Load a cached point GeoJSON as a DataFrame of properties + ``_lon``/``_lat``."""
    with path.open(encoding="utf-8") as handle:
        features = json.load(handle)["features"]
    rows = []
    for feature in features:
        properties = dict(feature.get("properties") or {})
        coordinates = (feature.get("geometry") or {}).get("coordinates") or [None, None]
        properties["_lon"], properties["_lat"] = coordinates[0], coordinates[1]
        rows.append(properties)
    return pd.DataFrame(rows)


def epoch_ms_to_date(series: pd.Series) -> pd.Series:
    """ArcGIS dates are epoch milliseconds (UTC midnight); return YYYY-MM-DD strings."""
    dates = pd.to_datetime(pd.to_numeric(series, errors="coerce"), unit="ms", utc=True)
    return dates.dt.strftime("%Y-%m-%d").fillna("")


def _atomic_path(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(path.suffix + ".part")
    partial.unlink(missing_ok=True)
    return partial


def write_rows(frame: pd.DataFrame, path: Path) -> None:
    """Write ``frame`` with exactly the schema's columns for ``path.name``, in order."""
    fields = schema_fields(path.name)
    if not fields:
        raise KeyError(f"{path.name} has no entry in OUTPUT_SCHEMA")
    missing = [field for field in fields if field not in frame.columns]
    if missing:
        raise KeyError(f"{path.name}: missing schema fields {missing}")
    partial = _atomic_path(path)
    frame[fields].to_csv(partial, index=False, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    partial.replace(path)
    print(f"  wrote {path.name} ({len(frame):,} rows)")


def write_geojson(collection: dict, path: Path) -> None:
    fields = set(schema_fields(path.name))
    for feature in collection["features"]:
        extra = set(feature["properties"]) - fields
        if extra:
            raise KeyError(f"{path.name}: properties {sorted(extra)} are not in OUTPUT_SCHEMA")
    partial = _atomic_path(path)
    with partial.open("w", encoding="utf-8") as handle:
        json.dump(collection, handle, separators=(",", ":"))
    partial.replace(path)
    print(f"  wrote {path.name} ({len(collection['features']):,} features)")


def write_json(payload: object, path: Path) -> None:
    partial = _atomic_path(path)
    partial.write_text(json.dumps(payload, indent=1), encoding="utf-8")
    partial.replace(path)
    print(f"  wrote {path.name}")


def write_schema(path: Path = OUTPUT_SCHEMA_CSV) -> None:
    partial = _atomic_path(path)
    with partial.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["file", "field", "type", "description"])
        writer.writerows(OUTPUT_SCHEMA)
    partial.replace(path)
    print(f"  wrote {path.name}")
