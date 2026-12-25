import type { Map as MlMap } from 'maplibre-gl';
import { nearestPlace, type NamedPoint, type NearestPlace } from '../lib/places';

const SOURCE = 'openmaptiles';
/** Settlement classes worth naming a point after (not countries, states or regions). */
const SETTLEMENTS = new Set([
  'city',
  'town',
  'village',
  'suburb',
  'hamlet',
  'neighbourhood',
  'isolated_dwelling',
]);

const text = (x: unknown) => (typeof x === 'string' ? x : '');

/** Named summits and settlements in the map tiles around the current view. */
function namedPoints(map: MlMap): NamedPoint[] {
  if (!map.getSource(SOURCE)) return [];
  const out: NamedPoint[] = [];
  const add = (sourceLayer: string, kind: NamedPoint['kind']) => {
    for (const f of map.querySourceFeatures(SOURCE, { sourceLayer })) {
      if (f.geometry.type !== 'Point') continue;
      const cls = text(f.properties.class);
      if (kind === 'place' && !SETTLEMENTS.has(cls)) continue;
      const [lon, lat] = f.geometry.coordinates;
      // The same name as on the map's labels.
      const name = text(f.properties.name) || text(f.properties['name:latin']);
      if (name && lon !== undefined && lat !== undefined) out.push({ name, lat, lon, kind, cls });
    }
  };
  add('mountain_peak', 'peak');
  add('place', 'place');
  return out;
}

/** The name a pilot would use for a point, from the labels of the map itself. */
export function placeNameAt(map: MlMap, lat: number, lon: number): NearestPlace | null {
  try {
    return nearestPlace(lat, lon, namedPoints(map));
  } catch {
    // The style is being replaced or the source is gone: no name.
    return null;
  }
}
