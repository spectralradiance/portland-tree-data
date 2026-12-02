import { useEffect, useRef, useState } from 'react';
import { useMap, useMapEvent } from 'react-leaflet';
import L from 'leaflet';

// Heritage trees: few (under 400) and notable, so they draw at every zoom as
// ink rings, distinct from the colored inventory dots without spending a hue.
export function HeritageLayer({ rows, selectedId, onSelect }) {
  const map = useMap();
  // Smaller rings citywide so they don't hide the choropleth.
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvent('zoomend', () => setZoom(map.getZoom()));
  const baseRadius = zoom >= 14 ? 5.5 : zoom >= 12 ? 4 : 3;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    const pane = map.getPane('heritagePane') || map.createPane('heritagePane');
    pane.style.zIndex = '450';
    // SVG, not canvas: a canvas spans the map and would swallow clicks meant
    // for the neighborhood polygons below it.
    const renderer = L.svg({ pane });
    const group = L.layerGroup();
    for (const row of rows) {
      if (row.latitude === null || row.longitude === null) continue;
      const selected = selectedId !== null && row.heritage_id === selectedId;
      L.circleMarker([row.latitude, row.longitude], {
        pane, renderer, radius: selected ? baseRadius + 3 : baseRadius,
        color: '#191919', weight: selected ? 3 : baseRadius > 3 ? 2 : 1.5, fillColor: '#ffffff', fillOpacity: 1,
      })
        .bindTooltip(`<strong>Heritage tree</strong><br>${row.common_name || row.scientific_name}`, { direction: 'top', offset: [0, -6] })
        .on('click', event => {
          L.DomEvent.stopPropagation(event);
          onSelectRef.current(row.heritage_id);
        })
        .addTo(group);
    }
    group.addTo(map);
    return () => {
      map.removeLayer(group);
      map.removeLayer(renderer);
    };
  }, [map, rows, selectedId, baseRadius]);
  return null;
}
