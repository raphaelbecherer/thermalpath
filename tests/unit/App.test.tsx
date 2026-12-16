import { render, screen, fireEvent } from '@testing-library/react';
import '../../src/i18n';
import i18n from '../../src/i18n';

vi.mock('../../src/map/MapView', () => {
  const MapView = () => <div data-testid="map" />;
  return { MapView, default: MapView };
});

import { App } from '../../src/app/App';

beforeAll(async () => {
  await i18n.changeLanguage('en');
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

  it('opens the About dialog with data attributions', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Open-Meteo');
    expect(screen.getByRole('dialog')).toHaveTextContent('OpenAIP');
  });
});
