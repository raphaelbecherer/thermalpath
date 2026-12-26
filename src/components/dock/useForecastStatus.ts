import { useTranslation } from 'react-i18next';
import { timeIndex, type ForecastModel } from '../../lib/forecast';
import { useForecastStore } from '../../store/forecastStore';

const MODEL_NAMES: Record<ForecastModel, string> = {
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
  gfs_seamless: 'GFS',
};

export interface ForecastStatusView {
  /** Where the forecast on screen comes from, in one line. */
  text: string;
  tone: 'ok' | 'busy' | 'warn';
  /** What stands in place of the day's summary when there is none, as a headline. */
  headline: string;
  /** Loading failed: what happened and what to do, in a sentence. */
  failure: { text: string; detail: string } | null;
}

export function useForecastStatus(): ForecastStatusView {
  const { t } = useTranslation();
  const status = useForecastStore((s) => s.status);
  const forecast = useForecastStore((s) => s.forecast);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const fromCache = useForecastStore((s) => s.fromCache);
  const staleSince = useForecastStore((s) => s.staleSince);
  const error = useForecastStore((s) => s.error);

  if (status === 'ready') {
    const headline = t('forecast.headline.noHours');
    const missing = !forecast || timeIndex(forecast.times, date, hour) < 0;
    if (missing)
      return { text: t('forecast.status.noHour'), tone: 'warn', headline, failure: null };
    const models = [...new Set(forecast.modelByTime.map((m) => MODEL_NAMES[m]))].join(' + ');
    const origin =
      staleSince !== null
        ? ` · ${t('forecast.status.saved')}`
        : fromCache
          ? ` · ${t('forecast.status.cached')}`
          : '';
    return {
      text: t('forecast.status.ready', { models }) + origin,
      tone: staleSince !== null ? 'warn' : 'ok',
      headline,
      failure: null,
    };
  }
  if (status === 'idle' || status === 'loading')
    return { text: t('forecast.status.loading'), tone: 'busy', headline: '', failure: null };
  return {
    text: t('forecast.status.none'),
    tone: 'warn',
    headline: t(`forecast.headline.${status}`),
    failure:
      status === 'error' && error
        ? { text: t(`forecast.failed.${error.kind}`), detail: error.detail }
        : null,
  };
}
