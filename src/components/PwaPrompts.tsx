import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaStore } from '../store/pwaStore';
import { isIosSafari } from '../pwa/detect';
import { IconCheck, IconInstall, IconRefresh } from './ui/icons';

const IOS_HINT_KEY = 'thermalpath.iosHintDismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

/** Toast: icon, message, actions. */
function Toast({
  icon,
  children,
  actions,
  role,
  testId,
}: {
  icon: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  role?: 'alert' | 'status';
  testId?: string;
}) {
  return (
    <div
      role={role}
      data-testid={testId}
      className="panel pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-card py-2 pr-2 pl-3 text-sm shadow-modal ring-1 ring-border motion-safe:animate-sheet-in"
    >
      <span className="text-accent-text">{icon}</span>
      <span className="flex-1 leading-snug">{children}</span>
      <span className="flex shrink-0 gap-1.5">{actions}</span>
    </div>
  );
}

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
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-3 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:items-end">
      {s.needRefresh && (
        <Toast
          role="alert"
          testId="pwa-update"
          icon={<IconRefresh size={20} />}
          actions={
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void s.updateSW?.()}
              >
                {t('pwa.reload')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => s.set({ needRefresh: false })}
              >
                {t('pwa.later')}
              </button>
            </>
          }
        >
          {t('pwa.updateAvailable')}
        </Toast>
      )}
      {s.offlineReady && !s.needRefresh && (
        <Toast
          role="status"
          icon={<IconCheck size={20} />}
          actions={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => s.set({ offlineReady: false })}
            >
              {t('pwa.ok')}
            </button>
          }
        >
          {t('pwa.offlineReady')}
        </Toast>
      )}
      {s.installEvent && (
        <Toast
          icon={<IconInstall size={20} />}
          actions={
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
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
                className="btn btn-ghost btn-sm"
                onClick={() => s.set({ installEvent: null })}
              >
                {t('pwa.later')}
              </button>
            </>
          }
        >
          {t('pwa.installText')}
        </Toast>
      )}
      {showIos && (
        <Toast
          testId="ios-install-hint"
          icon={<IconInstall size={20} />}
          actions={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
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
          }
        >
          {t('pwa.iosHint')}
        </Toast>
      )}
    </div>
  );
}
