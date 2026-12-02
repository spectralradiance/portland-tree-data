import { useEffect, useRef } from 'react';
import { COLOR_MODES, CONDITIONS, NEIGHBORHOOD_METRICS, NO_DATA, SEQUENTIAL, SOURCES, TREE_MIN_ZOOM } from '../constants';
import { formatInteger, formatValue } from '../utils';
import { Legend } from './Legend';
import { HeritageCard, NeighborhoodCard, TreeCard } from './SelectionCard';
import { SpeciesPicker } from './SpeciesPicker';

function Section({ title, children }) {
  return (
    <section className="space-y-3 rounded-box border border-base-300 bg-base-100 p-4">
      <h2 className="text-sm font-bold">{title}</h2>
      {children}
    </section>
  );
}

function choroplethItems(metric, breaks) {
  const items = breaks.map((upper, index) => {
    const lower = index === 0 ? null : breaks[index - 1];
    const label = lower === null
      ? `≤ ${formatValue(upper, metric.format)}`
      : `${formatValue(lower, metric.format)} – ${formatValue(upper, metric.format)}`;
    return { label, color: SEQUENTIAL[index] };
  });
  return [...items, { label: 'No trees', color: NO_DATA }];
}

export function Sidebar({
  data, metric, onMetric, breaks, filters, onFilters, visibleCount, colorMode, onColorMode,
  showHeritage, onShowHeritage, selection, onSelect, onZoomToNeighborhood, zoom, onZoomIn,
}) {
  const { species, trees, statistics, neighborhoods, heritage, treesLoaded } = data;
  const asideRef = useRef(null);
  // A new selection opens its card at the top of the sidebar.
  useEffect(() => {
    if (selection) asideRef.current?.scrollTo({ top: 0 });
  }, [selection]);
  const total = statistics?.totals.tree_count ?? 0;
  const selectedNeighborhood = selection?.type === 'neighborhood'
    ? neighborhoods.find(row => row.neighborhood_id === selection.id) : null;
  const selectedHeritage = selection?.type === 'heritage'
    ? heritage.find(row => row.heritage_id === selection.id) : null;

  const toggleCondition = index => {
    const conditions = new Set(filters.conditions);
    if (conditions.has(index)) conditions.delete(index); else conditions.add(index);
    onFilters({ ...filters, conditions });
  };

  return (
    <aside ref={asideRef} className="flex h-full w-[23rem] shrink-0 flex-col gap-3 overflow-y-auto border-r border-base-300 bg-base-200 p-3">
      {!trees && (
        <div className="rounded-box border border-base-300 bg-base-100 p-3 text-sm">
          Loading trees… {formatInteger(treesLoaded)} of {formatInteger(total)}
          <progress className="progress progress-primary mt-2 w-full" value={treesLoaded} max={total || 1} />
        </div>
      )}

      {selection?.type === 'tree' && trees && (
        <TreeCard data={data} index={selection.id} onClose={() => onSelect(null)}
          onSelectNeighborhood={id => onSelect({ type: 'neighborhood', id })} />
      )}
      {selectedNeighborhood && (
        <NeighborhoodCard data={data} row={selectedNeighborhood} onClose={() => onSelect(null)}
          onZoom={() => onZoomToNeighborhood(selectedNeighborhood.neighborhood_id)} />
      )}
      {selectedHeritage && <HeritageCard row={selectedHeritage} onClose={() => onSelect(null)} />}

      <Section title="Neighborhoods">
        <select className="select select-sm w-full" value={metric.key} onChange={event => onMetric(event.target.value)}
          aria-label="Neighborhood metric">
          {NEIGHBORHOOD_METRICS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
        {metric.note && <p className="text-xs text-base-content/60">{metric.note}</p>}
        <Legend items={choroplethItems(metric, breaks)} />
        <p className="text-xs text-base-content/50">Quantile classes across {neighborhoods?.length ?? 0} neighborhoods.</p>
      </Section>

      <Section title="Trees">
        {zoom < TREE_MIN_ZOOM && (
          <div className="flex items-center justify-between gap-2 rounded-box bg-base-200 px-3 py-2 text-xs">
            <span>Zoom in to see individual trees.</span>
            <button type="button" className="btn btn-xs" onClick={onZoomIn}>Zoom in</button>
          </div>
        )}
        <div className="space-y-1">
          <div className="text-xs font-semibold text-base-content/60">Species</div>
          {species && <SpeciesPicker species={species} selected={filters.species} onChange={value => onFilters({ ...filters, species: value })} />}
        </div>
        <div className="space-y-1">
          <div className="text-xs font-semibold text-base-content/60">Inventory</div>
          <div className="join w-full">
            {SOURCES.map(source => (
              <button key={source.value} type="button"
                className={`btn join-item btn-sm flex-1 ${filters.source === source.value ? 'btn-active btn-neutral' : ''}`}
                onClick={() => onFilters({ ...filters, source: source.value })}>
                {source.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs font-semibold text-base-content/60">Condition</div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {[...CONDITIONS, 'Not rated'].map((condition, index) => (
              <label key={condition} className="flex cursor-pointer items-center gap-1.5 text-sm">
                <input type="checkbox" className="checkbox checkbox-xs" checked={filters.conditions.has(index)}
                  onChange={() => toggleCondition(index)} />
                {condition}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-base-content/60">Color trees by</span>
            <select className="select select-xs w-40" value={colorMode} onChange={event => onColorMode(event.target.value)}
              aria-label="Color trees by">
              {Object.entries(COLOR_MODES).map(([key, mode]) => <option key={key} value={key}>{mode.label}</option>)}
            </select>
          </div>
          <Legend items={COLOR_MODES[colorMode].categories} />
        </div>
        {trees && (
          <p className="tabular text-xs text-base-content/60">
            {formatInteger(visibleCount)} of {formatInteger(trees.count)} trees match
          </p>
        )}
      </Section>

      <Section title="Heritage trees">
        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-white" style={{ boxShadow: 'inset 0 0 0 2px #191919' }} />
            Show {formatInteger(heritage?.length ?? 0)} Heritage and Merit trees
          </span>
          <input type="checkbox" className="toggle toggle-sm" checked={showHeritage} onChange={event => onShowHeritage(event.target.checked)} />
        </label>
      </Section>

      <p className="px-1 pb-2 text-xs text-base-content/50">
        Data: City of Portland Urban Forestry street tree inventory (2022–2024), Parks tree inventory, Heritage Trees,
        neighborhood boundaries.
      </p>
    </aside>
  );
}
