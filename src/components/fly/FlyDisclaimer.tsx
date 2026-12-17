import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { IconWarning } from '../ui/icons';

const BASE = import.meta.env.BASE_URL;

/**
 * Big, clear disclaimer on entering Fly mode (SPEC §5 Phase 4, §9). Must be acknowledged once
 * per browser session. The app-wide disclaimer bar stays visible as well.
 */
export function FlyDisclaimer() {
  const { t } = useTranslation();
  const acknowledge = useFlyStore((s) => s.acknowledge);
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fly-disclaimer-title"
      data-testid="fly-disclaimer"
      className="scroll-area flex h-full justify-center overflow-y-auto bg-hud-bg text-hud-text md:items-center md:p-6"
    >
      <div className="w-full max-w-3xl md:flex md:overflow-hidden md:rounded-sheet md:border-2 md:border-hud-warn/70">
        <div className="relative h-48 shrink-0 overflow-hidden sm:h-60 md:h-auto md:w-2/5">
          <img
            src={`${BASE}brand/pilot-600.webp`}
            alt=""
            className="h-full w-full object-cover object-[50%_46%]"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-hud-bg via-hud-bg/20 to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-hud-bg"
          />
        </div>
        <div className="relative -mt-8 px-5 pb-6 md:mt-0 md:flex-1 md:p-8">
          <h1
            id="fly-disclaimer-title"
            className="mb-4 flex items-center gap-3 text-2xl font-extrabold tracking-tight text-hud-warn"
          >
            <IconWarning size={32} />
            {t('fly.disclaimer.title')}
          </h1>
          <p className="mb-3 text-xl leading-snug font-bold">{t('fly.disclaimer.notInstrument')}</p>
          <ul className="mb-5 space-y-2.5 text-lg leading-snug">
            {(['notReplace', 'estimates', 'gps', 'eyes'] as const).map((k) => (
              <li key={k} className="flex gap-3">
                <span aria-hidden className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-hud-warn" />
                {t(`fly.disclaimer.${k}`)}
              </li>
            ))}
          </ul>
          <p className="mb-5 text-sm text-hud-muted">{t('fly.disclaimer.once')}</p>
          <button
            type="button"
            onClick={acknowledge}
            className="min-h-20 w-full rounded-card bg-hud-warn px-4 text-xl font-bold text-black shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] transition-transform active:scale-[0.98]"
          >
            {t('fly.disclaimer.ack')}
          </button>
        </div>
      </div>
    </div>
  );
}
