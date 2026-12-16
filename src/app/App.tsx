import { useUiStore } from '../store/uiStore';
import { BottomTabBar } from '../components/BottomTabBar';
import { Disclaimer } from '../components/Disclaimer';
import { AboutDialog } from '../components/AboutDialog';
import { MapPage } from './MapPage';
import { PlaceholderPage } from './PlaceholderPage';

export function App() {
  const tab = useUiStore((s) => s.tab);

  return (
    <div className="flex h-full flex-col">
      <Disclaimer />
      <main className="relative min-h-0 flex-1">
        {/* Keep the map mounted so switching tabs doesn't reload tiles. Plan uses the map too. */}
        <div className={tab === 'map' || tab === 'plan' ? 'absolute inset-0' : 'hidden'}>
          <MapPage />
        </div>
        {(tab === 'learn' || tab === 'fly') && <PlaceholderPage tab={tab} />}
      </main>
      <BottomTabBar />
      <AboutDialog />
    </div>
  );
}
