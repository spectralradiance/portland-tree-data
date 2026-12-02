import { MapContainer, Pane, TileLayer, useMapEvent, useMap } from 'react-leaflet';
import { PORTLAND_VIEW } from '../constants';
import { HeritageLayer } from '../map/HeritageLayer';
import { NeighborhoodLayer } from '../map/NeighborhoodLayer';
import { TreeLayer, hitTestTree } from '../map/TreeLayer';

// CARTO raster tiles need a key (CARTO_API_KEY in the repo .env, as in the
// CAFO viewer).  Without one the map uses Esri's light gray canvas, with its
// label layer drawn above the choropleth so street names stay readable.
const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';

function Basemap() {
  if (cartoApiKey) {
    return (
      <TileLayer maxZoom={20} attribution='&copy; OpenStreetMap contributors &copy; CARTO'
        url={`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`} />
    );
  }
  return (
    <>
      <TileLayer maxZoom={20} maxNativeZoom={16} attribution='Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
        url={`${ESRI}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`} />
      <Pane name="labelPane" style={{ zIndex: 420, pointerEvents: 'none' }}>
        <TileLayer maxZoom={20} maxNativeZoom={16} url={`${ESRI}/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`} />
      </Pane>
    </>
  );
}

function ClickRouter({ onMapClick }) {
  useMapEvent('click', event => onMapClick(event.latlng, null));
  return null;
}

function ZoomWatcher({ onZoom }) {
  const map = useMap();
  useMapEvent('zoomend', () => onZoom(map.getZoom()));
  return null;
}

function MapHandle({ mapRef }) {
  mapRef.current = useMap();
  return null;
}

export function MapView({
  data, metric, breaks, neighborhoodRowsById, visible, colorMode, showHeritage,
  selection, onSelect, onZoom, mapRef,
}) {
  const { trees, neighborhoodShapes, heritage, speciesCategories } = data;

  // A click selects the tree under the cursor when trees are drawn, else the
  // neighborhood it lands in.
  const handleMapClick = (latlng, neighborhoodId) => {
    const map = mapRef.current;
    const tree = map ? hitTestTree(map, latlng, { store: trees, visible }) : -1;
    if (tree >= 0) onSelect({ type: 'tree', id: tree });
    else if (neighborhoodId !== null) onSelect({ type: 'neighborhood', id: neighborhoodId });
    else onSelect(null);
  };

  return (
    <MapContainer center={PORTLAND_VIEW.center} zoom={PORTLAND_VIEW.zoom} minZoom={10} maxZoom={20} className="h-full w-full">
      <Basemap />
      <MapHandle mapRef={mapRef} />
      <ZoomWatcher onZoom={onZoom} />
      <ClickRouter onMapClick={handleMapClick} />
      {neighborhoodShapes && (
        <NeighborhoodLayer
          shapes={neighborhoodShapes} rowsById={neighborhoodRowsById} metric={metric} breaks={breaks}
          selectedId={selection?.type === 'neighborhood' ? selection.id : null}
          onClick={handleMapClick}
        />
      )}
      {trees && (
        <TreeLayer store={trees} visible={visible} mode={colorMode} speciesCategories={speciesCategories}
          selectedTree={selection?.type === 'tree' ? selection.id : -1} />
      )}
      {showHeritage && heritage && (
        <HeritageLayer rows={heritage} selectedId={selection?.type === 'heritage' ? selection.id : null}
          onSelect={id => onSelect({ type: 'heritage', id })} />
      )}
    </MapContainer>
  );
}
