import { useTranslation } from 'react-i18next';
import { WARNING_THRESHOLDS, timeIndex, weatherWarnings } from '../lib/forecast';
import { hh } from '../lib/format';
import { useForecastStore } from '../store/forecastStore';
import { IconWarning } from './ui/icons';

/** Weather-risk warnings for the loaded area. Always shown; never behind a toggle (CLAUDE.md). */
export function WeatherWarnings() {
  const { t } = useTranslation();
  const forecast = useForecastStore((s) => s.forecast);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  if (!forecast) return null;
  const ti = timeIndex(forecast.times, date, hour);
  if (ti < 0) return null;
  const warnings = weatherWarnings(forecast, ti);
  if (warnings.length === 0) return null;
  const params = {
    kmh: WARNING_THRESHOLDS.wind850,
    mm: WARNING_THRESHOLDS.precipitationMm,
    cape: WARNING_THRESHOLDS.cape,
  };
  return (
    <div
      role="alert"
      className="surface pointer-events-auto flex max-w-sm overflow-hidden rounded-control motion-safe:animate-fade-in"
    >
      <span className="flex w-9 shrink-0 justify-center bg-danger-strong pt-2.5 text-white">
        <IconWarning size={19} strokeWidth={2} />
      </span>
      <div className="min-w-0 py-2 pr-3 pl-3 text-[0.8125rem] leading-[1.125rem]">
        <p className="font-semibold">{t('forecast.warnings.title', { time: hh(hour) })}</p>
        <ul className="mt-0.5 text-muted">
          {warnings.map((w) => (
            <li key={w}>{t(`forecast.warnings.${w}`, params)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
