import { render, screen, fireEvent } from '@testing-library/react';
import '../../src/i18n';
import i18n from '../../src/i18n';

vi.mock('../../src/map/MapView', () => {
  const MapView = () => <div data-testid="map" />;
  return { MapView, default: MapView };
});

import { App } from '../../src/app/App';
import { useUiStore } from '../../src/store/uiStore';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  useUiStore.setState({ welcomeOpen: false, aboutOpen: false, tab: 'map', theme: 'dark' });
});

describe('App shell', () => {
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
      await screen.findByRole('heading', { name: /Before you fly/ }, { timeout: 5000 }),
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

  it('switches to the sunlight theme, but keeps Fly dark', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sunlight theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Fly' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Sunlight theme' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('opens the About dialog with data attributions', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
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
