import { render, screen, fireEvent, act } from '@testing-library/react';
import i18n from '../../src/i18n';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { TimeDock } from '../../src/components/dock/TimeDock';
import { WeatherWarnings } from '../../src/components/WeatherWarnings';
import { LayerSheet } from '../../src/components/LayerSheet';
import { useUiStore } from '../../src/store/uiStore';
import { useForecastStore } from '../../src/store/forecastStore';
import { assembleGrid, asLocationArray, type FailureKind } from '../../src/lib/forecast';

const forecast = assembleGrid(
  { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 },
  asLocationArray(fixture),
  'icon_d2',
  0,
);

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useForecastStore.setState({
    dates: ['2026-06-15', '2026-06-16', '2026-06-17'],
    date: '2026-06-15',
    hour: 10,
    layers: {
      score: true,
      ceiling: true,
      cloud: false,
      wind: true,
      hotspots: true,
      personal: false,
      airspace: true,
    },
    windLevel: '850hPa',
    status: 'ready',
    forecast,
    fromCache: true,
    error: null,
  });
});

describe('TimeDock', () => {
  it('shows three days, the hour and model status', () => {
    render(<TimeDock />);
    const days = screen.getByRole('group', { name: 'Day' }).querySelectorAll('button');
    expect(days).toHaveLength(3);
    expect(days[0]).toHaveTextContent('Today');
    expect(screen.getByRole('slider')).toHaveValue('10');
    expect(screen.getByTestId('forecast-status')).toHaveTextContent('Model: ICON-D2 · cached');
  });

  it('moves the hour slider and toggles layers and wind levels', () => {
    useUiStore.setState({ layersOpen: true });
    render(
      <>
        <TimeDock />
        <LayerSheet />
      </>,
    );
    fireEvent.change(screen.getByRole('slider'), { target: { value: '15' } });
    expect(useForecastStore.getState().hour).toBe(15);
    fireEvent.click(screen.getByRole('button', { name: 'Clouds' }));
    expect(useForecastStore.getState().layers.cloud).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '700 hPa' }));
    expect(useForecastStore.getState().windLevel).toBe('700hPa');
    fireEvent.click(screen.getByRole('button', { name: 'Wind' }));
    expect(screen.queryByRole('group', { name: 'Wind level' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close layers' }));
    expect(useUiStore.getState().layersOpen).toBe(false);
  });

  it('unfolds the legends on request and always shows the airspace notice', () => {
    render(<TimeDock />);
    const toggle = screen.getByRole('button', { name: 'Legend' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('score-legend')).not.toBeVisible();
    expect(screen.getByTestId('airspace-status')).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('score-legend')).toBeVisible();
    expect(screen.getByText(/Estimated from cloud base/)).toBeVisible();
    expect(screen.getByTestId('airspace-status')).toBeVisible();
    // Without a key the notice stays, even with the airspace layer switched off.
    act(() => useForecastStore.getState().toggleLayer('airspace'));
    expect(screen.getByTestId('airspace-status')).toHaveTextContent('OpenAIP');
  });

  it('offers to try again only when loading failed', () => {
    const reload = vi.fn(async () => undefined);
    useForecastStore.setState({ reload });
    render(<TimeDock />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    act(() =>
      useForecastStore.setState({ status: 'error', error: { kind: 'down', detail: 'HTTP 500' } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reports a missing hour', () => {
    useForecastStore.setState({ hour: 7 });
    render(<TimeDock />);
    expect(screen.getByTestId('forecast-status')).toHaveTextContent('No forecast for this hour');
  });

  it('says what went wrong and what to do, not what the server said', () => {
    render(<TimeDock />);
    const fail = (kind: FailureKind, detail: string) =>
      act(() => useForecastStore.setState({ status: 'error', error: { kind, detail } }));
    fail('day', 'Daily API request limit exceeded. Please try again tomorrow.');
    expect(screen.getByTestId('day-headline')).toHaveTextContent('Forecast unavailable');
    expect(screen.getByRole('alert')).toHaveTextContent(/used up\. Try again tomorrow/);
    fail('down', 'HTTP 502');
    expect(screen.getByRole('alert')).toHaveTextContent('The weather service does not answer.');
    expect(document.body).not.toHaveTextContent('502');
    // Zoomed out too far: nothing failed, and the area before is not what the map shows.
    act(() => useForecastStore.setState({ status: 'zoomIn', error: null }));
    expect(screen.getByTestId('day-headline')).toHaveTextContent('Zoom in for a forecast');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is translated to German', async () => {
    await i18n.changeLanguage('de');
    useUiStore.setState({ layersOpen: true });
    render(
      <>
        <TimeDock />
        <LayerSheet />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Heute' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wolken' })).toBeInTheDocument();
  });
});

describe('WeatherWarnings', () => {
  it('stays hidden on a calm morning and warns in the evening', () => {
    const { rerender } = render(<WeatherWarnings />);
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => useForecastStore.setState({ hour: 19 }));
    rerender(<WeatherWarnings />);
    expect(screen.getByRole('alert')).toHaveTextContent('Precipitation');
    expect(screen.getByRole('alert')).toHaveTextContent('Overdevelopment');
  });
});
