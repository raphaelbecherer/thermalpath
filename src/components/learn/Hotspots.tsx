import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../../store/forecastStore';
import { useHotspotStore } from '../../store/hotspotStore';
import { useLearnStore } from '../../store/learnStore';
import { SectionHead } from '../ui/SectionHead';
import { Switch } from '../ui/Switch';

/** The thermals of all loaded flights, stored on this device, as a map of one's own. */
export function Hotspots() {
  const { t } = useTranslation();
  const flights = useHotspotStore((s) => s.flights);
  const storageOk = useHotspotStore((s) => s.storageOk);
  const load = useHotspotStore((s) => s.load);
  const clear = useHotspotStore((s) => s.clear);
  const shown = useForecastStore((s) => s.layers.personal);
  const toggleLayer = useForecastStore((s) => s.toggleLayer);
  const flightId = useLearnStore((s) => s.flightId);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const thermals = flights.reduce((n, f) => n + f.thermals.length, 0);
  const some = flights.length > 0;
  return (
    <section aria-labelledby="learn-hotspots-title" data-testid="learn-hotspots">
      <SectionHead id="learn-hotspots-title" title={t('learn.hotspots.title')} />
      <p
        data-testid="learn-hotspots-summary"
        className="mt-1 text-[0.8125rem] leading-5 text-pretty text-muted tabular-nums"
      >
        {some
          ? [
              `${t('learn.hotspots.flights', { count: flights.length })}, ${t('learn.hotspots.thermals', { count: thermals })}.`,
              flightId && flights.some((f) => f.id === flightId) && t('learn.hotspots.saved'),
            ]
              .filter(Boolean)
              .join(' ')
          : t('learn.hotspots.none')}{' '}
        {t('learn.hotspots.privacy')}
      </p>
      {!storageOk && (
        <p role="status" className="mt-1.5 text-[0.8125rem] leading-5 text-caution">
          {t('learn.hotspots.storageOff')}
        </p>
      )}
      {some && (
        <button
          type="button"
          aria-pressed={shown}
          onClick={() => toggleLayer('personal')}
          className="-mx-2 mt-1.5 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-control px-2 text-left text-sm font-medium transition-colors hover:bg-raised"
        >
          {t('learn.hotspots.layer')}
          <Switch on={shown} />
        </button>
      )}
      {some &&
        (confirm ? (
          <div role="group" aria-labelledby="learn-hotspots-ask" className="card mt-2 p-3.5">
            <p id="learn-hotspots-ask" className="text-sm leading-5 font-medium">
              {t('learn.hotspots.confirm')}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void clear();
                  setConfirm(false);
                }}
                className="btn btn-danger btn-sm flex-1"
              >
                {t('learn.hotspots.yes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(false)}
                className="btn btn-secondary btn-sm flex-1"
              >
                {t('learn.hotspots.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="btn btn-ghost btn-sm -ml-3.5 text-danger"
          >
            {t('learn.hotspots.clear')}
          </button>
        ))}
    </section>
  );
}
