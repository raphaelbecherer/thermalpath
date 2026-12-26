import { render, screen, fireEvent, act, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { InfoCard } from '../../src/components/InfoCard';
import { useForecastStore } from '../../src/store/forecastStore';
import { useTerrainStore } from '../../src/store/terrainStore';
import {
  assembleGrid,
  asLocationArray,
  compassPoint,
  forecastTimeToDate,
  type ForecastGrid,
} from '../../src/lib/forecast';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import { DEFAULT_SCORE_CONFIG, terrainSampleAt, viewScoreContext } from '../../src/lib/scoring';

const forecast = assembleGrid(
  { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 },
  asLocationArray(fixture),
  'icon_d2',
  0,
);

/** The fixture with a given variable overwritten everywhere. */
function withValue(fc: ForecastGrid, v: 'wind_speed_850hPa' | 'cape', x: number): ForecastGrid {
  return { ...fc, values: { ...fc.values, [v]: fc.values[v]!.map(() => x) } };
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useForecastStore.setState({
    date: '2026-06-15',
    hour: 14,
    status: 'ready',
    forecast,
    comparison: null,
    selected: { lat: 47.8, lon: 13.6 },
  });
  useTerrainStore.setState({ terrain: null, source: null, view: null });
});

describe('InfoCard', () => {
  it('renders nothing until a point is selected', () => {
    useForecastStore.setState({ selected: null });
    const { container } = render(<InfoCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows score, confidence, climb, ceiling, cloud base, winds, sun and risk', () => {
    render(<InfoCard />);
    const card = screen.getByTestId('info-card');
    expect(screen.getByTestId('info-score').textContent).toMatch(/^\d+$/);
    for (const label of [
      'Confidence',
      'Est. climb',
      'Usable ceiling',
      'Cloud base',
      'Wind',
      'Surface',
      '850 hPa',
      '700 hPa',
      'Sun on slope',
      'Overdevelopment risk',
    ]) {
      expect(card).toHaveTextContent(label);
    }
    expect(card).toHaveTextContent(/m\/s/);
    expect(card).toHaveTextContent(/Boundary layer \d+ m \(estimated\)/);
    expect(card).toHaveTextContent(/km\/h/);
  });

  it('closes with a large close button', () => {
    render(<InfoCard />);
    const close = screen.getByRole('button', { name: 'Close' });
    // .btn-icon is a 48 × 48 px target (src/index.css).
    expect(close.className).toMatch(/\bbtn-icon\b/);
    fireEvent.click(close);
    expect(useForecastStore.getState().selected).toBeNull();
  });

  it('always shows weather-risk warnings for the point', () => {
    act(() =>
      useForecastStore.setState({
        forecast: withValue(withValue(forecast, 'wind_speed_850hPa', 38), 'cape', 2000),
      }),
    );
    render(<InfoCard />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Strong wind at 850 hPa: 38 km/h');
    expect(alert).toHaveTextContent('Overdevelopment risk');
  });

  it('reports a missing hour', () => {
    useForecastStore.setState({ hour: 7 });
    render(<InfoCard />);
    expect(screen.getByTestId('info-card')).toHaveTextContent('No forecast for this point');
  });

  it('does not call a point without data while its forecast is on its way', () => {
    useForecastStore.setState({ status: 'loading', forecast: null });
    render(<InfoCard />);
    const card = screen.getByTestId('info-card');
    expect(within(card).getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
    expect(card).not.toHaveTextContent('No forecast');
    act(() =>
      useForecastStore.setState({ status: 'error', error: { kind: 'down', detail: 'HTTP 500' } }),
    );
    expect(card).toHaveTextContent('No forecast for this point');
  });

  it('uses terrain from the terrain store and German strings', async () => {
    const spec = cellGridSpec([13.55, 47.75, 13.65, 47.85], 500, 10_000)!;
    // Elevation rising to the north: south-facing slopes.
    const terrain = buildTerrainGrid(spec, (lat) => 500 + (lat - 47.75) * 30_000);
    useTerrainStore.setState({ terrain, source: 'dem' });
    await i18n.changeLanguage('de');
    render(<InfoCard />);
    const card = screen.getByTestId('info-card');
    expect(card).toHaveTextContent('Sonne am Hang');
    expect(card).toHaveTextContent(/Neigung \d+° nach S/);
    expect(card).toHaveTextContent('Zuverlässigkeit');
  });
});

describe('view helpers', () => {
  it('compass points', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(44)).toBe('NE');
    expect(compassPoint(180)).toBe('S');
    expect(compassPoint(350)).toBe('N');
    expect(compassPoint(-90)).toBe('W');
    expect(compassPoint(NaN)).toBe('N');
  });

  it('forecast times use the UTC offset when known', () => {
    expect(forecastTimeToDate('2026-06-15T14:00', 7200).toISOString()).toBe(
      '2026-06-15T12:00:00.000Z',
    );
    expect(forecastTimeToDate('2026-06-15T14:00').getHours()).toBe(14);
  });

  it('view context: sun position and lead time from the forecast hour', () => {
    const fc = { ...forecast, utcOffsetSeconds: 7200 };
    const ctx = viewScoreContext({
      forecast: fc,
      t: 5,
      now: new Date(`${fc.times[5]!.slice(0, 10)}T05:00:00Z`),
      config: DEFAULT_SCORE_CONFIG,
    });
    expect(ctx.hour).toBe(13);
    expect(ctx.leadHours).toBeCloseTo(6, 6);
    expect(ctx.sun.altitude).toBeGreaterThan(20);
  });

  it('terrain sample falls back to flat ground outside the grid', () => {
    expect(terrainSampleAt(null, 47, 13, 700)).toEqual({ elevation: 700, slope: 0, aspect: 0 });
  });
});
