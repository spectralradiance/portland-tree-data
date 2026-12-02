import { CONDITIONS, NEIGHBORHOOD_METRICS } from '../constants';
import { formatValue, speciesLabel } from '../utils';

function present(value) {
  return value !== null && value !== undefined && value !== '' && value !== '—';
}

function Rows({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {rows.filter(([, value]) => present(value)).map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-base-content/60">{label}</dt>
          <dd className="tabular text-right font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Card({ eyebrow, title, subtitle, onClose, actions, children }) {
  return (
    <section className="card card-border bg-base-100">
      <div className="card-body gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-base-content/50">{eyebrow}</div>
            <h2 className="text-lg font-bold leading-tight">{title}</h2>
            {subtitle && <div className="text-sm italic text-base-content/60">{subtitle}</div>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        {children}
        {actions}
      </div>
    </section>
  );
}

function withUnit(value, format, unit) {
  return Number.isFinite(value) ? `${formatValue(value, format)} ${unit}` : null;
}

// City addresses are upper case; title-case them but keep NE/SW prefixes.
function tidyAddress(address) {
  if (!address) return null;
  return address.toLowerCase()
    .replace(/\b\w/g, letter => letter.toUpperCase())
    .replace(/\b(Ne|Nw|Se|Sw|N|S|E|W)\b/g, prefix => prefix.toUpperCase());
}

export function TreeCard({ data, index, onClose, onSelectNeighborhood }) {
  const { trees, species, neighborhoods } = data;
  const row = trees.species[index] >= 0 ? species[trees.species[index]] : null;
  const neighborhood = neighborhoods.find(n => n.neighborhood_id === trees.neighborhood[index]);
  const park = trees.source[index] === 1;
  return (
    <Card
      eyebrow={park ? 'Park tree' : 'Street tree'}
      title={row ? speciesLabel(row) : 'Unknown species'}
      subtitle={row ? `${row.scientific_name}${row.family ? ` · ${row.family}` : ''}` : null}
      onClose={onClose}
      actions={neighborhood && (
        <button type="button" className="btn btn-sm btn-outline" onClick={() => onSelectNeighborhood(neighborhood.neighborhood_id)}>
          {neighborhood.name} neighborhood
        </button>
      )}
    >
      <Rows rows={[
        ['Trunk diameter', withUnit(trees.dbh[index], 'decimal1', 'in')],
        ['Condition', CONDITIONS[trees.condition[index]]],
        ['Height', withUnit(trees.height[index], 'integer', 'ft')],
        ['Crown width', withUnit(trees.crown[index], 'decimal1', 'ft')],
        ['Carbon stored', withUnit(trees.carbon[index], 'integer', 'lb')],
        ['Annual benefits', Number.isFinite(trees.benefits[index]) ? `$${trees.benefits[index].toFixed(2)}` : null],
        ['Address', tidyAddress(trees.address[index])],
        ['Planting site', trees.siteType[index]],
        ['Site width', withUnit(trees.siteWidth[index], 'decimal1', 'ft')],
        ['Overhead wires', trees.wires[index]],
        ['Native', row?.native],
        ['Edible', row?.edible],
        ['Mature size', row?.mature_size],
        ['Inventoried', trees.date[index]],
        ['Tree ID', trees.id[index]],
      ]} />
    </Card>
  );
}

export function HeritageCard({ row, onClose }) {
  return (
    <Card eyebrow={`${row.status} tree`} title={row.common_name || row.scientific_name} subtitle={row.scientific_name} onClose={onClose}>
      {row.tree_fact && <p className="text-sm text-base-content/80">{row.tree_fact}</p>}
      <Rows rows={[
        ['Height', withUnit(row.height_ft, 'integer', 'ft')],
        ['Spread', withUnit(row.spread_ft, 'integer', 'ft')],
        ['Trunk diameter', withUnit(row.dbh_in, 'decimal1', 'in')],
        ['Designated', row.year_designated],
        ['Ownership', row.ownership],
        ['Address', row.address],
        ['Heritage tree number', row.tree_number],
      ]} />
    </Card>
  );
}

export function NeighborhoodCard({ data, row, onClose, onZoom }) {
  const top = data.species.find(s => s.species_id === row.top_species_id);
  const format = key => NEIGHBORHOOD_METRICS.find(m => m.key === key)?.format ?? 'percent';
  const value = key => formatValue(row[key], format(key));
  return (
    <Card
      eyebrow={`Neighborhood${row.shared === 'True' ? ' (shared area)' : ''}`}
      title={row.name}
      onClose={onClose}
      actions={<button type="button" className="btn btn-sm btn-outline" onClick={onZoom}>Zoom to trees</button>}
    >
      <div className="flex flex-wrap gap-2">
        <span className={`badge ${row.meets_10_20_30 ? 'badge-success' : 'badge-ghost'}`}>
          {row.meets_10_20_30 ? '✓ Meets 10-20-30' : '✗ Misses 10-20-30'}
        </span>
        <span className="badge badge-ghost">{formatValue(row.area_km2, 'decimal1')} km²</span>
      </div>
      <Rows rows={[
        ['Street trees', formatValue(row.street_tree_count, 'integer')],
        ['Park trees', formatValue(row.park_tree_count, 'integer')],
        ['Street trees per km²', value('street_trees_per_km2')],
        ['Species', value('species_count')],
        ['Diversity (H′)', value('shannon_diversity')],
        ['Most common species', top ? `${speciesLabel(top)} · ${formatValue(row.top_species_share, 'percent')}` : null],
        ['Most common genus', row.top_genus ? `${row.top_genus} · ${formatValue(row.top_genus_share, 'percent')}` : null],
        ['Most common family', row.top_family ? `${row.top_family} · ${formatValue(row.top_family_share, 'percent')}` : null],
        ['Native share', value('native_share')],
        ['Mean trunk diameter', row.mean_dbh_in !== null ? `${value('mean_dbh_in')} in` : null],
        ['Large trees (24 in+)', value('large_tree_count')],
        ['Poor or dead', value('poor_or_dead_share')],
        ['Heritage trees', formatValue(row.heritage_tree_count, 'integer')],
      ]} />
    </Card>
  );
}
