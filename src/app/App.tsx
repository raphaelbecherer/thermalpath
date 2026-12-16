import { lazy, Suspense } from 'react';
import { useUiStore } from '../store/uiStore';
import { BottomTabBar } from '../components/BottomTabBar';
import { Disclaimer } from '../components/Disclaimer';
import { AboutDialog } from '../components/AboutDialog';
import { PwaPrompts } from '../components/PwaPrompts';
import { MapPage } from './MapPage';

// Fly mode (routing, GPS, speech) is only needed on the Fly tab.
const FlyPage = lazy(() => import('./fly/FlyPage'));

export function App() {
  const tab = useUiStore((s) => s.tab);

  return (
    <div className="flex h-full flex-col">
      <Disclaimer />
      <main className="relative min-h-0 flex-1">
        {/* Keep the map mounted so switching tabs doesn't reload tiles. Plan and Learn use it too;
            Fly keeps it hidden (no map rendering in flight) but reuses its forecast and terrain. */}
        <div className={tab === 'fly' ? 'hidden' : 'absolute inset-0'}>
          <MapPage />
        </div>
        {tab === 'fly' && (
          <div className="absolute inset-0">
            <Suspense fallback={<div className="h-full bg-black" />}>
              <FlyPage />
            </Suspense>
          </div>
        )}
      </main>
      <BottomTabBar />
      <AboutDialog />
      <PwaPrompts />
    </div>
  );
}
