import {
  snapBBox,
  gridForBBox,
  chooseGrid,
  gridPoints,
  gridBBox,
  chunk,
  bboxWithin,
  pointCount,
} from '../../src/lib/forecast/grid';

describe('forecast grid', () => {
  it('snaps a bbox outwards to the step', () => {
    expect(snapBBox([13.52, 47.71, 13.68, 47.88], 0.05)).toEqual([13.5, 47.7, 13.7, 47.9]);
  });

  it('builds a grid spec with inclusive point counts', () => {
    const g = gridForBBox([13.52, 47.71, 13.68, 47.88], 0.05);
    expect(g).toEqual({ lonMin: 13.5, latMin: 47.7, step: 0.05, nLon: 5, nLat: 5 });
    expect(pointCount(g)).toBe(25);
    expect(gridBBox(g)).toEqual([13.5, 47.7, 13.7, 47.9]);
  });

  it('lists points row-major from the south-west as [lat, lon]', () => {
    const pts = gridPoints({ lonMin: 13.5, latMin: 47.7, step: 0.05, nLon: 2, nLat: 2 });
    expect(pts).toEqual([
      [47.7, 13.5],
      [47.7, 13.55],
      [47.75, 13.5],
      [47.75, 13.55],
    ]);
  });

  it('chooses the finest step within the point budget', () => {
    const bbox = [13, 47.5, 14, 48] as const; // 1° × 0.5°
    expect(chooseGrid(bbox, [0.05, 0.1, 0.25], 1000)?.step).toBe(0.05); // 21 × 11 = 231
    expect(chooseGrid(bbox, [0.05, 0.1, 0.25], 150)?.step).toBe(0.1); // 11 × 6 = 66
    expect(chooseGrid(bbox, [0.05, 0.1], 20)).toBeNull();
  });

  it('chunks arrays', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('checks domain containment', () => {
    const d2 = [-3.94, 43.18, 20.34, 58.08] as const;
    expect(bboxWithin([13, 47, 14, 48], d2)).toBe(true);
    expect(bboxWithin([20, 47, 21, 48], d2)).toBe(false);
  });
});
