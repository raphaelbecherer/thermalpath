import { act, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { DayPanel } from '../../src/components/day/DayPanel';
import { TimeDock } from '../../src/components/dock/TimeDock';
import { SiteCard } from '../../src/components/sites/SiteCard';
import { assembleGrid, asLocationArray, type BBox } from '../../src/lib/forecast';
import { parseSites } from '../../src/lib/sites';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import { useForecastStore, type View } from '../../src/store/forecastStore';
import { useSitesStore } from '../../src/store/sitesStore';
import { useTerrainStore } from '../../src/store/terrainStore';
import sitesFile from '../../public/data/sites.json';

const DATES = ['2026-06-15', '2026-06-16', '2026-06-17'];
const area: BBox = [13.55, 47.75, 13.65, 47.85];
const view: View = { bbox: area, zoom: 10 };
const forecast = assembleGrid(
  { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 },
  asLocationArray(fixture),
  'icon_d2',
  0,
);
const terrain = buildTerrainGrid(cellGridSpec(area, 500, 10_000)!, () => 900);

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useForecastStore.setState({
    dates: DATES,
    date: DATES[0]!,
    hour: 13,
    status: 'loading',
    view,
    forecast: null,
    comparison: null,
    selected: null,
    error: null,
  });
  useTerrainStore.setState({ terrain: null, source: null, view: null });
  useSitesStore.setState({
    sites: parseSites(sitesFile).file!.sites,
    sitesStatus: 'ready',
    forecastStatus: 'idle',
    forecasts: null,
    selectedId: null,
  });
});

describe('while the first forecast loads', () => {
  it('nothing on the page claims that there is none', () => {
    render(
      <>
        <DayPanel />
        <TimeDock docked />
      </>,
    );
    const calm = () => expect(document.body).not.toHaveTextContent(/No forecast/);
    calm();
    // The forecast is there, the terrain it is combined with is not.
    act(() => useForecastStore.setState({ status: 'ready', forecast }));
    calm();
    expect(screen.queryByTestId('day-headline')).toBeNull();
    // The launch sites follow.
    act(() => useSitesStore.setState({ forecastStatus: 'loading' }));
    calm();
    expect(screen.getByTestId('sites-status')).toHaveTextContent('Loading site forecasts');

    act(() => useTerrainStore.setState({ terrain, source: 'dem', view }));
    expect(screen.getByTestId('day-headline')).toHaveTextContent(/thermals/);
    calm();
    // Now it is true.
    act(() =>
      useSitesStore.setState({
        forecastStatus: 'error',
        forecastError: { kind: 'minute', detail: 'Too many concurrent requests' },
      }),
    );
    expect(screen.getByTestId('sites-status')).toHaveTextContent(
      'The sites are not rated. The weather service is busy. Try again in a minute.',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('a launch site chosen meanwhile shows that its figures are coming', () => {
    const site = useSitesStore.getState().sites[0]!;
    useSitesStore.setState({ selectedId: site.id });
    render(<SiteCard />);
    const card = screen.getByTestId('site-card');
    expect(card).toHaveTextContent(site.name);
    expect(within(card).getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/No (good|forecast)/);
  });
});

describe('when the forecast could not be loaded', () => {
  it('says so once, with one button to try again', () => {
    const error = { kind: 'down', detail: 'HTTP 500' } as const;
    useForecastStore.setState({ status: 'error', error });
    useSitesStore.setState({ forecastStatus: 'error', forecastError: error });
    const reload = vi.spyOn(useForecastStore.getState(), 'reload').mockResolvedValue();
    render(
      <>
        <DayPanel />
        <TimeDock docked />
      </>,
    );
    expect(screen.getByTestId('day-headline')).toHaveTextContent('Forecast unavailable');
    expect(screen.getAllByText(/The weather service does not answer/)).toHaveLength(1);
    // The figures would be nothing but dashes.
    expect(screen.getByTestId('day-insight')).not.toHaveTextContent('Climb');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });
});

describe('after moving the map', () => {
  it('the figures of the area before stay until forecast and terrain are both there', () => {
    act(() => {
      useForecastStore.setState({ status: 'ready', forecast });
      useTerrainStore.setState({ terrain, source: 'dem', view });
    });
    render(<DayPanel />);
    const figures = () => screen.getByTestId('day-insight').querySelector('dl')!.textContent;
    const before = figures();
    expect(before).toMatch(/\dm\/s/);

    // Another area whose forecast is much weaker: over the old terrain it would be nonsense.
    const next: View = { bbox: [13.56, 47.76, 13.64, 47.84], zoom: 10.3 };
    const weak = {
      ...forecast,
      values: {
        ...forecast.values,
        sensible_heat_flux: forecast.values.sensible_heat_flux!.map((x) => x * 0.2),
      },
    };
    act(() => useForecastStore.setState({ status: 'ready', view: next, forecast: weak }));
    expect(figures()).toBe(before);
    act(() => useTerrainStore.setState({ terrain, source: 'dem', view: next }));
    expect(figures()).not.toBe(before);
  });
});
