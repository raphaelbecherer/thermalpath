import { flatDistance, nearestPlace, type NamedPoint } from '../../src/lib/places';

const traunstein: NamedPoint = { name: 'Traunstein', lat: 47.8717, lon: 13.8397, kind: 'peak' };
const gmunden: NamedPoint = {
  name: 'Gmunden',
  lat: 47.918,
  lon: 13.799,
  kind: 'place',
  cls: 'town',
};
const hamlet: NamedPoint = { name: 'Weiler', lat: 47.9, lon: 13.82, kind: 'place', cls: 'hamlet' };

describe('nearestPlace', () => {
  it('measures distances like a map scale', () => {
    // One degree of latitude, and a degree of longitude shortened by cos(60°).
    expect(flatDistance(47, 13, 48, 13)).toBeCloseTo(111_320, 0);
    expect(flatDistance(60, 13, 60, 14)).toBeCloseTo(55_660, -1);
  });

  it('names a summit when the point is close to it', () => {
    const r = nearestPlace(47.875, 13.845, [traunstein, gmunden, hamlet])!;
    expect(r.name).toBe('Traunstein');
    expect(r.kind).toBe('peak');
    expect(r.distanceM).toBeLessThan(700);
  });

  it('prefers a well-known town over a nearer hamlet', () => {
    // 1.3 km from the hamlet, 2.4 km from the town.
    const r = nearestPlace(47.9, 13.8026, [hamlet, gmunden])!;
    expect(r.name).toBe('Gmunden');
    // Right at the hamlet, the hamlet is the better name.
    expect(nearestPlace(47.9002, 13.8202, [hamlet, gmunden])!.name).toBe('Weiler');
  });

  it('a settlement right at the point beats a summit above it', () => {
    const below: NamedPoint = { ...hamlet, lat: 47.8755, lon: 13.845 };
    expect(nearestPlace(47.8757, 13.845, [traunstein, below])!.name).toBe('Weiler');
  });

  it('returns null when nothing named is near', () => {
    expect(nearestPlace(48.5, 15, [traunstein, gmunden, hamlet])).toBeNull();
    expect(nearestPlace(47.87, 13.84, [{ ...traunstein, name: ' ' }])).toBeNull();
  });
});
