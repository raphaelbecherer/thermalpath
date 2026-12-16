import { act, fireEvent, render, screen } from '@testing-library/react';
import i18n from '../../src/i18n';
import FlyPage from '../../src/app/fly/FlyPage';
import { useFlyStore } from '../../src/store/flyStore';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  sessionStorage.clear();
  useFlyStore.setState({ ack: false, source: null, fixes: [], decision: null, gpsError: null });
});

describe('Fly page', () => {
  it('asks for the disclaimer once per session, then offers GPS or the demo', () => {
    render(<FlyPage />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('NOT a certified flight instrument');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('does not replace a variometer');
    fireEvent.click(screen.getByRole('button', { name: /I understand/ }));
    expect(sessionStorage.getItem('thermalpath.fly.ack')).toBe('1');
    expect(screen.getByRole('button', { name: 'Use device GPS' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Demo/ })).toBeInTheDocument();
  });

  it('shows a clear message when the browser has no geolocation', () => {
    useFlyStore.setState({ ack: true });
    render(<FlyPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Use device GPS' }));
    expect(screen.getByTestId('fly-hud')).toHaveTextContent('This browser has no geolocation.');
    expect(screen.getByTestId('fly-no-target')).toHaveTextContent('Waiting for GPS');
    expect(screen.getByTestId('fly-live')).toHaveTextContent('Live pilot data not configured');
    expect(screen.getByTestId('fly-vario')).toHaveTextContent('GPS vario, delayed');
    expect(screen.getByTestId('fly-airspace-gap')).toHaveTextContent('Airspace NOT checked');
  });

  it('shows altitude and the GPS vario from fixes', () => {
    useFlyStore.setState({ ack: true, source: 'demo' });
    render(<FlyPage />);
    act(() => {
      for (let i = 0; i < 10; i++)
        useFlyStore.getState().addFix({
          time: 1_000_000 + i * 1000,
          lat: 47.8,
          lon: 13.7 + i * 0.0001,
          alt: 1500 + 2 * i,
        });
    });
    expect(screen.getByTestId('fly-altitude')).toHaveTextContent('1518');
    expect(screen.getByTestId('fly-vario')).toHaveTextContent('+2.0');
    expect(screen.getByTestId('fly-demo-banner')).toHaveTextContent('DEMO');
    // Battery saver hides the radar.
    expect(screen.getByTestId('fly-radar')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('fly-battery'));
    expect(screen.queryByTestId('fly-radar')).toBeNull();
    useFlyStore.getState().setBatterySaver(false);
  });
});
