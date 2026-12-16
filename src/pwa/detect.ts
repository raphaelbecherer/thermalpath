/** Browser/platform checks for the install UI. */

/**
 * iPhone/iPad Safari (incl. iPadOS reporting as a Mac with touch), where there is no install
 * prompt and the app is added via Share → Add to Home Screen.
 */
export function isIosSafari(ua: string, maxTouchPoints: number): boolean {
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  // Other iOS browsers (CriOS, FxiOS, EdgiOS) could not add to the home screen before iOS 16.4.
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

/** True when running as an installed app (home screen / standalone window). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
}
