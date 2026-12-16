import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import { LearnPanel } from '../../src/components/learn/LearnPanel';
import { useLearnStore } from '../../src/store/learnStore';
import { useHotspotStore } from '../../src/store/hotspotStore';
import localText from '../fixtures/igc/local-gps-only.igc?raw';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  // No network in unit tests: the flight-day forecast fails and the panel says so.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  useLearnStore.getState().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LearnPanel', () => {
  it('uploads an IGC file and shows stats, thermals and hotspot data', async () => {
    render(<LearnPanel />);
    const input = screen.getByTestId('igc-input');
    const file = new File([localText], 'local.igc', { type: 'application/octet-stream' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await waitFor(() => expect(screen.getByTestId('learn-stats')).toBeInTheDocument());
    expect(screen.getByTestId('learn-flight')).toHaveTextContent('Jane Example');
    expect(screen.getByTestId('learn-flight')).toHaveTextContent('GPS (no baro sensor)');
    const list = screen.getByTestId('learn-thermals');
    expect(within(list).getAllByRole('button')).toHaveLength(2);

    // Tap a thermal: it is selected (and the map flies to it).
    fireEvent.click(screen.getByRole('button', { name: 'Show thermal 2 on the map' }));
    expect(useLearnStore.getState().selectedThermal).toBe(1);
    expect(useLearnStore.getState().focus).not.toBeNull();

    // Offline: the comparison degrades with a message, the analysis stays.
    await waitFor(() => expect(screen.getByTestId('learn-fc-error')).toBeInTheDocument());

    // Personal hotspots: the flight was stored; clearing asks first.
    await waitFor(() =>
      expect(screen.getByTestId('learn-hotspots-summary')).toHaveTextContent('1 flight(s), 2'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear my hotspot data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(useHotspotStore.getState().flights).toHaveLength(0));
    expect(screen.getByTestId('learn-hotspots-summary')).toHaveTextContent('No flights stored');
  });

  it('reports files that are not IGC', async () => {
    render(<LearnPanel />);
    const file = new File(['hello'], 'notes.txt');
    await act(async () => {
      fireEvent.change(screen.getByTestId('igc-input'), { target: { files: [file] } });
    });
    await waitFor(() =>
      expect(screen.getByTestId('learn-error')).toHaveTextContent('not an IGC file'),
    );
  });
});
