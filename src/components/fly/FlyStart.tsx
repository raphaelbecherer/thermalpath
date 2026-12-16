import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';
import { requestCompassPermission } from '../../app/fly/hooks';
import { PlanSelect, Toggle } from './controls';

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
    <div className="flex h-full flex-col items-center overflow-y-auto bg-black p-4 text-white">
      <div className="w-full max-w-xl space-y-4" data-testid="fly-start">
        <h1 className="text-2xl font-extrabold">{t('fly.start.title')}</h1>
        <button
          type="button"
          onClick={() => {
            void requestCompassPermission();
            start('gps');
          }}
          className="min-h-20 w-full rounded-2xl bg-orange-500 px-4 text-xl font-extrabold text-black"
        >
          {t('fly.start.gps')}
        </button>
        <button
          type="button"
          onClick={() => start('demo')}
          className="min-h-20 w-full rounded-2xl border-2 border-slate-400 px-4 text-xl font-bold"
        >
          {t('fly.start.demo')}
        </button>
        {gpsError && (
          <p role="alert" className="rounded-xl bg-red-700 p-3 text-lg font-bold">
            {t(`fly.gps.${gpsError}`)}
          </p>
        )}
        {hasPlan && <PlanSelect />}
        <div className="grid grid-cols-2 gap-3">
          <Toggle on={!muted} onChange={(on) => setMuted(!on)} label={t('fly.sound')} />
          <Toggle on={battery} onChange={setBattery} label={t('fly.battery')} />
        </div>
        <p className="text-sm text-slate-400">{t('fly.batteryHint')}</p>
      </div>
    </div>
  );
}
