import { useEffect, useRef, useState } from 'react';
import { useMap, useMapEvent } from 'react-leaflet';
import L from 'leaflet';
import { INK, NO_DATA, SEQUENTIAL, TREE_MIN_ZOOM } from '../constants';
import { classIndex, formatValue } from '../utils';

// Neighborhood choropleth.  Metrics come from neighborhoods.csv joined on
// neighborhood_id; the GeoJSON carries only shapes and keys.  Once trees
// draw (TREE_MIN_ZOOM) the fill fades so the dots read on top of it.
export function NeighborhoodLayer({ shapes, rowsById, metric, breaks, selectedId, onClick }) {
  const map = useMap();
  const layerRef = useRef(null);
  // Handlers change every render; the layer is built once per shape set.
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvent('zoomend', () => setZoom(map.getZoom()));
  const faded = zoom >= TREE_MIN_ZOOM;

  useEffect(() => {
    const pane = map.getPane('neighborhoodPane') || map.createPane('neighborhoodPane');
    pane.style.zIndex = '410';
    const renderer = L.svg({ pane });
    const layer = L.geoJSON(shapes, {
      pane,
      renderer,
      onEachFeature(feature, featureLayer) {
        featureLayer.on('click', event => {
          L.DomEvent.stopPropagation(event);
          onClickRef.current(event.latlng, feature.properties.neighborhood_id);
        });
        featureLayer.on('mouseover', () => featureLayer.setStyle({ weight: 2.5, color: INK.primary }));
        featureLayer.on('mouseout', () => layer.resetStyle(featureLayer));
      },
    }).addTo(map);
    layerRef.current = layer;
    return () => {
      map.removeLayer(layer);
      map.removeLayer(renderer);
      layerRef.current = null;
    };
  }, [map, shapes]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.options.style = feature => {
      const id = feature.properties.neighborhood_id;
      const value = rowsById.get(id)?.[metric.key] ?? null;
      const classIdx = classIndex(value, breaks);
      const selected = id === selectedId;
      return {
        fillColor: classIdx < 0 ? NO_DATA : SEQUENTIAL[classIdx],
        fillOpacity: faded ? 0.12 : 0.78,
        color: selected ? INK.primary : faded ? '#5b6b7a' : '#ffffff',
        weight: selected ? 3 : faded ? 1.2 : 1,
      };
    };
    layer.eachLayer(featureLayer => {
      layer.resetStyle(featureLayer);
      const id = featureLayer.feature.properties.neighborhood_id;
      const row = rowsById.get(id);
      featureLayer.unbindTooltip();
      featureLayer.bindTooltip(
        `<strong>${row?.name ?? featureLayer.feature.properties.name}</strong><br>${metric.label}: ${formatValue(row?.[metric.key] ?? null, metric.format)}`,
        { sticky: true, className: 'neighborhood-tooltip', direction: 'top', offset: [0, -8] },
      );
      if (id === selectedId) featureLayer.bringToFront();
    });
  }, [rowsById, metric, breaks, selectedId, faded, shapes]);

  return null;
}
