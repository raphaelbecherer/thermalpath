import {
  TileElevationSampler,
  buildTerrainGrid,
  cellCentre,
  cellGridSpec,
  cellIndexAt,
  chooseTileZoom,
  decodeTerrariumPixels,
  lonLatToTile,
  metresPerPixel,
  slopeAspect,
  sunFactor,
  sunPosition,
  sunVector,
  surfaceNormal,
  tilesForBBox,
  tilesForPoints,
  M_PER_DEG_LAT,
  type CellGridSpec,
} from '../../src/lib/terrain';

describe('tilesForPoints', () => {
  // About 60 km from west to east.
  const track = Array.from({ length: 61 }, (_, i) => ({ lat: 47.8, lon: 13.2 + i * 0.0133 }));

  it('takes the finest zoom that stays within the budget', () => {
    const few = tilesForPoints(track, 4, 12);
    const more = tilesForPoints(track, 16, 12);
    expect(few.length).toBeLessThanOrEqual(4);
    expect(more.length).toBeLessThanOrEqual(16);
    expect(more[0]!.z).toBeGreaterThan(few[0]!.z);
    expect(new Set(more.map((t) => t.z)).size).toBe(1);
  });

  it('covers every point and never goes above the maximum zoom', () => {
    const tiles = tilesForPoints(track, 16, 12);
    const z = tiles[0]!.z;
    for (const p of track) {
      const t = lonLatToTile(p.lon, p.lat, z);
      expect(tiles).toContainEqual({ z, x: Math.floor(t.x), y: Math.floor(t.y) });
    }
    expect(tilesForPoints([track[0]!], 16, 12)).toHaveLength(1);
    expect(tilesForPoints([track[0]!], 16, 12)[0]!.z).toBe(12);
    expect(tilesForPoints([], 16, 12)).toEqual([]);
  });
});

describe('tiles', () => {
  it('converts lon/lat to slippy tile coordinates', () => {
    expect(lonLatToTile(0, 0, 0)).toEqual({ x: 0.5, y: 0.5 });
    const t = lonLatToTile(13.6, 47.8, 10);
    expect(Math.floor(t.x)).toBe(550);
    expect(Math.floor(t.y)).toBe(356);
  });

  it('lists the tiles covering a bbox', () => {
    const tiles = tilesForBBox([13.3, 47.6, 13.9, 48.0], 9);
    expect(tiles.length).toBeGreaterThanOrEqual(1);
    for (const t of tiles) expect(t.z).toBe(9);
    const xs = new Set(tiles.map((t) => t.x));
    expect([...xs].sort()).toEqual([274, 275]);
  });

  it('chooses a zoom with pixels at most half a cell, within the tile budget', () => {
    const bbox = [13.3, 47.6, 13.9, 48.0] as const;
    const z = chooseTileZoom(bbox, 500, 16, 12);
    expect(metresPerPixel(z, 47.8)).toBeLessThanOrEqual(250);
    expect(metresPerPixel(z - 1, 47.8)).toBeGreaterThan(250);
    expect(tilesForBBox(bbox, z).length).toBeLessThanOrEqual(16);
    // A tiny tile budget forces a lower zoom.
    expect(chooseTileZoom(bbox, 500, 1, 12)).toBeLessThan(z);
  });

  it('decodes Terrarium pixels', () => {
    // 1000 m = 32768 + 1000 = 33768 = 131·256 + 232
    const rgba = [131, 232, 0, 255, 128, 0, 128, 255];
    expect(Array.from(decodeTerrariumPixels(rgba, 1).slice(0, 1))).toEqual([1000]);
    const two = decodeTerrariumPixels([...rgba, ...rgba], 1);
    expect(two[0]).toBe(1000);
  });

  it('samples elevation bilinearly across tiles and returns NaN without data', () => {
    const z = 2;
    const size = 2;
    // Tile 2/2/1: elevation = 100 · column index; neighbouring tile 3/1 continues the ramp.
    const ramp = (offset: number) => Float32Array.from([0, 100, 0, 100].map((v) => v + offset));
    const tiles = new Map([
      ['2/2/1', ramp(0)],
      ['2/3/1', ramp(200)],
    ]);
    const s = new TileElevationSampler(z, tiles, size);
    // Centre of pixel (1, 0) of tile (2,1): x = (2 + 1.5/2) / 4 · 360 − 180
    const lonAt = (tx: number) => (tx / 4) * 360 - 180;
    const latAtY = (ty: number) =>
      (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / 4))) * 180) / Math.PI;
    expect(s.sample(latAtY(1 + 0.25), lonAt(2 + 0.75))).toBeCloseTo(100, 3);
    // Half-way between the last pixel of one tile and the first of the next.
    expect(s.sample(latAtY(1 + 0.25), lonAt(3))).toBeCloseTo(150, 3);
    expect(new TileElevationSampler(z, new Map(), size).sample(45, 10)).toBeNaN();
  });
});

