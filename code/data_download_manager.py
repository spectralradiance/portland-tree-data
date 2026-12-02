"""Download every City of Portland source the tree pipeline reads.

Step 0 of the pipeline.  Portland publishes its tree inventories as ArcGIS
MapServer layers capped at 200 records per query, with no bulk export, so this
module lists each layer's object IDs once and fetches them in parallel
batches.  Downloads land under ``data/input/`` and are reused on later runs;
``--refresh-downloads`` replaces them.  Keeping network access here means the
processing steps run offline against cached files.
"""

from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import TypedDict

import requests

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
INPUT_DIR = DATA_DIR / "input"

# The City moved its open data from /arcgis/rest/services/Public/... to /od/
# in 2025; the old URLs return 404.
PORTLAND_OD = "https://www.portlandmaps.com/od/rest/services"
ENVIRONMENT_SERVICE = f"{PORTLAND_OD}/COP_OpenData_Environment/MapServer"
BOUNDARY_SERVICE = f"{PORTLAND_OD}/COP_OpenData_Boundary/MapServer"

# Street Tree Inventory - Active Records: the 2022-2024 re-inventory.
STREET_TREES_URL = f"{ENVIRONMENT_SERVICE}/1415"
# Parks Tree Inventory: trees inside developed parks, with i-Tree benefits.
PARK_TREES_URL = f"{ENVIRONMENT_SERVICE}/220"
HERITAGE_TREES_URL = f"{ENVIRONMENT_SERVICE}/26"
NEIGHBORHOODS_URL = f"{BOUNDARY_SERVICE}/3"
# Street Trees (2010-2016 inventory).  Only its taxonomy columns are used, to
# fill family/genus/edible for species the park inventory doesn't cover.
LEGACY_STREET_TREES_URL = f"{ENVIRONMENT_SERVICE}/25"

ARCGIS_BATCH_SIZE = 200  # the City's maxRecordCount
ARCGIS_WORKERS = 6
ARCGIS_RETRY_STATUSES = {429, 500, 502, 503, 504}
# Neighborhood polygons are simplified on the server (degrees, ~5 m).
NEIGHBORHOOD_MAX_ALLOWABLE_OFFSET = 0.00005

LEGACY_TAXONOMY_FIELDS = ("Scientific", "Common", "Genus", "Family", "FunctionalType", "Size", "Edible")

# Every source step 0 fetches.  ``files`` are paths under data/input that
# mark the source as downloaded; source_downloads.json reports them.
SOURCE_DOWNLOADS: tuple[dict, ...] = (
    {"key": "street_trees", "label": "Street Tree Inventory - Active Records", "url": STREET_TREES_URL,
     "files": ("street_trees.geojson",)},
    {"key": "park_trees", "label": "Parks Tree Inventory", "url": PARK_TREES_URL,
     "files": ("park_trees.geojson",)},
    {"key": "heritage_trees", "label": "Heritage Trees", "url": HERITAGE_TREES_URL,
     "files": ("heritage_trees.geojson",)},
    {"key": "neighborhoods", "label": "Neighborhood Boundaries", "url": NEIGHBORHOODS_URL,
     "files": ("neighborhoods.geojson",)},
    {"key": "legacy_taxonomy", "label": "Street Trees 2010-2016 (taxonomy only)", "url": LEGACY_STREET_TREES_URL,
     "files": ("legacy_street_tree_taxonomy.json",)},
)
SOURCE_STATUS_JSON = DATA_DIR / "output" / "source_downloads.json"


class PipelineDownloads(TypedDict):
    street_trees: Path
    park_trees: Path
    heritage_trees: Path
    neighborhoods: Path
    legacy_taxonomy: Path


def _iso(timestamp: float) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat(timespec="seconds")


def _format_size(byte_count: int) -> str:
    value = float(byte_count)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return f"{value:.1f} {unit}"
        value /= 1024
    return f"{value:.1f} GB"


