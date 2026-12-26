import { useTranslation } from 'react-i18next';
import { decimal, durationText, rounded } from '../../lib/format';
import type { FlightAnalysis } from '../../lib/igc';
import { useLearnStore } from '../../store/learnStore';
import { IconInfo } from '../ui/icons';
import { Metric } from '../ui/Metric';
import { useFlightClock } from './flightText';

/** The flight in three figures. */
export function FlightSummary({ analysis }: { analysis: FlightAnalysis }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const sample = useLearnStore((s) => s.sample);
  const clock = useFlightClock();
  const { stats: s, points } = analysis;
  const flown = points.slice(s.takeoffIndex, s.landingIndex + 1);
  const [duration, unit] = durationText(s.durationS).split(' ');
  const top = flown.reduce((a, b) => (b.alt > a.alt ? b : a), flown[0]!);
  return (
    <>
      {sample && (
        <p className="mb-4 flex items-start gap-2 text-[0.8125rem] leading-5 text-muted">
          <IconInfo size={17} className="mt-px shrink-0" />
          {t('learn.sample.note')}
        </p>
      )}
      <dl data-testid="learn-stats" className="grid grid-cols-3 gap-4">
        <Metric
          size="lg"
          label={t('learn.stats.duration')}
          value={duration!}
          unit={unit}
          sub={t('learn.stats.circling', { time: durationText(s.thermalTimeS) })}
        />
        <Metric
          size="lg"
          label={t('learn.stats.distance')}
          value={decimal(s.freeKm, s.freeKm < 100 ? 1 : 0, lang)}
          unit="km"
          sub={t('learn.stats.turnpoints')}
        />
        <Metric
          size="lg"
          label={t('learn.stats.highest')}
          value={rounded(s.maxAlt)}
          unit="m"
          sub={t('learn.stats.at', { time: clock(top.time) })}
        />
      </dl>
    </>
  );
}
