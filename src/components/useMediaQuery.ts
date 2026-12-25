import { useCallback, useSyncExternalStore } from 'react';

/** Live result of a CSS media query; false where media queries are unavailable (tests). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const m = window.matchMedia?.(query);
      m?.addEventListener('change', onChange);
      return () => m?.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

/** Wide screens: navigation rail, docked side panel and a floating time dock (lg). */
export const useDesktop = () => useMediaQuery('(min-width: 1024px)');
