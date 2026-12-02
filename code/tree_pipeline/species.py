"""Turn the City's species strings into one species table.

The three inventories name species differently: the street inventory packs
``"Acer platanoides 'Crimson King' - Norway maple"`` into one field, the park
inventory splits ``Genus_species`` / ``Common_name`` and adds family, native
and edible columns, and the 2010-2016 street layer has family and edibility
for genera the parks don't plant.  Diversity metrics are conventionally
computed per species, so cultivars, forms and varieties fold into their
species here, and each tree carries only a ``species_id``.
"""

from __future__ import annotations

import re

import pandas as pd

FUNCTIONAL_TYPE_CODES = {
    "BD": "Broadleaf deciduous", "BE": "Broadleaf evergreen",
    "CD": "Coniferous deciduous", "CE": "Coniferous evergreen",
}
MATURE_SIZE_CODES = {"S": "Small", "M": "Medium", "L": "Large"}
EDIBLE_VALUES = {
    "no": "no", "yes": "yes", "fruit": "fruit", "nut": "nut",
    "yes - fruit": "fruit", "yes - nuts": "nut",
}
UNKNOWN_NAMES = {"", "unknown", "unknown (dead)", "dead", "stump", "vacant"}

# Families for genera that appear in the inventories but that neither City
# layer assigns a family to.  Intergeneric hybrids keep the City's spelling
# without the multiplication sign (Xchitalpa, Xcupressocyparis).
GENUS_FAMILY_SUPPLEMENT = {
    "Austrocedrus": "Cupressaceae", "Callitropsis": "Cupressaceae", "Castanopsis": "Fagaceae",
    "Chilopsis": "Bignoniaceae", "Citrus": "Rutaceae", "Cydonia": "Rosaceae",
    "Ehretia": "Boraginaceae", "Elaeagnus": "Elaeagnaceae", "Eleagnus": "Elaeagnaceae",
    "Feijoa": "Myrtaceae", "Frangula": "Rhamnaceae", "Fremontodendron": "Malvaceae",
    "Genista": "Fabaceae", "Hesperocyparis": "Cupressaceae", "Leptospermum": "Myrtaceae",
    "Lindera": "Lauraceae", "Lithocarpus": "Fagaceae", "Lyonothamnus": "Rosaceae",
    "Melliodendron": "Styracaceae", "Mespilus": "Rosaceae", "Olea": "Oleaceae",
    "Photinia": "Rosaceae", "Platycladus": "Cupressaceae", "Poliothyrsis": "Salicaceae",
    "Prumnopitys": "Podocarpaceae", "Pteroceltis": "Cannabaceae", "Sapindus": "Sapindaceae",
    "Torreya": "Taxaceae", "Xanthocyparis": "Cupressaceae", "Xchitalpa": "Bignoniaceae",
    "Xcupressocyparis": "Cupressaceae", "Xgordlinia": "Theaceae", "Xsycoparrotia": "Hamamelidaceae",
}

_PARENTHETICAL = re.compile(r"\s*\(.*?\)")
_CULTIVAR = re.compile(r"\s*['‘’\"].*$")


def split_street_species(raw: object) -> tuple[str, str]:
    """``"Acer rubrum - red maple"`` -> (``"Acer rubrum"``, ``"red maple"``)."""
    text = str(raw or "").strip()
    if " - " not in text:
        return text, ""
    scientific, common = text.split(" - ", 1)
    return scientific.strip(), common.strip()


def parse_scientific(raw: object) -> tuple[str, str, str] | None:
    """Return (scientific_name, species_id, genus) at species level, or None.

    Drops cultivar names in quotes, parentheticals, and anything after the
    epithet (``f.``, ``var.``, ``subsp.``).  Hybrids keep their ``x``
    (``Platanus x acerifolia``).  A bare genus or ``Genus spp.`` becomes
    ``Genus spp.`` / ``<genus>-spp``.
    """
    text = str(raw or "").strip()
    if text.lower() in UNKNOWN_NAMES:
        return None
    text = _CULTIVAR.sub("", _PARENTHETICAL.sub("", text)).strip()
    tokens = [token.strip(",;:") for token in text.replace("×", "x").split()]
    tokens = [token for token in tokens if token]
    if not tokens:
        return None
    genus = tokens[0].capitalize()
    rest = [token.lower() for token in tokens[1:]]
    if rest[:1] == ["x"]:
        epithet = ["x", rest[1]] if len(rest) > 1 and rest[1] not in {"spp.", "sp."} else ["x"]
    elif not rest or rest[0] in {"spp.", "sp.", "spp", "sp"}:
        epithet = []
    else:
        epithet = [rest[0]]
    scientific = " ".join([genus, *epithet]) if epithet else f"{genus} spp."
    species_id = "-".join([genus.lower(), *epithet]) if epithet else f"{genus.lower()}-spp"
    return scientific, species_id, genus


