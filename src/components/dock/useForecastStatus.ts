import { useTranslation } from 'react-i18next';
import { timeIndex, type ForecastModel } from '../../lib/forecast';
import { useForecastStore } from '../../store/forecastStore';

const MODEL_NAMES: Record<ForecastModel, string> = {
  icon_d2: 'ICON-D2',
  icon_eu: 'ICON-EU',
  gfs_seamless: 'GFS',
};

export interface ForecastStatusView {
  text: string;
  tone: 'ok' | 'busy' | 'warn';
  /** The forecast could not be loaded; trying again may help. */
  failed: boolean;
}

/** Where the forecast on screen comes from, or why there is none, in one line. */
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
    const missing = !forecast || timeIndex(forecast.times, date, hour) < 0;
    if (missing) return { text: t('forecast.status.noHour'), tone: 'warn', failed: false };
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
      failed: false,
    };
  }
  if (status === 'error')
    return {
      text:
        error === 'offline'
          ? t('offline.noSavedForView')
          : t('forecast.status.error', { error: error ?? '' }),
      tone: 'warn',
      failed: true,
    };
  return {
    text: t(`forecast.status.${status}`),
    tone: status === 'tooLarge' || status === 'zoomIn' ? 'warn' : 'busy',
    failed: false,
  };
}
