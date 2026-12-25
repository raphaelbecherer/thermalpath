/** A named point on the map: a summit or a settlement. */
export interface NamedPoint {
  name: string;
  lat: number;
  lon: number;
  kind: 'peak' | 'place';
  /** Settlement class (OpenMapTiles): city, town, village, hamlet, ... */
  cls?: string;
}

export interface NearestPlace {
  name: string;
  kind: NamedPoint['kind'];
  distanceM: number;
}

export interface NearestOptions {
  /** Summits only name a point this close to them. */
  peakM: number;
  /** Settlements may be further away. */
  placeM: number;
}

export const DEFAULT_NEAREST: NearestOptions = { peakM: 1800, placeM: 9000 };

/**
 * How much further away a settlement of each class may be and still be the better name: a town
 * 3 km away says more than an unknown hamlet 1 km away.
 */
const CLASS_WEIGHT: Record<string, number> = {
  city: 0.45,
  town: 0.6,
  village: 1,
  suburb: 1.3,
  hamlet: 1.5,
  neighbourhood: 1.8,
  isolated_dwelling: 2.2,
};

/** Distance in metres on a locally flat earth: exact enough over a few kilometres. */
export function flatDistance(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const m = 111_320;
  const dy = (bLat - aLat) * m;
  const dx = (bLon - aLon) * m * Math.cos((((aLat + bLat) / 2) * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/**
 * The name a pilot would use for a point on the map: the nearest summit when it is close by,
 * else the most telling settlement around. Null when nothing named is near.
 */
export function nearestPlace(
  lat: number,
  lon: number,
  points: readonly NamedPoint[],
  opts: NearestOptions = DEFAULT_NEAREST,
): NearestPlace | null {
  let peak: NearestPlace | null = null;
  let place: NearestPlace | null = null;
  let placeCost = Infinity;
  for (const p of points) {
    if (!p.name.trim()) continue;
    const distanceM = flatDistance(lat, lon, p.lat, p.lon);
    if (p.kind === 'peak') {
      if (distanceM <= opts.peakM && (!peak || distanceM < peak.distanceM))
        peak = { name: p.name, kind: 'peak', distanceM };
      continue;
    }
    if (distanceM > opts.placeM) continue;
    const cost = distanceM * (CLASS_WEIGHT[p.cls ?? ''] ?? 1.6);
    if (cost < placeCost) {
      placeCost = cost;
      place = { name: p.name, kind: 'place', distanceM };
    }
  }
  // A settlement right there beats a summit above it.
  if (peak && place && place.distanceM < 600 && place.distanceM < peak.distanceM) return place;
  return peak ?? place;
}
