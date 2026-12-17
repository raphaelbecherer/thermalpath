import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { BottomTabBar } from '../components/BottomTabBar';
import { Disclaimer } from '../components/Disclaimer';
import { PwaPrompts } from '../components/PwaPrompts';
import { MapPage } from './MapPage';

// Fly mode (routing, GPS, speech) is only needed on the Fly tab.
const FlyPage = lazy(() => import('./fly/FlyPage'));
// Shown rarely (first run, About): not in the main chunk.
const AboutDialog = lazy(() =>
  import('../components/AboutDialog').then((m) => ({ default: m.AboutDialog })),
);
const WelcomeScreen = lazy(() =>
  import('../components/WelcomeScreen').then((m) => ({ default: m.WelcomeScreen })),
);

/** Browser UI colour per theme (matches --color-surface / --color-bg). */
const THEME_COLOR = { dark: '#0c1a25', light: '#f3f0ea' } as const;

export function App() {
  const tab = useUiStore((s) => s.tab);
  const aboutOpen = useUiStore((s) => s.aboutOpen);
  const welcomeOpen = useUiStore((s) => s.welcomeOpen);
  const theme = useUiStore((s) => s.theme);
  const { i18n } = useTranslation();
  // Fly mode is always dark (sunlight readability comes from contrast, not a light background).
  const effective = tab === 'fly' ? 'dark' : theme;

  useEffect(() => {
    const root = document.documentElement;
    if (effective === 'light') root.dataset.theme = 'light';
    else delete root.dataset.theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOR[effective]);
  }, [effective]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  return (
    <div className="flex h-full flex-col bg-bg text-text">
      <Disclaimer />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative min-h-0 flex-1">
          {/* Keep the map mounted so switching tabs doesn't reload tiles. Plan and Learn use it
              too; Fly keeps it hidden (no map rendering in flight) but reuses its forecast and
              terrain. */}
          <div className={tab === 'fly' ? 'hidden' : 'absolute inset-0'}>
            <MapPage />
          </div>
          {tab === 'fly' && (
            <div className="absolute inset-0" data-theme="dark">
              <Suspense fallback={<div className="h-full bg-hud-bg" />}>
                <FlyPage />
              </Suspense>
            </div>
          )}
        </main>
        <BottomTabBar />
      </div>
      <Suspense fallback={null}>
        {aboutOpen && <AboutDialog />}
        {welcomeOpen && <WelcomeScreen />}
      </Suspense>
      <PwaPrompts />
    </div>
  );
}
