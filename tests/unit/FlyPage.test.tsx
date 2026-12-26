import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import i18n from '../../src/i18n';
import FlyPage from '../../src/app/fly/FlyPage';
import { useFlyArea } from '../../src/app/fly/hooks';
import { BottomTabBar } from '../../src/components/BottomTabBar';
import * as view from '../../src/app/fly/view';
import { useFlyStore } from '../../src/store/flyStore';
import { useForecastStore } from '../../src/store/forecastStore';
import { usePlanStore } from '../../src/store/planStore';
import { useUiStore } from '../../src/store/uiStore';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  sessionStorage.clear();
  useFlyStore.setState({ ack: false, source: null, fixes: [], decision: null, gpsError: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const addFixes = (n = 10) =>
  act(() => {
    for (let i = 0; i < n; i++)
      useFlyStore.getState().addFix({
        time: 1_000_000 + i * 1000,
        lat: 47.8,
        lon: 13.7 + i * 0.0001,
        alt: 1500 + 2 * i,
        altAccuracy: 8,
      });
  });

/** The display with everything known: 2.4 km to a thermal ahead on the left, well in reach. */
function showTarget(over: Partial<view.FlyView> = {}) {
  const base: view.FlyView = {
    fix: { time: 0, lat: 47.8, lon: 13.7, alt: 1800, altAccuracy: 8 },
    altM: 1800,
    varioMs: -1.24,
    track: null,
    heading: 90,
    headingSource: 'gps',
    target: {
      id: 'a',
      kind: 'thermal',
      lat: 47.82,
      lon: 13.7,
      climbMs: 2.1,
      confidence: 0.8,
      liveBoosted: false,
    },
    distanceM: 2440,
    bearingDeg: 359.7,
    arrowDeg: -90.3,
    glide: {
      reachable: true,
      distanceM: 2440,
      bearingDeg: 0,
      timeS: 245,
      arrivalAltM: 1500,
      arrivalAglM: 344,
      minClearanceM: 200,
    },
    margin: 'green',
    dataReady: true,
    airspaceGap: null,
    airspaceInside: [],
    gpsLostS: null,
  };
  vi.spyOn(view, 'flyView').mockReturnValue({ ...base, ...over });
  useFlyStore.setState({ ack: true, source: 'gps' });
  // A GPS that says nothing more.
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: { watchPosition: () => 1, clearWatch: () => undefined },
  });
  return render(<FlyPage />);
}

