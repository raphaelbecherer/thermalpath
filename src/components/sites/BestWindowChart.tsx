import { useTranslation } from 'react-i18next';
import { hh } from '../../lib/format';
import { BADGE_NEUTRAL_BELOW, DEFAULT_SCORE_CONFIG, solidScoreColor } from '../../lib/scoring';
import type { BestWindow, LaunchSite, SiteHour } from '../../lib/sites';
import { compass16, isLaunchable } from '../../lib/sites';
import { WindArrow } from './WindFitBadge';

const LOW = DEFAULT_SCORE_CONFIG.confidence.lowThreshold;
/** Same stripes as on the map: low confidence. */
const HATCH =
  'repeating-linear-gradient(135deg, transparent 0 3px, color-mix(in srgb, var(--color-surface) 62%, transparent) 3px 6px)';

interface Props {
  site: LaunchSite;
  hours: SiteHour[];
  window: BestWindow | null;
  selectedHour: number;
  onSelectHour: (hour: number) => void;
}

/**
 * "Best window" chart (SPEC §5): thermal score per hour as bars on one 0–100 axis, in the colours
 * of the map; grey where the wind does not fit the launch, striped where confidence is low. The
 * best window is underlined. The launch wind sits in its own row under the bars. Each hour is a
 * button that moves the map's time to it.
 */
export function BestWindowChart({ site, hours, window: w, selectedHour, onSelectHour }: Props) {
  const { t } = useTranslation();
  const inWindow = (h: number) => !!w && h >= w.start && h <= w.end;
  const windText = (x: SiteHour) =>
    x.wind
      ? t('sites.chart.windValue', {
          kmh: Math.round(x.wind.speed),
          dir: t(`compass16.${compass16(x.wind.dirFrom)}`),
        })
      : t('sites.fit.unknown');

  return (
    <figure aria-label={t('sites.chart.label', { name: site.name })} className="select-none">
      <div className="relative pt-4">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-4 h-32">
          {[100, 50].map((v) => (
            <div
              key={v}
              className="absolute inset-x-0 border-t border-border"
              style={{ top: `${100 - v}%` }}
            >
              <span className="absolute -top-4 left-0 text-2xs leading-4 text-subtle tabular-nums">
                {v}
              </span>
            </div>
          ))}
        </div>
        <div className="relative grid grid-cols-12" role="group">
          {hours.map((x) => {
            const has = Number.isFinite(x.score);
            const conf = Number.isFinite(x.confidence) ? Math.round(x.confidence * 100) : NaN;
            const label = has
              ? t('sites.chart.hour', {
                  time: hh(x.hour),
                  score: Math.round(x.score),
                  conf,
                  wind: windText(x),
                  fit: t(`sites.fit.${x.fit}`),
                })
              : `${hh(x.hour)}: ${t('sites.noData')}`;
            const sel = x.hour === selectedHour;
            const on = inWindow(x.hour);
            return (
              <button
                key={x.hour}
                type="button"
                data-testid={`bw-hour-${x.hour}`}
                data-in-window={on || undefined}
                aria-label={label}
                aria-pressed={sel}
                title={label}
                onClick={() => onSelectHour(x.hour)}
                className={`group flex flex-col items-stretch rounded-chip pb-1.5 transition-colors ${
                  sel ? 'bg-raised' : 'hover:bg-raised/60'
                }`}
              >
                <span className="relative block h-32">
                  {has && (
                    <span
                      className="absolute inset-x-[2px] bottom-0 mx-auto block max-w-6 rounded-t-[4px]"
                      style={{
                        height: `${Math.max(1.5, x.score)}%`,
                        backgroundColor:
                          isLaunchable(x) && x.score >= BADGE_NEUTRAL_BELOW
                            ? solidScoreColor(x.score)
                            : 'var(--color-raised-2)',
                        backgroundImage: x.confidence < LOW ? HATCH : undefined,
                      }}
                    />
                  )}
                </span>
                <span
                  className={`h-[3px] ${on ? 'bg-text' : 'border-t border-border-strong/50'} ${
                    x.hour === w?.start ? 'rounded-l-full' : ''
                  } ${x.hour === w?.end ? 'rounded-r-full' : ''}`}
                />
                <span
                  className={`mt-1.5 text-center text-2xs leading-3 tabular-nums ${
                    sel ? 'font-semibold text-text' : on ? 'text-text' : 'text-subtle'
                  }`}
                >
                  {String(x.hour).padStart(2, '0')}
                </span>
                <span className="mt-2 flex justify-center">
                  <WindArrow dirFrom={x.wind?.dirFrom} fit={x.fit} size={14} />
                </span>
                <span className="mt-0.5 text-center text-2xs leading-3 text-subtle tabular-nums">
                  {x.wind ? Math.round(x.wind.speed) : '–'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-2xs text-subtle">
        <span>{t('sites.chart.wind')}</span>
        {hours.some((x) => x.confidence < LOW) && (
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-2.5 w-4 rounded-[3px]"
              style={{ backgroundColor: solidScoreColor(60), backgroundImage: HATCH }}
            />
            {t('sites.chart.lowConfidence')}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