def _mode(values: pd.Series) -> object:
    values = values.dropna()
    values = values[values.astype(str).str.strip() != ""]
    if values.empty:
        return ""
    return values.value_counts().index[0]


def build_species_table(trees: pd.DataFrame, legacy_taxonomy: list[dict]) -> pd.DataFrame:
    """One row per ``species_id`` from the per-tree name columns.

    ``trees`` needs ``species_id``, ``_scientific``, ``_genus``, ``_common``,
    ``_common_preferred`` (True when the name came from a row without a
    cultivar), ``_family``, ``_functional_type``, ``_mature_size``,
    ``_native``, ``_edible``, ``source`` and ``dbh_in``.  Attributes take the
    most frequent non-blank value; family and edibility fall back to the
    2010-2016 layer, by species then by genus.
    """
    named = trees[trees["species_id"] != ""]
    grouped = named.groupby("species_id", sort=True)

    def common_name(group: pd.DataFrame) -> object:
        preferred = group.loc[group["_common_preferred"], "_common"]
        return _mode(preferred) or _mode(group["_common"])

    species = pd.DataFrame({
        "scientific_name": grouped["_scientific"].agg(_mode),
        "genus": grouped["_genus"].agg(_mode),
        "common_name": grouped[["_common", "_common_preferred"]].apply(common_name),
        "family": grouped["_family"].agg(_mode),
        "functional_type": grouped["_functional_type"].agg(_mode),
        "mature_size": grouped["_mature_size"].agg(_mode),
        "native": grouped["_native"].agg(_mode),
        "edible": grouped["_edible"].agg(_mode),
        "tree_count": grouped.size(),
        "street_tree_count": grouped["source"].agg(lambda s: int((s == "street").sum())),
        "park_tree_count": grouped["source"].agg(lambda s: int((s == "park").sum())),
        "mean_dbh_in": grouped["dbh_in"].mean().round(1),
    }).reset_index()

    legacy_family_by_genus: dict[str, str] = {}
    legacy_by_species: dict[str, dict] = {}
    for row in legacy_taxonomy:
        parsed = parse_scientific(row.get("Scientific"))
        if not parsed:
            continue
        _, species_id, genus = parsed
        if row.get("Family"):
            legacy_family_by_genus.setdefault(genus, row["Family"])
        legacy_by_species.setdefault(species_id, row)

    # Family is a property of the genus, so a genus seen anywhere fills it.
    family_by_genus = (
        species[species["family"] != ""].groupby("genus")["family"].agg(_mode).to_dict()
    )
    for genus, family in (*legacy_family_by_genus.items(), *GENUS_FAMILY_SUPPLEMENT.items()):
        family_by_genus.setdefault(genus, family)
    species["family"] = [
        family or family_by_genus.get(genus, "")
        for family, genus in zip(species["family"], species["genus"])
    ]

    def legacy_value(species_id: str, field: str) -> str:
        row = legacy_by_species.get(species_id) or {}
        return str(row.get(field) or "")

    species["edible"] = [
        edible or EDIBLE_VALUES.get(legacy_value(species_id, "Edible").lower(), "")
        for edible, species_id in zip(species["edible"], species["species_id"])
    ]
    species["functional_type"] = [
        value or FUNCTIONAL_TYPE_CODES.get(legacy_value(species_id, "FunctionalType"), "")
        for value, species_id in zip(species["functional_type"], species["species_id"])
    ]
    species["mature_size"] = [
        value or MATURE_SIZE_CODES.get(legacy_value(species_id, "Size"), "")
        for value, species_id in zip(species["mature_size"], species["species_id"])
    ]
    return species.sort_values(["tree_count", "species_id"], ascending=[False, True]).reset_index(drop=True)
