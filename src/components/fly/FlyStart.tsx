import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';
import { requestCompassPermission } from '../../app/fly/hooks';
import { PlanSelect, Toggle } from './controls';
import { IconBattery, IconGlider, IconGps, IconPlay, IconVolume } from '../ui/icons';

/** Choose the position source (GPS or the demo replay), the plan and battery saver. */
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
    <div className="scroll-area flex h-full flex-col items-center overflow-y-auto bg-hud-bg p-4 text-hud-text md:justify-center md:p-8">
      <div className="w-full max-w-xl space-y-4" data-testid="fly-start">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-[-0.025em]">
          <IconGlider size={34} className="text-accent" />
          {t('fly.start.title')}
        </h1>
        <button
          type="button"
          onClick={() => {
            void requestCompassPermission();
            start('gps');
          }}
          className="btn-primary flex min-h-20 w-full items-center justify-center gap-3 rounded-card px-4 text-xl font-bold transition-transform active:scale-[0.98]"
        >
          <IconGps size={28} />
          {t('fly.start.gps')}
        </button>
        <button
          type="button"
          onClick={() => start('demo')}
          className="flex min-h-20 w-full items-center justify-center gap-3 rounded-card bg-hud-panel px-4 text-xl font-semibold shadow-[inset_0_0_0_1px_var(--color-hud-line)] transition-colors hover:bg-raised"
        >
          <IconPlay size={24} />
          {t('fly.start.demo')}
        </button>
        {gpsError && (
          <p role="alert" className="rounded-card bg-hud-bad p-3 text-lg font-bold text-white">
            {t(`fly.gps.${gpsError}`)}
          </p>
        )}
        {hasPlan && <PlanSelect />}
        <div className="grid grid-cols-2 gap-3">
          <Toggle
            on={!muted}
            onChange={(on) => setMuted(!on)}
            label={t('fly.sound')}
            icon={<IconVolume size={22} />}
          />
          <Toggle
            on={battery}
            onChange={setBattery}
            label={t('fly.battery')}
            icon={<IconBattery size={22} />}
          />
        </div>
        <p className="text-sm leading-snug text-hud-muted">{t('fly.batteryHint')}</p>
      </div>
    </div>
  );
}
