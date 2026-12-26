import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { IconCloud, IconEye, IconGps, IconShield, IconWarning } from '../ui/icons';

const POINTS = [
  { key: 'notReplace', Icon: IconShield },
  { key: 'estimates', Icon: IconCloud },
  { key: 'gps', Icon: IconGps },
  { key: 'eyes', Icon: IconEye },
] as const;

/**
 * Big, clear disclaimer on entering Fly mode (SPEC §5 Phase 4, §9). Must be acknowledged once
 * per browser session. The app-wide disclaimer stays visible as well.
 */
export function FlyDisclaimer() {
  const { t } = useTranslation();
  const acknowledge = useFlyStore((s) => s.acknowledge);
  return (
    <div className="fly-page flex h-full bg-bg text-text md:items-center md:justify-center md:p-6">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="fly-disclaimer-title"
        aria-describedby="fly-disclaimer-points"
        data-testid="fly-disclaimer"
        className="fly-card fly-notice flex h-full w-full flex-col md:h-auto md:max-h-full md:max-w-xl md:rounded-sheet md:bg-surface md:shadow-modal"
      >
        <div className="fly-notice-body scroll-area min-h-0 flex-1 overflow-y-auto px-5 pt-6 pb-4 md:px-8 md:pt-8">
          <p className="fly-notice-lead flex items-center gap-2.5 text-base font-semibold text-caution">
            <IconWarning size={24} strokeWidth={2} />
            {t('fly.disclaimer.title')}
          </p>
          <h1
            id="fly-disclaimer-title"
            className="fly-notice-head mt-3 text-[1.75rem] leading-[2.125rem] font-bold"
          >
            {t('fly.disclaimer.notInstrument')}
          </h1>
          <ul id="fly-disclaimer-points" className="fly-notice-points mt-5">
            {POINTS.map(({ key, Icon }) => (
              <li key={key} className="flex gap-4 border-t border-border py-3.5">
                <Icon size={24} className="mt-px shrink-0 text-muted" />
                <span className="text-[1.0625rem] leading-6 text-pretty">
                  {t(`fly.disclaimer.${key}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="fly-notice-ack shrink-0 border-t border-border px-5 pt-4 pb-3.5 md:px-8 md:pb-6">
          <button
            type="button"
            onClick={acknowledge}
            className="btn btn-primary btn-lg btn-block min-h-14"
          >
            {t('fly.disclaimer.ack')}
          </button>
          <p className="mt-2.5 text-center text-xs leading-4 text-subtle">
            {t('fly.disclaimer.once')}
          </p>
        </div>
      </div>
    </div>
  );
}
