import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal, hh, rounded } from '../../lib/format';
import { daySummary } from '../../lib/scoring';
import { useForecastStore } from '../../store/forecastStore';
import { usePlanStore } from '../../store/planStore';
import { RiskLines } from '../day/RiskLines';
import { hourTexts } from '../day/insight';
import { DayCurve } from '../dock/DayCurve';
import { DaySelector } from '../dock/DaySelector';
import { useNowHour } from '../dock/useNow';
import { IconCeiling, IconClimb, IconWind } from '../ui/icons';
import { SectionHead } from '../ui/SectionHead';
import { useOutlook } from '../useOutlook';
import { usePointDay } from '../usePointDay';
import { EMPTY_DAY } from '../dock/emptyDay';

/**
 * Day and hour of the take-off, picked on the day's curve: for the launch once it is set,
 * for the area on the map before.
 */
export function TakeOff({ hint }: { hint?: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const launch = usePlanStore((s) => s.launch);
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const setHour = useForecastStore((s) => s.setHour);
  const loading = useForecastStore((s) => s.status === 'loading' || s.status === 'idle');
  const now = useNowHour(date);
  const area = useOutlook();
  const { hours: atLaunch } = usePointDay(launch);
  const local = atLaunch.some((h) => Number.isFinite(h.score));
  const hours = local ? atLaunch : (area?.hours ?? null);

  const curve = useMemo(
    () =>
      hours?.map((h) => ({ hour: h.hour, score: h.score, risk: h.warnings.length > 0 })) ??
      EMPTY_DAY,
    [hours],
  );
  const summary = useMemo(() => (hours ? daySummary(hours) : null), [hours]);
  const at = hours?.find((h) => h.hour === hour);
  const figures = hourTexts(t, lang, at);

  return (
    <>
      <SectionHead id="plan-takeoff" title={t('plan.takeoff')}>
        <output className="num text-xl leading-7 font-semibold">{hh(hour)}</output>
      </SectionHead>
      <DaySelector className="mt-2.5" />
      <div className="@container mt-4">
        <DayCurve
          hours={curve}
          hour={hour}
          onHour={setHour}
          label={t('plan.takeoffTime')}
          valueText={
            at && Number.isFinite(at.score)
              ? t('day.hourValue', { time: hh(hour), score: rounded(at.score) })
              : hh(hour)
          }
          window={summary && summary.grade !== 'poor' ? summary : null}
          now={now}
          busy={loading}
          describe={(h) => {
            const x = hours?.find((o) => o.hour === h);
            return x && Number.isFinite(x.score)
              ? t('day.tooltip', {
                  time: hh(h),
                  score: rounded(x.score),
                  climb: decimal(x.climb, 1, lang),
                })
              : hh(h);
          }}
          className="h-13"
        />
      </div>
      <p className="num mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] leading-5 text-muted">
        <span>{local ? t('plan.takeoffAt') : t('plan.takeoffArea')}</span>
        {at && (
          <>
            <span className="flex items-center gap-1 font-medium text-text">
              <IconClimb size={14} strokeWidth={2} className="text-muted" />
              <span className="sr-only">{t('day.climb')} </span>
              {figures.climb} m/s
            </span>
            <span className="flex items-center gap-1 font-medium text-text">
              <IconCeiling size={14} strokeWidth={2} className="text-muted" />
              <span className="sr-only">{t('day.ceiling')} </span>
              {figures.ceiling} m
            </span>
            <span className="flex items-center gap-1 font-medium text-text">
              <IconWind size={14} strokeWidth={2} className="text-muted" />
              <span className="sr-only">{t('day.wind')} </span>
              {figures.wind} km/h
            </span>
          </>
        )}
      </p>
      {summary && <RiskLines risks={summary.risks} className="mt-2" />}
      {hint && <p className="mt-2 text-xs text-subtle">{hint}</p>}
    </>
  );
}
