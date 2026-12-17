import { useTranslation } from 'react-i18next';
import { useForecastStore } from '../store/forecastStore';
import { IconWarning } from './ui/icons';
import { WARNING_THRESHOLDS, timeIndex, weatherWarnings } from '../lib/forecast';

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
    <div role="alert" className="alert alert-danger pointer-events-auto max-w-md shadow-float">
      <IconWarning size={20} />
      <div>
        <p className="font-bold">{t('forecast.warnings.title')}</p>
        <ul className="mt-0.5 space-y-0.5">
          {warnings.map((w) => (
            <li key={w}>{t(`forecast.warnings.${w}`, params)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