describe('before the flight', () => {
  it('asks for the disclaimer once per session, then offers GPS or the demo', () => {
    render(<FlyPage />);
    const dialog = screen.getByRole('alertdialog', {
      name: 'Fly mode is NOT a certified flight instrument.',
    });
    expect(dialog).toHaveTextContent('does not replace a variometer');
    fireEvent.click(screen.getByRole('button', { name: 'I understand' }));
    expect(sessionStorage.getItem('thermalpath.fly.ack')).toBe('1');
    expect(screen.getByRole('button', { name: 'Start with GPS' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Demo flight/ })).toBeInTheDocument();
  });

  it('says what is missing without geolocation and offers the demo right there', () => {
    useFlyStore.setState({ ack: true });
    render(<FlyPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
    // Not "waiting": no position will come.
    expect(screen.getByTestId('fly-no-target')).toHaveTextContent(
      'This browser has no geolocation.',
    );
    expect(screen.getAllByText('This browser has no geolocation.')).toHaveLength(1);
    expect(screen.getByTestId('fly-live')).toHaveTextContent('Live pilot data not configured');
    expect(screen.getByTestId('fly-vario')).toHaveTextContent('GPS vario, delayed');
    expect(screen.getByTestId('fly-altitude')).toHaveTextContent(/^GPS altitude–$/);
    expect(screen.getByTestId('fly-airspace-gap')).toHaveTextContent('Airspace NOT checked');
    fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
    expect(useFlyStore.getState().source).toBe('demo');
    expect(screen.getByTestId('fly-demo-banner')).toHaveTextContent('DEMO');
  });
});

describe('in-flight display', () => {
  it('shows altitude and the GPS vario from fixes', () => {
    useFlyStore.setState({ ack: true, source: 'demo' });
    render(<FlyPage />);
    addFixes();
    expect(screen.getByTestId('fly-altitude')).toHaveTextContent('1518 m');
    expect(screen.getByTestId('fly-altitude')).toHaveTextContent('±8 m');
    expect(screen.getByTestId('fly-vario')).toHaveTextContent('+2.0 m/s');
    expect(screen.getByTestId('fly-demo-banner')).toHaveTextContent('not your position');
    // Battery saver hides the radar.
    expect(screen.getByTestId('fly-radar')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('fly-battery'));
    expect(screen.queryByTestId('fly-radar')).toBeNull();
    useFlyStore.getState().setBatterySaver(false);
  });

  it('puts direction, distance, climb and glide in words and figures', async () => {
    const { rerender } = showTarget();
    expect(screen.getByTestId('fly-target')).toHaveTextContent('Next thermal');
    expect(screen.getByTestId('fly-distance')).toHaveTextContent('2.4 km');
    expect(screen.getByTestId('fly-bearing')).toHaveTextContent('360° N');
    expect(screen.getByTestId('fly-climb')).toHaveTextContent('+2.1 m/s');
    expect(screen.getByTestId('fly-margin')).toHaveTextContent('Glide marginOK');
    expect(screen.getByTestId('fly-arrival')).toHaveTextContent('340 m');
    expect(screen.getByTestId('fly-arrow')).toHaveAttribute('data-rotation', '-90');
    await act(() => i18n.changeLanguage('de'));
    rerender(<FlyPage />);
    expect(screen.getByTestId('fly-distance')).toHaveTextContent('2,4 km');
    expect(screen.getByTestId('fly-vario')).toHaveTextContent('−1,2 m/s');
    await act(() => i18n.changeLanguage('en'));
  });

  it('says plainly when the glide does not get there', () => {
    const glide = { reachable: false, arrivalAglM: NaN, timeS: Infinity } as view.FlyView['glide'];
    showTarget({ margin: 'red', glide });
    expect(screen.getByTestId('fly-margin')).toHaveTextContent('NOT safe');
    expect(screen.getByTestId('fly-margin')).toHaveTextContent('Not reachable against the wind');
  });

  it('names a goal and shows the time to it instead of a climb', () => {
    const goal = { id: 'g', kind: 'goal', name: 'Loser', lat: 47.7, lon: 13.8 } as const;
    showTarget({ target: { ...goal, climbMs: null, confidence: null, liveBoosted: false } });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Goal: Loser');
    expect(screen.queryByTestId('fly-climb')).toBeNull();
    expect(screen.getByText('Glide time').parentElement).toHaveTextContent('4 min');
  });

  it('points out when it no longer follows the plan, and when north is up', () => {
    const point = (lat: number) => ({ lat, lon: 13.7, name: 'P', altitude: 900 });
    usePlanStore.setState({ launch: point(47.8), points: [point(47.9)] });
    useFlyStore.setState({ plan: 'current' });
    showTarget({ heading: null, headingSource: 'none' });
    expect(screen.getByTestId('fly-mode')).toHaveTextContent('No route to the goal from here.');
    expect(screen.getByTestId('fly-mode')).toHaveClass('hud-note-warn');
    expect(screen.getByTestId('fly-target')).toHaveTextContent('North is up');
    usePlanStore.setState({ launch: null, points: [] });
    useFlyStore.setState({ plan: 'none' });
  });

  it('keeps every warning above the instrument', () => {
    showTarget({ airspaceInside: ['CTR Linz'], airspaceGap: 'notLoaded', gpsLostS: 21 });
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent);
    expect(alerts).toEqual([
      'Inside restricted airspace: CTR Linz',
      'GPS signal lost 21 s ago',
      'Airspace NOT checked (not loaded for this area)',
    ]);
    const view = screen.getByTestId('fly-hud').querySelector('.hud-view')!;
    for (const alert of screen.getAllByRole('alert')) expect(view).not.toContainElement(alert);
  });

  it('takes the room of the tab bar on phones, and leads back to the map', () => {
    const bar = render(<BottomTabBar />);
    const classes = () => bar.container.firstElementChild!.className.split(' ');
    expect(classes()).toContain('flex');
    const { unmount } = showTarget();
    // Hidden on phones; wide screens keep their rail.
    expect(classes()).toEqual(expect.arrayContaining(['hidden', 'lg:flex']));
    const keys = screen.getByRole('toolbar', { name: 'Fly mode controls' });
    fireEvent.click([...keys.querySelectorAll('button')].find((b) => b.textContent === 'Map')!);
    expect(useUiStore.getState().tab).toBe('map');
    expect(useFlyStore.getState().source).toBe('gps');
    unmount();
    expect(classes()).toContain('flex');
    expect(classes()).not.toContain('hidden');
  });
});

describe('the forecast in flight', () => {
  it('is asked for every minute again: it may have failed, or become old', () => {
    vi.useFakeTimers();
    const setView = vi.spyOn(useForecastStore.getState(), 'setView').mockReturnValue();
    useFlyStore.setState({ ack: true, source: 'gps' });
    addFixes(1);
    const { unmount } = renderHook(() => useFlyArea(true));
    expect(setView).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(setView).toHaveBeenCalledTimes(2);
    // For the same area; whether that loads anything is up to the store.
    expect(setView.mock.calls[1]).toEqual(setView.mock.calls[0]);
    unmount();
    vi.advanceTimersByTime(180_000);
    expect(setView).toHaveBeenCalledTimes(2);
  });
});
