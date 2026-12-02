// Colors are assigned by the job they do (dataviz reference palette):
// sequential blue for neighborhood magnitudes, the first three categorical
// slots for tree identity (the most a map's all-pairs comparison allows),
// and the status palette for tree condition, which is a state.

export const INK = { primary: '#191919', secondary: '#666666', grid: '#e7e7e7', baseline: '#c2c2c2' };
export const NO_DATA = '#d6d6d6';

// Sequential ramp steps 150 -> 650, one per quantile class.
export const SEQUENTIAL = ['#b6d5f8', '#84b9f3', '#519ced', '#2370cd', '#0f4a96'];

export const CATEGORICAL = ['#257de0', '#f47230', '#00b894'];
export const STATUS = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d' };

// Individual trees draw from this zoom in; below it the map shows neighborhoods.
export const TREE_MIN_ZOOM = 15;
export const PORTLAND_VIEW = { center: [45.535, -122.65], zoom: 11 };

export const SOURCES = [
  { value: 'all', label: 'All' },
  { value: 'street', label: 'Street' },
  { value: 'park', label: 'Park' },
];

export const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Poor', 'Dead'];

// Each mode maps a tree to a category index; the last category is "unknown".
export const COLOR_MODES = {
  leaf: {
    label: 'Leaf type',
    categories: [
      { label: 'Broadleaf deciduous', color: CATEGORICAL[0] },
      { label: 'Conifer', color: CATEGORICAL[1] },
      { label: 'Broadleaf evergreen', color: CATEGORICAL[2] },
      { label: 'Unknown', color: NO_DATA },
    ],
  },
  native: {
    label: 'Native to Oregon',
    categories: [
      { label: 'Native', color: CATEGORICAL[0] },
      { label: 'Not native', color: CATEGORICAL[1] },
      { label: 'Not classified', color: NO_DATA },
    ],
  },
  condition: {
    label: 'Condition',
    categories: [
      { label: 'Good or excellent', color: STATUS.good },
      { label: 'Fair', color: STATUS.warning },
      { label: 'Poor', color: STATUS.serious },
      { label: 'Dead', color: STATUS.critical },
      { label: 'Not rated', color: NO_DATA },
    ],
  },
};

// Neighborhood choropleth metrics, all read from neighborhoods.csv.
export const NEIGHBORHOOD_METRICS = [
  { key: 'street_trees_per_km2', label: 'Street trees per km²', format: 'integer',
    note: 'Street trees only; parks and natural areas are inventoried separately.' },
  { key: 'species_count', label: 'Species', format: 'integer' },
  { key: 'shannon_diversity', label: 'Species diversity (Shannon H′)', format: 'decimal2',
    note: 'Higher means trees are spread across more species more evenly.' },
  { key: 'top_genus_share', label: 'Most common genus share', format: 'percent',
    note: 'Urban foresters aim for no genus above 20% (the 10-20-30 rule).' },
  { key: 'native_share', label: 'Native species share', format: 'percent',
    note: 'Among trees whose species the City classifies as native or not.' },
  { key: 'mean_dbh_in', label: 'Mean trunk diameter (in)', format: 'decimal1' },
  { key: 'large_tree_count', label: 'Large trees (24 in+)', format: 'integer' },
  { key: 'poor_or_dead_share', label: 'Poor or dead share', format: 'percent' },
  { key: 'tree_count', label: 'Inventoried trees', format: 'integer' },
];
