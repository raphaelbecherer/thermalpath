import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaStore } from '../store/pwaStore';
import { isIosSafari } from '../pwa/detect';

const IOS_HINT_KEY = 'thermalpath.iosHintDismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

const btn = 'min-h-11 rounded-lg px-3 text-sm font-semibold';

/** Update prompt, offline-ready note, install button and the iOS "Add to Home Screen" hint. */
export function PwaPrompts() {
  const { t } = useTranslation();
  const s = usePwaStore();
  const [iosDismissed, setIosDismissed] = useState(readDismissed);
  const ios =
    typeof navigator !== 'undefined' &&
    isIosSafari(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const showIos = ios && !s.standalone && !iosDismissed;

  if (!s.needRefresh && !s.offlineReady && !s.installEvent && !showIos) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex flex-col items-center gap-2 px-3">
      {s.needRefresh && (
        <div
          role="alert"
          data-testid="pwa-update"
          className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white shadow-2xl ring-2 ring-orange-500"
        >
          <span className="flex-1">{t('pwa.updateAvailable')}</span>
          <button
            type="button"
            className={`${btn} bg-orange-500 text-slate-950`}
            onClick={() => void s.updateSW?.()}
          >
            {t('pwa.reload')}
          </button>
          <button
            type="button"
            className={`${btn} bg-slate-700`}
            onClick={() => s.set({ needRefresh: false })}
          >
            {t('pwa.later')}
          </button>
        </div>
      )}
      {s.offlineReady && !s.needRefresh && (
        <div
          role="status"
          className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white shadow-2xl"
        >
          <span className="flex-1">{t('pwa.offlineReady')}</span>
          <button
            type="button"
            className={`${btn} bg-slate-700`}
            onClick={() => s.set({ offlineReady: false })}
          >
            {t('pwa.ok')}
          </button>
        </div>
      )}
      {s.installEvent && (
        <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white shadow-2xl">
          <span className="flex-1">{t('pwa.installText')}</span>
          <button
            type="button"
            className={`${btn} bg-orange-500 text-slate-950`}
            onClick={() => {
              const e = s.installEvent;
              s.set({ installEvent: null });
              void e?.prompt().catch(() => undefined);
            }}
          >
            {t('pwa.install')}
          </button>
          <button
            type="button"
            className={`${btn} bg-slate-700`}
            onClick={() => s.set({ installEvent: null })}
          >
            {t('pwa.later')}
          </button>
        </div>
      )}
      {showIos && (
        <div
          data-testid="ios-install-hint"
          className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white shadow-2xl"
        >
          <span className="flex-1">{t('pwa.iosHint')}</span>
          <button
            type="button"
            className={`${btn} bg-slate-700`}
            onClick={() => {
              setIosDismissed(true);
              try {
                localStorage.setItem(IOS_HINT_KEY, '1');
              } catch {
                // Private mode: hide for this session only.
              }
            }}
          >
            {t('pwa.ok')}
          </button>
        </div>
      )}
    </div>
  );
}