def source_download_status() -> dict:
    """Which sources are cached under ``data/input`` (relative paths, publishable)."""
    sources = []
    for source in SOURCE_DOWNLOADS:
        files = []
        for relative in source["files"]:
            path = INPUT_DIR / relative
            if path.exists():
                stat = path.stat()
                files.append({"path": relative, "bytes": stat.st_size, "modified": _iso(stat.st_mtime)})
            else:
                files.append({"path": relative, "missing": True})
        present = [item for item in files if not item.get("missing")]
        status = "downloaded" if len(present) == len(files) else "partial" if present else "missing"
        sources.append({
            "key": source["key"],
            "label": source["label"],
            "url": source["url"],
            "status": status,
            "bytes": sum(item["bytes"] for item in present),
            "modified": max((item["modified"] for item in present), default=None),
            "files": files,
        })
    return {"checked_at": _iso(time.time()), "sources": sources}


def write_source_download_status(path: Path = SOURCE_STATUS_JSON) -> dict:
    status = source_download_status()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(status, indent=1), encoding="utf-8")
    return status


def _arcgis_request(url: str, params: dict[str, object], *, label: str) -> dict:
    """POST one ArcGIS query with retries; raise on an ArcGIS error payload.

    POST keeps 200 object IDs out of the URL.  The server returns errors as
    HTTP 200 with an ``error`` object, so that is checked too.
    """
    last_error: Exception | None = None
    for attempt in range(1, 6):
        try:
            response = requests.post(url, data=params, timeout=120)
            if response.status_code not in ARCGIS_RETRY_STATUSES:
                response.raise_for_status()
                payload = response.json()
                if isinstance(payload, dict) and payload.get("error"):
                    raise RuntimeError(f"{label}: ArcGIS error {payload['error']}")
                return payload
            last_error = requests.HTTPError(f"{response.status_code} for {url}", response=response)
        except (requests.Timeout, requests.ConnectionError) as error:
            last_error = error
        wait = min(2 ** attempt, 30)
        print(f"    {label}: retry {attempt}/5 after {wait}s ({last_error})")
        time.sleep(wait)
    assert last_error is not None
    raise last_error


def _write_json_atomic(destination: Path, payload: object) -> None:
    partial = destination.with_suffix(destination.suffix + ".part")
    partial.unlink(missing_ok=True)
    with partial.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, separators=(",", ":"))
    partial.replace(destination)


def download_arcgis_layer(
    layer_url: str,
    destination: str | Path,
    *,
    label: str,
    force: bool = False,
    max_allowable_offset: float | None = None,
) -> Path:
    """Fetch every feature of one ArcGIS layer into a GeoJSON FeatureCollection.

    Lists the object IDs first (not capped by maxRecordCount), then queries
    them in parallel batches of ``ARCGIS_BATCH_SIZE``.  Offset paging would
    also work, but ID batches can run concurrently and a retry refetches
    exactly the same rows.  Features are sorted by object ID so the file is
    stable between runs.
    """
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and not force:
        print(f"  {label}: cached ({destination.relative_to(BASE_DIR)})")
        return destination

    query_url = f"{layer_url.rstrip('/')}/query"
    print(f"  {label}: listing object IDs from {layer_url}")
    id_payload = _arcgis_request(query_url, {"where": "1=1", "returnIdsOnly": "true", "f": "json"}, label=label)
    object_ids = sorted(id_payload.get("objectIds") or [])
    id_field = id_payload.get("objectIdFieldName", "OBJECTID")
    batches = [object_ids[i:i + ARCGIS_BATCH_SIZE] for i in range(0, len(object_ids), ARCGIS_BATCH_SIZE)]
    print(f"    {len(object_ids):,} features in {len(batches):,} batches")

    def fetch(batch: list[int]) -> list[dict]:
        params: dict[str, object] = {
            "objectIds": ",".join(map(str, batch)),
            "outFields": "*",
            "outSR": 4326,
            "f": "geojson",
        }
        if max_allowable_offset is not None:
            params["maxAllowableOffset"] = max_allowable_offset
        return _arcgis_request(query_url, params, label=label).get("features", [])

    features: list[dict] = []
    last_report = time.monotonic()
    with ThreadPoolExecutor(max_workers=ARCGIS_WORKERS) as pool:
        for done, batch_features in enumerate(pool.map(fetch, batches), start=1):
            features.extend(batch_features)
            if time.monotonic() - last_report >= 10 or done == len(batches):
                print(f"    {len(features):,} / {len(object_ids):,} features")
                last_report = time.monotonic()

    if len(features) != len(object_ids):
        raise RuntimeError(f"{label}: expected {len(object_ids):,} features, received {len(features):,}")
    features.sort(key=lambda feature: (feature.get("properties") or {}).get(id_field) or feature.get("id") or 0)
    _write_json_atomic(destination, {"type": "FeatureCollection", "features": features})
    print(f"  {label}: complete ({len(features):,} features, {_format_size(destination.stat().st_size)})")
    return destination