describe('cell grid', () => {
  it('builds ~500 m cells and enlarges them to respect the cell budget', () => {
    const g = cellGridSpec([13.5, 47.7, 13.7, 47.9], 500, 100_000)!;
    expect(g.cellSizeM).toBe(500);
    expect(g.ny).toBe(Math.ceil((0.2 * M_PER_DEG_LAT) / 500));
    const big = cellGridSpec([12, 47, 15, 48.5], 500, 10_000)!;
    expect(big.nx * big.ny).toBeLessThanOrEqual(10_200);
    expect(big.cellSizeM).toBeGreaterThan(500);
    expect(cellGridSpec([1, 1, 1, 2], 500, 100)).toBeNull();
  });

  it('maps points to cells and back', () => {
    const g = cellGridSpec([13.5, 47.7, 13.7, 47.9], 500, 100_000)!;
    const { lat, lon } = cellCentre(g, 3, 5);
    expect(cellIndexAt(g, lat, lon)).toBe(5 * g.nx + 3);
    expect(cellIndexAt(g, 0, 0)).toBe(-1);
  });
});

describe('slope and aspect', () => {
  const spec: CellGridSpec = {
    lonMin: 13,
    latMin: 47,
    dLon: 500 / (M_PER_DEG_LAT * Math.cos((47.01 * Math.PI) / 180)),
    dLat: 500 / M_PER_DEG_LAT,
    nx: 5,
    ny: 5,
    cellSizeM: 500,
  };

  function plane(dzEast: number, dzNorth: number) {
    const e = new Float32Array(25);
    for (let iy = 0; iy < 5; iy++)
      for (let ix = 0; ix < 5; ix++) e[iy * 5 + ix] = 1000 + ix * dzEast + iy * dzNorth;
    return e;
  }

  it('is flat for constant elevation', () => {
    const { slope } = slopeAspect(spec, new Float32Array(25).fill(800));
    expect(Math.max(...slope)).toBe(0);
  });

  it('finds a south-facing 45° slope (elevation rising to the north)', () => {
    const { slope, aspect } = slopeAspect(spec, plane(0, 500));
    expect(slope[12]).toBeCloseTo(45, 0);
    expect(aspect[12]).toBeCloseTo(180, 0);
  });

  it('finds east- and west-facing slopes', () => {
    expect(slopeAspect(spec, plane(-100, 0)).aspect[12]).toBeCloseTo(90, 0);
    expect(slopeAspect(spec, plane(100, 0)).aspect[12]).toBeCloseTo(270, 0);
    expect(slopeAspect(spec, plane(0, -100)).aspect[12]).toBeCloseTo(0, 0);
  });

  it('handles edges and NaN cells', () => {
    const e = plane(0, 500);
    e[0] = NaN;
    const { slope } = slopeAspect(spec, e);
    expect(slope[0]).toBeNaN();
    expect(slope[24]).toBeGreaterThan(20);
  });

  it('buildTerrainGrid samples cell centres', () => {
    const g = buildTerrainGrid(spec, (lat) => (lat - 47) * 100_000);
    expect(g.elevation.length).toBe(25);
    expect(g.elevation[5]! - g.elevation[0]!).toBeCloseTo(spec.dLat * 100_000, 0);
    expect(g.aspect[12]).toBeCloseTo(180, 0);
  });
});

describe('sun', () => {
  it('uses compass azimuth: the sun is due south around solar noon', () => {
    // Solar noon at lon 13.6 ≈ 12:00 UTC − 54 min (+ equation of time) on 21 June.
    const p = sunPosition(new Date('2026-06-21T11:02:00Z'), 47.8, 13.6);
    expect(p.azimuth).toBeGreaterThan(170);
    expect(p.azimuth).toBeLessThan(190);
    expect(p.altitude).toBeCloseTo(90 - 47.8 + 23.44, 0);
    const morning = sunPosition(new Date('2026-06-21T05:00:00Z'), 47.8, 13.6);
    expect(morning.azimuth).toBeGreaterThan(60);
    expect(morning.azimuth).toBeLessThan(110);
    expect(sunPosition(new Date('2026-06-21T23:00:00Z'), 47.8, 13.6).altitude).toBeLessThan(0);
  });

  it('builds unit vectors', () => {
    const v = sunVector({ altitude: 30, azimuth: 90 });
    expect(Math.hypot(...v)).toBeCloseTo(1, 9);
    expect(v[0]).toBeCloseTo(Math.cos(Math.PI / 6), 9);
    const n = surfaceNormal(0, 123);
    expect(n[0]).toBeCloseTo(0, 12);
    expect(n[1]).toBeCloseTo(0, 12);
    expect(n[2]).toBe(1);
  });

  it('sun factor: flat ground = sin(altitude), facing slopes gain, opposite slopes lose', () => {
    const sun = { altitude: 40, azimuth: 180 };
    expect(sunFactor(0, 0, sun)).toBeCloseTo(Math.sin((40 * Math.PI) / 180), 9);
    expect(sunFactor(50, 180, sun)).toBeCloseTo(1, 9); // normal points straight at the sun
    expect(sunFactor(30, 0, sun)).toBeLessThan(sunFactor(0, 0, sun));
    expect(sunFactor(60, 0, sun)).toBe(0); // in self-shadow: clamped
    expect(sunFactor(20, 180, { altitude: -5, azimuth: 180 })).toBe(0);
    expect(sunFactor(NaN, 0, sun)).toBe(0);
  });
});
