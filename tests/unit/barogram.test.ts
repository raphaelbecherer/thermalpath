import { barogram, type TrackPoint } from '../../src/lib/igc';

const point = (i: number, alt: number): TrackPoint => ({
  time: i * 1000,
  lat: 47.8,
  lon: 13.7,
  alt,
  vario: 0,
  speed: 10,
  turnRate: 0,
  circling: false,
});

describe('barogram', () => {
  // A saw-tooth flight with one spike that a plain "every n-th point" would drop.
  const track = Array.from({ length: 9000 }, (_, i) =>
    point(i, i === 4321 ? 3333 : 1500 + 400 * Math.sin(i / 200)),
  );

  it('keeps the ends, the order and every peak', () => {
    const b = barogram(track, 100, 8900, 500);
    expect(b.length).toBeLessThanOrEqual(500);
    expect(b.length).toBeGreaterThan(400);
    expect(b[0]!.time).toBe(100_000);
    expect(b[b.length - 1]!.time).toBe(8_900_000);
    expect(Math.max(...b.map((p) => p.alt))).toBe(3333);
    for (let i = 1; i < b.length; i++) expect(b[i]!.time).toBeGreaterThan(b[i - 1]!.time);
  });

  it('returns short flights unchanged', () => {
    expect(barogram(track, 10, 200)).toEqual(track.slice(10, 201));
  });
});
