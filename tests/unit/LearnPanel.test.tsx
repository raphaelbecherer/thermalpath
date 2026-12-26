import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComparisonResult } from '../../src/app/learn/runComparison';
import i18n from '../../src/i18n';
import { LearnPanel } from '../../src/components/learn/LearnPanel';
import { useLearnStore } from '../../src/store/learnStore';
import { useHotspotStore } from '../../src/store/hotspotStore';
import { useMapStore } from '../../src/store/mapStore';
import { mockViewport } from './helpers/viewport';
import localText from '../fixtures/igc/local-gps-only.igc?raw';

const learn = () => useLearnStore.getState();
const flight = () => new File([localText], 'local.igc', { type: 'application/octet-stream' });
async function choose(file: File) {
  await act(async () => {
    fireEvent.change(screen.getByTestId('igc-input'), { target: { files: [file] } });
  });
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  // No network in unit tests: the flight-day forecast fails and the panel says so.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  learn().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LearnPanel', () => {
  it('opens an IGC file and shows its figures, thermals and hotspots', async () => {
    render(<LearnPanel />);
    await choose(flight());
    const stats = await screen.findByTestId('learn-stats');
    expect(stats).toHaveTextContent(/^Duration\d\dmin/);
    expect(stats).toHaveTextContent('3 turnpoints');

    // The rest of the figures are folded away.
    const details = screen.getByTestId('learn-flight');
    expect(details).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Flight details/ }));
    expect(details).toBeVisible();
    expect(details).toHaveTextContent('Jane Example');
    expect(details).toHaveTextContent('GPS (no baro sensor)');
    expect(details).toHaveTextContent('local.igc');

    // Tap a thermal: it is selected and the map flies to it; tap again for the whole flight.
    const rows = within(screen.getByTestId('learn-thermals')).getAllByRole('button');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveAccessibleName(
      /^Show thermal 2 on the map: \d\d:\d\d, \+\d\.\d m\/s, \d+ m in \d+ min$/,
    );
    fireEvent.click(rows[1]!);
    expect(rows[1]).toHaveAttribute('aria-pressed', 'true');
    expect(learn().selected).toEqual({ kind: 'thermal', i: 1 });
    expect(learn().focus).toMatchObject({ lat: learn().analysis!.thermals[1]!.lat });
    const fits = learn().fit!.seq;
    fireEvent.click(screen.getByRole('button', { name: 'Show whole flight' }));
    expect(learn().selected).toBeNull();
    expect(learn().fit!.seq).toBeGreaterThan(fits);

    // The flight was stored for the personal hotspots; deleting them asks first.
    const summary = screen.getByTestId('learn-hotspots-summary');
    await waitFor(() => expect(summary).toHaveTextContent('1 flight, 2 thermals.'));
    expect(summary).toHaveTextContent('This flight is included.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete my hotspots' }));
    expect(useHotspotStore.getState().flights).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(useHotspotStore.getState().flights).toHaveLength(0));
    expect(summary).toHaveTextContent('No flights stored');
  });

  it('keeps the flight when its forecast fails, and tries again on request', async () => {
    const asked = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', asked);
    render(<LearnPanel />);
    await choose(flight());
    expect(await screen.findByTestId('learn-fc-error')).toHaveTextContent(
      'The forecast for this day could not be loaded.',
    );
    expect(screen.getByTestId('learn-stats')).toBeInTheDocument();
    const before = asked.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(asked.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByTestId('learn-fc-error')).toBeInTheDocument();
  });

  it('names the file it cannot read and keeps the flight that is open', async () => {
    render(<LearnPanel />);
    await choose(new File(['hello'], 'notes.txt'));
    const error = await screen.findByTestId('learn-error');
    expect(error).toHaveTextContent('notes.txt');
    expect(error).toHaveTextContent('not an IGC file');

    await choose(flight());
    expect(screen.queryByTestId('learn-error')).toBeNull();
    await choose(new File(['hello'], 'notes.txt'));
    expect(await screen.findByTestId('learn-error')).toBeInTheDocument();
    expect(screen.getByTestId('learn-stats')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close message' }));
    expect(screen.queryByTestId('learn-error')).toBeNull();
  });

  it('opens the sample, says that it is simulated and keeps it out of the hotspots', async () => {
    await act(() => useHotspotStore.getState().clear());
    render(<LearnPanel />);
    expect(screen.getByTestId('learn-sample')).toHaveTextContent('Simulated');
    fireEvent.click(screen.getByTestId('learn-sample'));
    await screen.findByTestId('learn-stats');
    expect(screen.getByText('Simulated flight, not added to your hotspots.')).toBeVisible();
    await waitFor(() => expect(learn().fc.status).not.toBe('loading'));
    expect(useHotspotStore.getState().flights).toHaveLength(0);
    // A flight of one's own replaces it and is added.
    await choose(flight());
    expect(screen.queryByText(/Simulated flight/)).toBeNull();
    await waitFor(() => expect(useHotspotStore.getState().flights).toHaveLength(1));
    await act(() => useHotspotStore.getState().clear());
  });

  it('says for as long as a route is suggested that airspace was not checked', async () => {
    render(<LearnPanel />);
    await choose(flight());
    await screen.findByTestId('learn-fc-error');
    expect(screen.queryByTestId('learn-airspace')).toBeNull();
    const result = { missed: [], plan: { best: { polyline: [] } } } as unknown;
    act(() => useLearnStore.setState({ result: result as ComparisonResult }));
    expect(screen.getByTestId('learn-airspace')).toHaveTextContent('airspace not checked');
    // Neither hiding the route on the map nor folding the panel takes it away.
    act(() => learn().toggleLayer('route'));
    expect(screen.getByTestId('learn-airspace')).toBeVisible();
    act(() => learn().toggleLayer('route'));
  });

  it('shows the altitude chart in the panel on phones, tied to the map', async () => {
    mockViewport(390);
    render(<LearnPanel />);
    await choose(flight());
    const chart = await screen.findByTestId('learn-profile');
    expect(chart).toHaveTextContent('Total climb');
    const slider = within(chart).getByRole('slider', { name: 'Position along the flight' });
    fireEvent.change(slider, { target: { value: '100' } });
    const p = learn().profile!.points[100]!;
    expect(useMapStore.getState().probe).toMatchObject({ lat: p.lat, lon: p.lon });
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringMatching(/^\d\d:\d\d, \d+ m/));
    expect(chart).toHaveTextContent('Above terrain');
    // Choosing a thermal names it above the chart.
    act(() => useMapStore.getState().setProbe(null));
    act(() => learn().select({ kind: 'thermal', i: 0 }));
    expect(within(chart).getByRole('heading')).toHaveTextContent('Thermal 1');
    expect(chart).toHaveTextContent('Gain');
  });
});
