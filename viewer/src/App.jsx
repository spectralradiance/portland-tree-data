import { useCallback, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { CONDITIONS, NEIGHBORHOOD_METRICS, PORTLAND_VIEW, SEQUENTIAL, TREE_MIN_ZOOM } from './constants';
import { useTreeData } from './hooks/useTreeData';
import { MapView } from './components/MapView';
import { Sidebar } from './components/Sidebar';
import { StatsPage } from './components/StatsPage';
import { quantileBreaks } from './utils';

const ALL_CONDITIONS = new Set(CONDITIONS.map((_, index) => index).concat(CONDITIONS.length));

// Which trees pass the sidebar filters, as one byte per tree for the canvas
// layer and hit-test to read without allocating.
function visibleMask(trees, filters) {
  if (!trees) return null;
  const mask = new Uint8Array(trees.count);
  const source = filters.source === 'street' ? 0 : filters.source === 'park' ? 1 : -1;
  let count = 0;
  for (let index = 0; index < trees.count; index += 1) {
    if (filters.species >= 0 && trees.species[index] !== filters.species) continue;
    if (source >= 0 && trees.source[index] !== source) continue;
    if (!filters.conditions.has(trees.condition[index])) continue;
    mask[index] = 1;
    count += 1;
  }
  mask.count = count;
  return mask;
}

export default function App() {
  const data = useTreeData();
  const mapRef = useRef(null);
  const [tab, setTab] = useState('map');
  const [metricKey, setMetricKey] = useState(NEIGHBORHOOD_METRICS[0].key);
  const [filters, setFilters] = useState({ species: -1, source: 'all', conditions: ALL_CONDITIONS });
  const [colorMode, setColorMode] = useState('leaf');
  const [showHeritage, setShowHeritage] = useState(true);
  const [selection, setSelection] = useState(null);
  const [zoom, setZoom] = useState(PORTLAND_VIEW.zoom);

  const metric = NEIGHBORHOOD_METRICS.find(item => item.key === metricKey);
  const neighborhoodRowsById = useMemo(
    () => new Map((data.neighborhoods || []).map(row => [row.neighborhood_id, row])),
    [data.neighborhoods],
  );
  // Neighborhoods without trees (rivers, industrial land) stay "no data"
  // instead of pulling the lowest class toward zero.
  const breaks = useMemo(() => quantileBreaks(
    (data.neighborhoods || []).filter(row => row.tree_count > 0).map(row => row[metricKey]),
    SEQUENTIAL.length,
  ), [data.neighborhoods, metricKey]);
  const visible = useMemo(() => visibleMask(data.trees, filters), [data.trees, filters]);

  const zoomToNeighborhood = useCallback(id => {
    const feature = data.neighborhoodShapes?.features.find(item => item.properties.neighborhood_id === id);
    if (!feature || !mapRef.current) return;
    setTab('map');
    const bounds = L.geoJSON(feature).getBounds();
    const map = mapRef.current;
    map.fitBounds(bounds, { padding: [24, 24] });
    if (map.getZoom() < TREE_MIN_ZOOM) map.setView(bounds.getCenter(), TREE_MIN_ZOOM);
  }, [data.neighborhoodShapes]);

  const selectNeighborhoodFromStats = useCallback(id => {
    setSelection({ type: 'neighborhood', id });
    setTab('map');
    const feature = data.neighborhoodShapes?.features.find(item => item.properties.neighborhood_id === id);
    // The map stays mounted while the stats tab shows, so it can fit now.
    if (feature && mapRef.current) {
      setTimeout(() => {
        mapRef.current.invalidateSize();
        mapRef.current.fitBounds(L.geoJSON(feature).getBounds(), { padding: [24, 24] });
      }, 0);
    }
  }, [data.neighborhoodShapes]);

  return (
    <div className="flex h-full flex-col">
      <header className="navbar min-h-0 gap-4 bg-[#1d3a2c] px-4 py-2 text-white">
        <div className="flex-1">
          <h1 className="text-lg font-bold">Portland Trees</h1>
          <span className="ml-3 hidden text-sm text-white/70 md:inline">
            Street, park and heritage trees from City of Portland open data
          </span>
        </div>
        <div role="tablist" className="tabs tabs-box tabs-sm bg-white/10">
          {['map', 'stats'].map(item => (
            <button key={item} type="button" role="tab"
              className={`tab ${tab === item ? 'tab-active text-base-content' : 'text-white'}`}
              aria-selected={tab === item} onClick={() => setTab(item)}>
              {item === 'map' ? 'Map' : 'Statistics'}
            </button>
          ))}
        </div>
      </header>

      {data.error && (
        <div role="alert" className="alert alert-error rounded-none">
          Could not load pipeline output: {data.error}
        </div>
      )}

      <main className="relative flex min-h-0 flex-1">
        <div className={`flex min-h-0 flex-1 ${tab === 'map' ? '' : 'invisible absolute inset-0'}`}>
          {/* The column holds its width while data loads so the map never resizes under Leaflet. */}
          {!data.statistics && <aside className="h-full w-[23rem] shrink-0 border-r border-base-300 bg-base-200" />}
          {data.statistics && (
            <Sidebar
              data={data} metric={metric} onMetric={setMetricKey} breaks={breaks}
              filters={filters} onFilters={setFilters} visibleCount={visible?.count ?? 0}
              colorMode={colorMode} onColorMode={setColorMode}
              showHeritage={showHeritage} onShowHeritage={setShowHeritage}
              selection={selection} onSelect={setSelection}
              onZoomToNeighborhood={zoomToNeighborhood}
              zoom={zoom} onZoomIn={() => mapRef.current?.setZoom(TREE_MIN_ZOOM)}
            />
          )}
          <div className="min-w-0 flex-1">
            <MapView
              data={data} metric={metric} breaks={breaks} neighborhoodRowsById={neighborhoodRowsById}
              visible={visible} colorMode={colorMode} showHeritage={showHeritage}
              selection={selection} onSelect={setSelection} onZoom={setZoom} mapRef={mapRef}
            />
          </div>
        </div>
        {tab === 'stats' && (
          <div className="min-h-0 min-w-0 flex-1">
            <StatsPage data={data} onSelectNeighborhood={selectNeighborhoodFromStats} />
          </div>
        )}
      </main>
    </div>
  );
}
