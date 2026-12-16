import { usePwaStore, type InstallPromptEvent } from '../store/pwaStore';
import { useForecastStore } from '../store/forecastStore';
import { useSitesStore } from '../store/sitesStore';
import { isStandalone } from './detect';

declare global {
  interface Window {
    /** Set once the service worker is registered (E2E tests). */
    __thermalpathSwRegistered?: boolean;
  }
}

/**
 * Service worker registration (prompt for updates), install prompt capture and online/offline
 * tracking. Called once from main.tsx; not part of <App/> so component tests stay SW-free.
 */
export function initPwa(): void {
  const pwa = usePwaStore.getState();
  pwa.set({ standalone: isStandalone() });

  window.addEventListener('beforeinstallprompt', (e) => {
    // Keep the event and show our own install button instead of the mini-infobar.
    e.preventDefault();
    usePwaStore.getState().set({ installEvent: e as InstallPromptEvent });
  });
  window.addEventListener('appinstalled', () =>
    usePwaStore.getState().set({ installEvent: null, standalone: true }),
  );

  const onConnectivity = () => {
    const online = navigator.onLine !== false;
    usePwaStore.getState().set({ online });
    if (!online) return;
    // Back online: replace saved forecasts with current ones.
    const f = useForecastStore.getState();
    if (f.staleSince !== null || f.status === 'error') void f.reload();
    const s = useSitesStore.getState();
    if (s.forecasts?.staleSince || s.forecastStatus === 'error') {
      useSitesStore.setState({ forecastStatus: 'idle' });
      void s.loadForecasts(f.date);
    }
  };
  window.addEventListener('online', onConnectivity);
  window.addEventListener('offline', onConnectivity);

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh: () => usePwaStore.getState().set({ needRefresh: true }),
      onOfflineReady: () => usePwaStore.getState().set({ offlineReady: true }),
      // Blocked or unsupported (private mode, some embedded browsers): the app works online.
      onRegisterError: () => undefined,
      onRegisteredSW: (_url, reg) => {
        window.__thermalpathSwRegistered = true;
        // Look for a new version hourly while the app stays open.
        if (reg) setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
      },
    });
    usePwaStore.getState().set({ updateSW: () => updateSW(true) });
  });
}
