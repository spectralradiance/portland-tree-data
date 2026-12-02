import Papa from 'papaparse';
import { CONDITIONS } from '../constants';

// trees.csv holds ~278k rows.  Row objects for all of them would cost
// hundreds of MB, so the parser streams rows into one array per column and a
// grid index keyed by z14 web-mercator tile, which the canvas layer and the
// click hit-test both read.
export const INDEX_ZOOM = 14;
const INDEX_CELLS = 2 ** INDEX_ZOOM;

const UNRATED = CONDITIONS.length;

export function mercatorX(lon) {
  return (lon + 180) / 360;
}

export function mercatorY(lat) {
  const radians = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2;
}

export function cellKey(cellX, cellY) {
  return cellY * INDEX_CELLS + cellX;
}

function numberOrNaN(text) {
  if (text === '' || text === undefined) return NaN;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

// speciesIndex maps species_id -> position in the species array.
export function loadTreeStore(url, speciesIndex, onProgress) {
  const columns = {
    id: [], source: [], species: [], dbh: [], condition: [], neighborhood: [],
    lat: [], lon: [], address: [], siteType: [], siteWidth: [], wires: [],
    height: [], crown: [], carbon: [], benefits: [], date: [],
  };
  let header = null;
  const conditionIndex = new Map(CONDITIONS.map((condition, index) => [condition, index]));

  return new Promise((resolve, reject) => {
    Papa.parse(url, {
      download: true,
      skipEmptyLines: true,
      chunkSize: 2 * 1024 * 1024,
      chunk(results) {
        let rows = results.data;
        if (!header) {
          header = Object.fromEntries(rows[0].map((name, index) => [name, index]));
          rows = rows.slice(1);
        }
        const h = header;
        for (const row of rows) {
          const lat = Number(row[h.latitude]);
          const lon = Number(row[h.longitude]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          columns.id.push(row[h.tree_id]);
          columns.source.push(row[h.source] === 'park' ? 1 : 0);
          columns.species.push(speciesIndex.get(row[h.species_id]) ?? -1);
          columns.dbh.push(numberOrNaN(row[h.dbh_in]));
          columns.condition.push(conditionIndex.get(row[h.condition]) ?? UNRATED);
          const neighborhood = row[h.neighborhood_id];
          columns.neighborhood.push(neighborhood === '' ? -1 : Number(neighborhood));
          columns.lat.push(lat);
          columns.lon.push(lon);
          columns.address.push(row[h.address]);
          columns.siteType.push(row[h.site_type]);
          columns.siteWidth.push(numberOrNaN(row[h.site_width_ft]));
          columns.wires.push(row[h.wires]);
          columns.height.push(numberOrNaN(row[h.height_ft]));
          columns.crown.push(numberOrNaN(row[h.crown_width_ft]));
          columns.carbon.push(numberOrNaN(row[h.carbon_storage_lb]));
          columns.benefits.push(numberOrNaN(row[h.annual_benefits_usd]));
          columns.date.push(row[h.inventory_date]);
        }
        onProgress?.(columns.id.length);
      },
      complete() {
        resolve(buildStore(columns));
      },
      error(error) {
        reject(error);
      },
    });
  });
}

function buildStore(columns) {
  const count = columns.id.length;
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const cellLists = new Map();
  for (let index = 0; index < count; index += 1) {
    x[index] = mercatorX(columns.lon[index]);
    y[index] = mercatorY(columns.lat[index]);
    const key = cellKey(Math.floor(x[index] * INDEX_CELLS), Math.floor(y[index] * INDEX_CELLS));
    let list = cellLists.get(key);
    if (!list) cellLists.set(key, (list = []));
    list.push(index);
  }
  const cells = new Map();
  for (const [key, list] of cellLists) cells.set(key, Int32Array.from(list));

  return {
    count,
    id: columns.id,
    source: Uint8Array.from(columns.source),
    species: Int16Array.from(columns.species),
    dbh: Float32Array.from(columns.dbh),
    condition: Uint8Array.from(columns.condition),
    neighborhood: Int16Array.from(columns.neighborhood),
    lat: Float64Array.from(columns.lat),
    lon: Float64Array.from(columns.lon),
    x,
    y,
    cells,
    address: columns.address,
    siteType: columns.siteType,
    siteWidth: Float32Array.from(columns.siteWidth),
    wires: columns.wires,
    height: Float32Array.from(columns.height),
    crown: Float32Array.from(columns.crown),
    carbon: Float32Array.from(columns.carbon),
    benefits: Float32Array.from(columns.benefits),
    date: columns.date,
  };
}

// Indices of trees whose index cell overlaps the normalized mercator box.
export function* treesInBox(store, minX, minY, maxX, maxY) {
  const x0 = Math.max(0, Math.floor(minX * INDEX_CELLS));
  const x1 = Math.min(INDEX_CELLS - 1, Math.floor(maxX * INDEX_CELLS));
  const y0 = Math.max(0, Math.floor(minY * INDEX_CELLS));
  const y1 = Math.min(INDEX_CELLS - 1, Math.floor(maxY * INDEX_CELLS));
  for (let cellY = y0; cellY <= y1; cellY += 1) {
    for (let cellX = x0; cellX <= x1; cellX += 1) {
      const list = store.cells.get(cellKey(cellX, cellY));
      if (list) yield* list;
    }
  }
}

// Category index per tree for a color mode; the last category is unknown.
export function colorCategory(mode, store, speciesCategories, index) {
  if (mode === 'condition') {
    const condition = store.condition[index];
    if (condition <= 1) return 0; // Excellent or Good
    return condition - 1; // Fair 1, Poor 2, Dead 3, unrated 4
  }
  const species = store.species[index];
  const categories = speciesCategories[mode];
  return species >= 0 ? categories[species] : categories.unknown;
}

// Per-species category lookups for the species-based color modes.
export function speciesColorCategories(species) {
  const leaf = new Uint8Array(species.length);
  const native = new Uint8Array(species.length);
  species.forEach((row, index) => {
    const type = row.functional_type || '';
    leaf[index] = type === 'Broadleaf deciduous' ? 0 : type.startsWith('Coniferous') ? 1 : type === 'Broadleaf evergreen' ? 2 : 3;
    native[index] = row.native === 'Yes' ? 0 : row.native === 'No' ? 1 : 2;
  });
  leaf.unknown = 3;
  native.unknown = 2;
  return { leaf, native };
}
