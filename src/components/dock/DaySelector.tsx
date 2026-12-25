import { useTranslation } from 'react-i18next';
import { dateText } from '../../lib/format';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { useDayBests } from '../sites/useSiteHours';
import { ScoreChip } from '../ui/ScoreChip';

/** Today and the next two days, each with the score of its best launch site. */
export function DaySelector({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const dates = useForecastStore((s) => s.dates);
  const date = useForecastStore((s) => s.date);
  const setDate = useForecastStore((s) => s.setDate);
  const loading = useSitesStore((s) => s.forecastStatus === 'loading');
  const bests = useDayBests();
  return (
    <div role="group" aria-label={t('forecast.date')} className={`segmented ${className}`}>
      {dates.map((d, i) => {
        const day =
          i === 0
            ? t('forecast.today')
            : dateText(d, i18n.language, { weekday: 'short', day: 'numeric' });
        const best = bests[d];
        return (
          <button
            key={d}
            type="button"
            aria-pressed={date === d}
            aria-label={best ? t('day.option', { day, score: Math.round(best.score) }) : day}
            onClick={() => setDate(d)}
            className="seg whitespace-nowrap"
          >
            {day}
            {best !== undefined ? (
              <ScoreChip score={best ? best.score : null} size="sm" />
            ) : (
              loading && <span aria-hidden className="skeleton h-5 w-7" />
            )}
          </button>
        );
      })}
    </div>
  );
}
