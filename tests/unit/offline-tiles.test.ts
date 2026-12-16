import {
  bboxAround,
  glyphUrls,
  lonLatToTile,
  planTiles,
  styleFontstacks,
  tileCount,
  tileRange,
  tileUrl,
  tilesForBBox,
} from '../../src/lib/offline/tiles';

describe('offline tile lists', () => {
  it('maps lon/lat to XYZ tiles', () => {
    expect(lonLatToTile(0, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(lonLatToTile(0, 0, 1)).toEqual({ x: 1, y: 1 });
    expect(lonLatToTile(-180, 85.05, 2)).toEqual({ x: 0, y: 0 });
    // Salzburg area at z10 (cross-checked with the OSM slippy-map formula).
    expect(lonLatToTile(13.6, 47.8, 10)).toEqual({ x: 550, y: 356 });
    // Clamped at the edges.
    expect(lonLatToTile(180, -90, 3)).toEqual({ x: 7, y: 7 });
  });

  it('covers a bbox with an inclusive tile range', () => {
    const r = tileRange([13.5, 47.7, 13.7, 47.9], 10);
    expect(r.minX).toBeLessThanOrEqual(r.maxX);
    expect(r.minY).toBeLessThanOrEqual(r.maxY);
    const tiles = tilesForBBox([13.5, 47.7, 13.7, 47.9], 8, 10);
    expect(tiles.length).toBe(tileCount([13.5, 47.7, 13.7, 47.9], 8, 10));
    expect(tiles[0]!.z).toBe(8);
    expect(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).size).toBe(tiles.length);
  });

  it('grows about 4× per zoom level', () => {
    const b = bboxAround(47.8, 13.6, 15);
    const z12 = tileCount(b, 12, 12);
    const z13 = tileCount(b, 13, 13);
    expect(z13 / z12).toBeGreaterThan(3);
    expect(z13 / z12).toBeLessThan(5.5);
  });

  it('builds a bbox of roughly the radius', () => {
    const [w, s, e, n] = bboxAround(47.8, 13.6, 15);
    expect((n - s) * 111.32).toBeCloseTo(30, 5);
    expect((e - w) * 111.32 * Math.cos((47.8 * Math.PI) / 180)).toBeCloseTo(30, 5);
  });

  it('fits layers into the tile budget by dropping top zoom levels', () => {
    const b = bboxAround(47.8, 13.6, 15);
    const layers = [
      { id: 'map', minZoom: 6, maxZoom: 14 },
      { id: 'terrain', minZoom: 6, maxZoom: 12 },
    ];
    const full = planTiles(b, layers, 1e9);
    expect(full.reduced).toBe(false);
    expect(full.total).toBeGreaterThan(300);
    const plan = planTiles(b, layers, 300);
    expect(plan.total).toBeLessThanOrEqual(300);
    expect(plan.reduced).toBe(true);
    const map = plan.layers.find((l) => l.id === 'map')!;
    const terrain = plan.layers.find((l) => l.id === 'terrain')!;
    // The more detailed layer loses levels first; both keep their low zooms.
    expect(map.maxZoom).toBeLessThan(14);
    expect(map.maxZoom).toBeGreaterThanOrEqual(terrain.maxZoom - 1);
    expect(plan.total).toBe(tileCount(b, 6, map.maxZoom) + tileCount(b, 6, terrain.maxZoom));
  });

  it('skips layers that cannot fit at all', () => {
    const plan = planTiles([0, 0, 10, 10], [{ id: 'map', minZoom: 10, maxZoom: 12 }], 5);
    expect(plan.layers[0]!.maxZoom).toBeLessThan(10);
    expect(plan.total).toBe(0);
  });

  it('fills URL templates', () => {
    expect(tileUrl('https://t/{z}/{x}/{y}.png?src=a', { z: 3, x: 4, y: 5 })).toBe(
      'https://t/3/4/5.png?src=a',
    );
    expect(
      glyphUrls('https://f/fonts/{fontstack}/{range}.pbf', ['Noto Sans Bold'], ['0-255']),
    ).toEqual(['https://f/fonts/Noto Sans Bold/0-255.pbf']);
  });

  it('collects literal font stacks from style layers', () => {
    expect(
      styleFontstacks([
        { layout: { 'text-font': ['Noto Sans Regular'] } },
        { layout: { 'text-font': ['Noto Sans Regular'] } },
        { layout: { 'text-font': ['Noto Sans Bold', 'Fallback'] } },
        { layout: { 'text-font': ['get', 'font'] } },
        {},
      ]),
    ).toEqual(['Noto Sans Regular', 'Noto Sans Bold,Fallback']);
  });
});
