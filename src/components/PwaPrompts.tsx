import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaStore } from '../store/pwaStore';
import { isIosSafari } from '../pwa/detect';
import { IconInstall, IconRefresh } from './ui/icons';

const IOS_HINT_KEY = 'thermalpath.iosHintDismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function Prompt({
  icon,
  text,
  role,
  testId,
  children,
}: {
  icon: ReactNode;
  text: string;
  role?: 'alert' | 'status';
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      data-testid={testId}
      className="surface pointer-events-auto w-full max-w-sm rounded-control px-3 pt-2.5 pb-2 motion-safe:animate-fade-in"
    >
      <p className="flex items-start gap-2 text-[0.8125rem] leading-[1.125rem]">
        <span className="mt-px text-muted">{icon}</span>
        {text}
      </p>
      <div className="mt-1.5 flex gap-2">{children}</div>
    </div>
  );
}

const primary = 'btn btn-primary btn-sm flex-1';
const quiet = 'btn btn-secondary btn-sm flex-1';

/**
 * New version, install and the iOS "Add to Home Screen" hint. They queue up below the notices
 * on the map, so they never cover a warning, and stay out of Fly mode.
 */
export function PwaPrompts() {
  const { t } = useTranslation();
  const needRefresh = usePwaStore((s) => s.needRefresh);
  const updateSW = usePwaStore((s) => s.updateSW);
  const installEvent = usePwaStore((s) => s.installEvent);
  const standalone = usePwaStore((s) => s.standalone);
  const set = usePwaStore((s) => s.set);
  const [installLater, setInstallLater] = useState(readDismissed);
  const ios =
    typeof navigator !== 'undefined' &&
    isIosSafari(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  // Asked once; afterwards installing stays available in the settings.
  const later = () => {
    setInstallLater(true);
    try {
      localStorage.setItem(IOS_HINT_KEY, '1');
    } catch {
      // Private mode: hide for this session only.
    }
  };

  if (needRefresh)
    return (
      <Prompt
        role="alert"
        testId="pwa-update"
        icon={<IconRefresh size={16} strokeWidth={2} />}
        text={t('pwa.updateAvailable')}
      >
        <button type="button" className={primary} onClick={() => void updateSW?.()}>
          {t('pwa.reload')}
        </button>
        <button type="button" className={quiet} onClick={() => set({ needRefresh: false })}>
          {t('pwa.later')}
        </button>
      </Prompt>
    );
  if (installLater || standalone) return null;
  if (installEvent)
    return (
      <Prompt icon={<IconInstall size={16} strokeWidth={2} />} text={t('pwa.installText')}>
        <button
          type="button"
          className={primary}
          onClick={() => {
            set({ installEvent: null });
            void installEvent.prompt().catch(() => undefined);
          }}
        >
          {t('pwa.install')}
        </button>
        <button type="button" className={quiet} onClick={later}>
          {t('pwa.later')}
        </button>
      </Prompt>
    );
  if (ios)
    return (
      <Prompt
        testId="ios-install-hint"
        icon={<IconInstall size={16} strokeWidth={2} />}
        text={t('pwa.iosHint')}
      >
        <button type="button" className={quiet} onClick={later}>
          {t('pwa.ok')}
        </button>
      </Prompt>
    );
  return null;
}
