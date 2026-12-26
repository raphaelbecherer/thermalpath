import { useTranslation } from 'react-i18next';
import { requestCompassPermission } from '../../app/fly/hooks';
import { isComplete } from '../../lib/plans';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { ToggleRow } from '../LayerRow';
import {
  IconBattery,
  IconChevronRight,
  IconGps,
  IconPlay,
  IconVolume,
  IconWarning,
} from '../ui/icons';
import { PlanSelect } from './controls';

const BASE = import.meta.env.BASE_URL;

/** Before a flight: what to follow, sound and battery, and where the position comes from. */
export function FlyStart() {
  const { t } = useTranslation();
  const start = useFlyStore((s) => s.start);
  const gpsError = useFlyStore((s) => s.gpsError);
  const battery = useFlyStore((s) => s.batterySaver);
  const setBattery = useFlyStore((s) => s.setBatterySaver);
  const muted = useFlyStore((s) => s.muted);
  const setMuted = useFlyStore((s) => s.setMuted);
  const hasPlan = usePlanStore((s) => isComplete(s) || s.saved.some(isComplete));

  return (
    <div className="fly-page scroll-area flex h-full overflow-y-auto bg-bg text-text md:p-6">
      <div
        className="fly-card fly-start m-auto flex min-h-full w-full flex-col md:min-h-0 md:max-w-4xl md:flex-row md:overflow-hidden md:rounded-sheet md:bg-surface md:shadow-modal"
        data-testid="fly-start"
      >
        <img
          src={`${BASE}brand/pilot-600.webp`}
          alt=""
          className="h-0 min-h-28 w-full shrink-0 grow bg-map-empty object-cover object-[50%_30%] md:h-auto md:w-[42%] md:grow-0 md:object-top"
        />
        <div className="fly-start-body flex shrink-0 flex-col px-5 pt-5 pb-5 md:flex-1 md:shrink md:p-8">
          <div>
            <h1 className="text-[1.75rem] leading-9 font-bold">{t('fly.start.title')}</h1>
            <p className="mt-1.5 text-[0.9375rem] leading-6 text-pretty text-muted">
              {t('fly.start.lead')}
            </p>
            {gpsError && (
              <p role="alert" className="alert alert-danger mt-4">
                <IconWarning size={18} strokeWidth={2} />
                {t(`fly.gps.${gpsError}`)}
              </p>
            )}
          </div>
          <div className="fly-start-options mt-4 mb-6 flex flex-col gap-3">
            {hasPlan && <PlanSelect />}
            <div className="-mx-2">
              <ToggleRow
                id="fly-sound"
                on={!muted}
                label={t('fly.start.sound')}
                desc={t('fly.start.soundHint')}
                icon={IconVolume}
                onClick={() => setMuted(!muted)}
              />
              <ToggleRow
                id="fly-battery"
                on={battery}
                label={t('fly.start.battery')}
                desc={t('fly.start.batteryHint')}
                icon={IconBattery}
                onClick={() => setBattery(!battery)}
              />
            </div>
          </div>
          <div className="mt-auto">
            <button
              type="button"
              onClick={() => {
                void requestCompassPermission();
                start('gps');
              }}
              className="btn btn-primary btn-lg btn-block min-h-14"
            >
              <IconGps size={21} strokeWidth={2} />
              {t('fly.start.gps')}
            </button>
            <button
              type="button"
              onClick={() => start('demo')}
              className="card mt-3 flex min-h-16 w-full items-center gap-3.5 py-2.5 pr-3 pl-4 text-left transition-colors hover:bg-raised-2"
            >
              <IconPlay size={20} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9375rem] leading-5 font-semibold">
                  {t('fly.start.demo')}
                </span>
                <span className="block text-xs leading-4 text-muted">
                  {t('fly.start.demoHint')}
                </span>
              </span>
              <IconChevronRight size={18} className="shrink-0 text-subtle" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
