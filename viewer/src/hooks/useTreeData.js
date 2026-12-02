import { useEffect, useState } from 'react';
import Papa from 'papaparse';
import { loadTreeStore, speciesColorCategories } from '../data/treeStore';
import { toNumber } from '../utils';

const DATA_BASE = import.meta.env.VITE_DATA_BASE_URL || '/data';

async function fetchText(file) {
  const response = await fetch(`${DATA_BASE}/${file}`);
  if (!response.ok) throw new Error(`${file}: ${response.status} ${await response.text()}`);
  return response.text();
}

async function fetchCsv(file, numericFields = []) {
  const { data } = Papa.parse(await fetchText(file), { header: true, skipEmptyLines: true });
  for (const row of data) {
    for (const field of numericFields) row[field] = toNumber(row[field]);
  }
  return data;
}

const NEIGHBORHOOD_NUMBERS = [
  'neighborhood_id', 'area_km2', 'tree_count', 'street_tree_count', 'park_tree_count',
  'street_trees_per_km2', 'species_count', 'shannon_diversity', 'top_species_share',
  'top_genus_share', 'top_family_share', 'native_share', 'mean_dbh_in', 'large_tree_count',
  'poor_or_dead_share', 'heritage_tree_count',
];

// Loads every pipeline output.  The small tables arrive first so the map and
// statistics render while trees.csv is still streaming.
export function useTreeData() {
  const [state, setState] = useState({
    statistics: null, species: null, speciesIndex: null, speciesCategories: null,
    neighborhoods: null, neighborhoodShapes: null, heritage: null,
    trees: null, treesLoaded: 0, error: null,
  });

  useEffect(() => {
    let cancelled = false;
    const update = patch => { if (!cancelled) setState(previous => ({ ...previous, ...patch })); };

    (async () => {
      const [statistics, species, neighborhoods, shapesText, heritage] = await Promise.all([
        fetchText('statistics.json').then(JSON.parse),
        fetchCsv('species.csv', ['tree_count', 'street_tree_count', 'park_tree_count', 'mean_dbh_in']),
        fetchCsv('neighborhoods.csv', NEIGHBORHOOD_NUMBERS),
        fetchText('neighborhoods.geojson'),
        fetchCsv('heritage_trees.csv', ['tree_number', 'height_ft', 'spread_ft', 'dbh_in', 'year_designated', 'neighborhood_id', 'latitude', 'longitude']),
      ]);
      const speciesIndex = new Map(species.map((row, index) => [row.species_id, index]));
      for (const row of neighborhoods) row.meets_10_20_30 = row.meets_10_20_30 === 'True';
      update({
        statistics, species, speciesIndex,
        speciesCategories: speciesColorCategories(species),
        neighborhoods,
        neighborhoodShapes: JSON.parse(shapesText),
        heritage: heritage.filter(row => row.status !== 'Removed'),
      });
      const trees = await loadTreeStore(`${DATA_BASE}/trees.csv`, speciesIndex, loaded => update({ treesLoaded: loaded }));
      update({ trees });
    })().catch(error => update({ error: error.message || String(error) }));

    return () => { cancelled = true; };
  }, []);

  return state;
}