def download_legacy_taxonomy(destination: Path, *, force: bool = False) -> Path:
    """Distinct taxonomy rows from the 2010-2016 street tree layer.

    A grouped-statistics query returns one row per distinct name combination
    (about 130) instead of 218k trees.  The server caps grouped results at
    200 rows and ignores offsets for them, so a capped result is an error
    rather than a silent truncation.
    """
    if destination.exists() and not force:
        print(f"  Legacy taxonomy: cached ({destination.relative_to(BASE_DIR)})")
        return destination
    label = "Legacy taxonomy"
    print(f"  {label}: querying {LEGACY_STREET_TREES_URL}")
    payload = _arcgis_request(
        f"{LEGACY_STREET_TREES_URL}/query",
        {
            "where": "Scientific IS NOT NULL",
            "groupByFieldsForStatistics": ",".join(LEGACY_TAXONOMY_FIELDS),
            "outStatistics": json.dumps([
                {"statisticType": "count", "onStatisticField": "OBJECTID", "outStatisticFieldName": "tree_count"},
            ]),
            "f": "json",
        },
        label=label,
    )
    if payload.get("exceededTransferLimit"):
        raise RuntimeError(f"{label}: grouped result was truncated by the server")
    rows = [feature["attributes"] for feature in payload.get("features", [])]
    destination.parent.mkdir(parents=True, exist_ok=True)
    _write_json_atomic(destination, rows)
    print(f"  {label}: complete ({len(rows):,} rows)")
    return destination


def prepare_pipeline_downloads(*, force: bool = False) -> PipelineDownloads:
    """Download (or reuse) every source and return their local paths."""
    print("Step 0: preparing source downloads")
    downloads: PipelineDownloads = {
        "street_trees": download_arcgis_layer(
            STREET_TREES_URL, INPUT_DIR / "street_trees.geojson", label="Street trees", force=force),
        "park_trees": download_arcgis_layer(
            PARK_TREES_URL, INPUT_DIR / "park_trees.geojson", label="Park trees", force=force),
        "heritage_trees": download_arcgis_layer(
            HERITAGE_TREES_URL, INPUT_DIR / "heritage_trees.geojson", label="Heritage trees", force=force),
        "neighborhoods": download_arcgis_layer(
            NEIGHBORHOODS_URL, INPUT_DIR / "neighborhoods.geojson", label="Neighborhoods", force=force,
            max_allowable_offset=NEIGHBORHOOD_MAX_ALLOWABLE_OFFSET),
        "legacy_taxonomy": download_legacy_taxonomy(
            INPUT_DIR / "legacy_street_tree_taxonomy.json", force=force),
    }
    return downloads


if __name__ == "__main__":
    prepare_pipeline_downloads()
    write_source_download_status()
