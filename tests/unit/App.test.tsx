import { act, render, screen, fireEvent, within } from '@testing-library/react';
import '../../src/i18n';
import i18n from '../../src/i18n';

const broken = vi.hoisted(() => ({ map: null as Error | null }));
vi.mock('../../src/map/MapView', () => {
  const MapView = () => {
    if (broken.map) throw broken.map;
    return <div data-testid="map" />;
  };
  return { MapView, default: MapView };
});

import { App } from '../../src/app/App';
import { useUiStore } from '../../src/store/uiStore';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  useUiStore.setState({
    welcomeOpen: false,
    aboutOpen: false,
    tab: 'map',
    themeSetting: 'dark',
    theme: 'dark',
  });
});

describe('App shell', () => {
  it('keeps working without the map, and says what is wrong', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    broken.map = Object.assign(new Error('WebGL2 is required'), { name: 'GPUInitializationError' });
    const first = render(<App />);
    const alert = await screen.findByText('The map could not be loaded');
    expect(alert.parentElement).toHaveTextContent(/WebGL 2 is switched off or not supported/);
    // Loading the app again would not bring WebGL.
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    expect(screen.getByRole('note')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Time' })).toBeInTheDocument();
    first.unmount();
    broken.map = new Error('Failed to fetch dynamically imported module');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Reload' })).toBeInTheDocument();
    broken.map = null;
    log.mockRestore();
  });

  it('shows the persistent disclaimer and the map by default', async () => {
    render(<App />);
    expect(screen.getByRole('note')).toHaveTextContent(/estimates, not guarantees/);
    expect(await screen.findByTestId('map')).toBeInTheDocument();
  });

  it('switches tabs via the bottom tab bar', async () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.querySelectorAll('button')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('heading', { name: 'Plan a route' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
    expect(await screen.findByRole('heading', { name: 'Learn from a flight' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fly' }));
    // Fly mode starts with the big disclaimer (once per session).
    expect(
      await screen.findByRole('heading', { name: /NOT a certified/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('shows the welcome screen on first run and remembers it', async () => {
    localStorage.removeItem('thermalpath.welcomeSeen');
    useUiStore.setState({ welcomeOpen: true });
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'ThermalPath' });
    expect(welcome).toHaveTextContent('Thermal forecast map');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('thermalpath.welcomeSeen')).toBe('1');
  });

  it('switches to the light theme in the settings, but keeps Fly dark', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    const settings = await screen.findByRole('dialog', { name: 'Settings' });
    expect(within(settings).getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(settings).getByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Fly' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    act(() => useUiStore.getState().setTheme('dark'));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('opens the settings with language and data attributions', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Open-Meteo');
    expect(screen.getByRole('dialog')).toHaveTextContent('OpenAIP');
    // Language switch.
    fireEvent.click(screen.getByRole('button', { name: 'Deutsch' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Datenquellen');
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
