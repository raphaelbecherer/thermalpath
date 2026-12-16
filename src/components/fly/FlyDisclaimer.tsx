import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';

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
      className="flex h-full items-center justify-center overflow-y-auto bg-black p-4 text-white"
    >
      <div className="w-full max-w-xl rounded-2xl border-4 border-amber-400 p-5">
        <h1 id="fly-disclaimer-title" className="mb-4 text-2xl font-extrabold text-amber-400">
          ⚠ {t('fly.disclaimer.title')}
        </h1>
        <p className="mb-3 text-xl font-bold">{t('fly.disclaimer.notInstrument')}</p>
        <ul className="mb-4 list-disc space-y-2 pl-6 text-lg">
          <li>{t('fly.disclaimer.notReplace')}</li>
          <li>{t('fly.disclaimer.estimates')}</li>
          <li>{t('fly.disclaimer.gps')}</li>
          <li>{t('fly.disclaimer.eyes')}</li>
        </ul>
        <p className="mb-4 text-sm text-slate-300">{t('fly.disclaimer.once')}</p>
        <button
          type="button"
          onClick={acknowledge}
          className="min-h-20 w-full rounded-2xl bg-amber-400 px-4 text-xl font-extrabold text-black"
        >
          {t('fly.disclaimer.ack')}
        </button>
      </div>
    </div>
  );
}
