import {
  airspaceUrl,
  airspacesToGeoJson,
  formatLimit,
  limitMetresMsl,
  snapAirspaceBBox,
} from '../../src/lib/airspace';

const square = {
  type: 'Polygon',
  coordinates: [
    [
      [13, 47.8],
      [13.1, 47.8],
      [13.1, 47.9],
      [13, 47.9],
      [13, 47.8],
    ],
  ],
};

describe('OpenAIP airspaces', () => {
  it('formats limits', () => {
    expect(formatLimit({ value: 0, unit: 1, referenceDatum: 0 })).toBe('GND');
    expect(formatLimit({ value: 4500, unit: 1, referenceDatum: 1 })).toBe('4500 ft MSL');
    expect(formatLimit({ value: 95, unit: 6, referenceDatum: 2 })).toBe('FL 95');
    expect(formatLimit({ value: 300, unit: 0, referenceDatum: 0 })).toBe('300 m AGL');
    expect(formatLimit(undefined)).toBe('?');
    expect(limitMetresMsl({ value: 1000, unit: 1, referenceDatum: 1 })).toBeCloseTo(304.8);
    expect(limitMetresMsl({ value: 95, unit: 6, referenceDatum: 2 })).toBeCloseTo(2895.6);
    expect(limitMetresMsl({ value: 300, unit: 0, referenceDatum: 0 })).toBeNaN();
  });

  it('converts the response to GeoJSON, flags restrictive types, skips FIRs', () => {
    const fc = airspacesToGeoJson({
      items: [
        {
          _id: 'ctr',
          name: 'SALZBURG CTR',
          type: 4,
          icaoClass: 3,
          geometry: square,
          lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
          upperLimit: { value: 6000, unit: 1, referenceDatum: 1 },
        },
        { _id: 'e', name: 'AREA E', type: 0, icaoClass: 4, geometry: square },
        { _id: 'fir', name: 'WIEN FIR', type: 10, geometry: square },
        { _id: 'pt', name: 'POINT', type: 1, geometry: { type: 'Point', coordinates: [13, 47] } },
      ],
    });
    expect(fc.features.map((f) => f.properties.id)).toEqual(['ctr', 'e']);
    expect(fc.features[0]!.properties).toMatchObject({
      kind: 'CTR',
      icaoClass: 'D',
      restrictive: true,
      label: 'SALZBURG CTR (D) GND–6000 ft MSL',
    });
    expect(fc.features[1]!.properties.restrictive).toBe(false);
    expect(airspacesToGeoJson({ error: 'x' }).features).toEqual([]);
  });

  it('builds a snapped request URL with the key as a query parameter', () => {
    expect(snapAirspaceBBox([13.2, 47.6, 13.9, 48.1])).toEqual([13, 47.5, 14, 48.5]);
    expect(airspaceUrl('https://api.example/api', [13, 47.5, 14, 48.5], 'k&y')).toBe(
      'https://api.example/api/airspaces?bbox=13,47.5,14,48.5&limit=1000&apiKey=k%26y',
    );
  });
});
