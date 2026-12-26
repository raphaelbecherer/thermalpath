import { useTranslation } from 'react-i18next';
import { WARNING_THRESHOLDS, timeIndex, weatherWarnings } from '../lib/forecast';
import { hh } from '../lib/format';
import { useForecastStore } from '../store/forecastStore';

const LIMITS = {
  kmh: WARNING_THRESHOLDS.wind850,
  mm: WARNING_THRESHOLDS.precipitationMm,
  cape: WARNING_THRESHOLDS.cape,
};

/** Weather risks in the loaded area at the chosen hour, in words; null when there are none. */
export function useWeatherWarnings(): { title: string; risks: string[] } | null {
  const { t } = useTranslation();
  const forecast = useForecastStore((s) => s.forecast);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  if (!forecast) return null;
  const at = timeIndex(forecast.times, date, hour);
  const risks = at < 0 ? [] : weatherWarnings(forecast, at);
  if (risks.length === 0) return null;
  return {
    title: t('forecast.warnings.title', { time: hh(hour) }),
    risks: risks.map((w) => t(`forecast.warnings.${w}`, LIMITS)),
  };
}
