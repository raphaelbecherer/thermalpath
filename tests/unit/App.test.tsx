import { render, screen, fireEvent } from '@testing-library/react';
import '../../src/i18n';
import i18n from '../../src/i18n';

vi.mock('../../src/map/MapView', () => ({ MapView: () => <div data-testid="map" /> }));

import { App } from '../../src/app/App';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

describe('App shell', () => {
  it('shows the persistent disclaimer and the map by default', () => {
    render(<App />);
    expect(screen.getByRole('note')).toHaveTextContent(/estimates, not guarantees/);
    expect(screen.getByTestId('map')).toBeInTheDocument();
  });

  it('switches tabs via the bottom tab bar', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.querySelectorAll('button')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the About dialog with data attributions', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Open-Meteo');
    expect(screen.getByRole('dialog')).toHaveTextContent('OpenAIP');
  });
});
