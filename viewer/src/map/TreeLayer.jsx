import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { COLOR_MODES, TREE_MIN_ZOOM } from '../constants';
import { colorCategory, mercatorX, mercatorY, treesInBox } from '../data/treeStore';

const TILE = 256;

function radiusAt(zoom) {
  return Math.max(3.5, Math.min(7, zoom - 11));
}

// Trees drawn into canvas tiles straight from the grid index: one tile reads
// only the trees in its cells, so pan and zoom cost the same whether 1k or
// 278k trees are loaded.  Leaflet markers would need one object per tree.
const TreeGridLayer = L.GridLayer.extend({
  initialize(options) {
    L.GridLayer.prototype.initialize.call(this, { ...options, minZoom: TREE_MIN_ZOOM, maxZoom: 22, updateWhenZooming: false });
    this._view = options.view;
  },

  setView(view) {
    this._view = view;
    this.redraw();
  },

  createTile(coords) {
    const tile = document.createElement('canvas');
    const ratio = window.devicePixelRatio || 1;
    tile.width = TILE * ratio;
    tile.height = TILE * ratio;
    const { store, visible, colors, mode, speciesCategories } = this._view;
    if (!store) return tile;

    const context = tile.getContext('2d');
    context.scale(ratio, ratio);
    const worldSize = TILE * 2 ** coords.z;
    const radius = radiusAt(coords.z);
    const pad = radius + 1;
    const originX = coords.x * TILE;
    const originY = coords.y * TILE;

    // Bucket by color so each color is one path and one fill.
    const paths = colors.map(() => new Path2D());
    for (const index of treesInBox(
      store,
      (originX - pad) / worldSize, (originY - pad) / worldSize,
      (originX + TILE + pad) / worldSize, (originY + TILE + pad) / worldSize,
    )) {
      if (!visible[index]) continue;
      const px = store.x[index] * worldSize - originX;
      const py = store.y[index] * worldSize - originY;
      if (px < -pad || py < -pad || px > TILE + pad || py > TILE + pad) continue;
      const path = paths[colorCategory(mode, store, speciesCategories, index)];
      path.moveTo(px + radius, py);
      path.arc(px, py, radius, 0, Math.PI * 2);
    }
    // A surface ring keeps overlapping canopies legible.
    context.lineWidth = radius > 3 ? 1.5 : 1;
    context.strokeStyle = 'rgba(255,255,255,0.9)';
    paths.forEach((path, category) => {
      context.fillStyle = colors[category];
      context.fill(path);
      context.stroke(path);
    });
    return tile;
  },
});

// Nearest visible tree within a few pixels of a map click, or -1.
export function hitTestTree(map, latlng, view) {
  const { store, visible } = view;
  if (!store || map.getZoom() < TREE_MIN_ZOOM) return -1;
  const worldSize = TILE * 2 ** map.getZoom();
  const x = mercatorX(latlng.lng);
  const y = mercatorY(latlng.lat);
  const tolerance = (radiusAt(map.getZoom()) + 4) / worldSize;
  let best = -1;
  let bestDistance = Infinity;
  for (const index of treesInBox(store, x - tolerance, y - tolerance, x + tolerance, y + tolerance)) {
    if (!visible[index]) continue;
    const distance = Math.hypot(store.x[index] - x, store.y[index] - y);
    if (distance <= tolerance && distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

export function TreeLayer({ store, visible, mode, speciesCategories, selectedTree }) {
  const map = useMap();
  const layerRef = useRef(null);
  const view = { store, visible, mode, speciesCategories, colors: COLOR_MODES[mode].categories.map(c => c.color) };

  useEffect(() => {
    const pane = map.getPane('treePane') || map.createPane('treePane');
    pane.style.zIndex = '430';
    pane.style.pointerEvents = 'none';
    const layer = new TreeGridLayer({ pane, view });
    layer.addTo(map);
    layerRef.current = layer;
    return () => {
      map.removeLayer(layer);
      layerRef.current = null;
    };
  }, [map]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    layerRef.current?.setView(view);
  }, [store, visible, mode, speciesCategories]); // eslint-disable-line react-hooks/exhaustive-deps

  // The selected tree gets its own ring above the canvas.
  useEffect(() => {
    if (selectedTree < 0 || !store) return undefined;
    const ring = L.circleMarker([store.lat[selectedTree], store.lon[selectedTree]], {
      radius: 9, color: '#191919', weight: 2.5, fill: false, interactive: false, pane: 'treePane',
    }).addTo(map);
    return () => { map.removeLayer(ring); };
  }, [map, store, selectedTree]);

  return null;
}
