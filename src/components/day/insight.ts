import type { TFunction } from 'i18next';
import { compassPoint, type WeatherWarning } from '../../lib/forecast';
import { decimal, hourSpans, rounded } from '../../lib/format';
import type { DaySummary, OutlookHour } from '../../lib/scoring';

const RISKS: readonly WeatherWarning[] = ['overdevelopment', 'precipitation', 'strongWind'];

export interface RiskText {
  risk: WeatherWarning;
  label: string;
  hours: string;
}

/** The day's weather risks, one entry each with the hours it covers. */
export function riskTexts(t: TFunction, risks: DaySummary['risks']): RiskText[] {
  return RISKS.flatMap((risk) => {
    const hours = risks.filter((r) => r.warnings.includes(risk)).map((r) => r.hour);
    return hours.length ? [{ risk, label: t(`day.risk.${risk}`), hours: hourSpans(hours) }] : [];
  });
}

export interface HourTexts {
  climb: string;
  ceiling: string;
  /** Direction and speed, "W 14". */
  wind: string;
  confidence: string;
}

/** Figures of one hour as display text; en dashes where nothing is known. */
export function hourTexts(
  t: TFunction,
  lang: string,
  h: OutlookHour | null | undefined,
): HourTexts {
  return {
    climb: h ? decimal(h.climb, 1, lang) : '–',
    ceiling: h ? rounded(h.ceiling, 10) : '–',
    wind: h?.wind
      ? t('day.windValue', {
          dir: t(`compass.${compassPoint(h.wind.dirFrom)}`),
          kmh: rounded(h.wind.speed),
        })
      : '–',
    confidence: h && Number.isFinite(h.confidence) ? rounded(h.confidence * 100) : '–',
  };
}
