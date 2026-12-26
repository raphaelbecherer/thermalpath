import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { BottomTabBar } from '../components/BottomTabBar';
import { Disclaimer } from '../components/Disclaimer';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { Failed } from '../components/ui/Failed';
import { MapPage } from './MapPage';

// Fly mode (routing, GPS, speech) is only needed on the Fly tab.
const FlyPage = lazy(() => import('./fly/FlyPage'));
// Shown rarely (first run, settings): not in the main chunk.
const AboutDialog = lazy(() =>
  import('../components/AboutDialog').then((m) => ({ default: m.AboutDialog })),
);
const WelcomeScreen = lazy(() =>
  import('../components/WelcomeScreen').then((m) => ({ default: m.WelcomeScreen })),
);

/** Browser UI colour per theme (--color-bg). */
const THEME_COLOR = { dark: '#0a0e12', light: '#f3f5f6' } as const;

/** Where the settings would open, when their code did not arrive. */
function SettingsFailed() {
  const { t } = useTranslation();
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4">
      <Failed
        title={t('common.failed')}
        hint={t('common.failedHint')}
        onClose={() => setAboutOpen(false)}
        className="surface w-full max-w-sm"
      />
    </div>
  );
}

/** Last resort when the app itself failed; the disclaimer stays (CLAUDE.md). */
export function AppFailed() {
  const { t } = useTranslation();
  return (
    <div className="flex h-full flex-col bg-bg text-text">
      <Disclaimer />
      <Failed title={t('common.appFailed')} hint={t('common.failedHint')} className="flex-1" />
    </div>
  );
}

export function App() {
  const tab = useUiStore((s) => s.tab);
  const aboutOpen = useUiStore((s) => s.aboutOpen);
  const welcomeOpen = useUiStore((s) => s.welcomeOpen);
  const theme = useUiStore((s) => s.theme);
  const { t, i18n } = useTranslation();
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
        <main className="relative min-h-0 min-w-0 flex-1">
          {/* Keep the map mounted so switching tabs doesn't reload tiles. Plan and Learn use it
              too; Fly keeps it hidden (no map rendering in flight) but reuses its forecast and
              terrain. */}
          <div className={tab === 'fly' ? 'hidden' : 'absolute inset-0'}>
            <MapPage />
          </div>
          {tab === 'fly' && (
            <div className="absolute inset-0" data-theme="dark">
              <ErrorBoundary
                fallback={() => (
                  <Failed
                    title={t('common.failed')}
                    hint={t('common.failedHint')}
                    className="h-full bg-hud-bg text-text"
                  />
                )}
              >
                <Suspense fallback={<div className="h-full bg-hud-bg" />}>
                  <FlyPage />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}
        </main>
        <BottomTabBar />
      </div>
      {aboutOpen && (
        <ErrorBoundary fallback={() => <SettingsFailed />}>
          <Suspense fallback={null}>
            <AboutDialog />
          </Suspense>
        </ErrorBoundary>
      )}
      {welcomeOpen && (
        // Without its greeting the app is simply there.
        <ErrorBoundary fallback={() => null}>
          <Suspense fallback={null}>
            <WelcomeScreen />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
