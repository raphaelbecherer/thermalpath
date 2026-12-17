import { useTranslation } from 'react-i18next';
import { DEFAULT_SCORE_CONFIG, SCORE_STOPS, scoreColor, type Rgba } from '../../lib/scoring';
import type { BestWindow, LaunchSite, SiteHour } from '../../lib/sites';
import { compass16 } from '../../lib/sites';
import { hh } from './useSiteHours';
import { WindArrow } from './WindFitBadge';

const LOW = DEFAULT_SCORE_CONFIG.confidence.lowThreshold;
const HATCH = 'repeating-linear-gradient(135deg, rgba(15,23,42,0.75) 0 2px, transparent 2px 6px)';

function barColor(score: number): string {
  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(score, 25), [0, 0, 0, 0] as Rgba);
  return `rgb(${r},${g},${b})`;
}

interface Props {
  site: LaunchSite;
  hours: SiteHour[];
  window: BestWindow | null;
  selectedHour: number;
  onSelectHour: (hour: number) => void;
}

/**
 * "Best window" chart (SPEC §5): thermal score per hour as bars on one 0–100 axis, low
 * confidence hatched and faded, the best window highlighted. Confidence and the launch wind
 * fit are rows under the bars (not a second axis). Each hour is a button that moves the map's
 * time slider to it.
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
      <div className="flex">
        {/* y axis */}
        <div className="relative mr-1.5 h-32 w-6 shrink-0 text-right text-2xs text-subtle tabular-nums">
          {[100, 50, 0].map((v) => (
            <span
              key={v}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${100 - v}%` }}
            >
              {v}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {/* grid lines */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32">
            {[0, 25, 50, 75].map((v) => (
              <div
                key={v}
                className="absolute inset-x-0 border-t border-border"
                style={{ top: `${v}%` }}
              />
            ))}
            <div className="absolute inset-x-0 bottom-0 border-t border-border-strong" />
          </div>
          <div className="relative grid grid-cols-12 gap-0.5" role="group">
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
              return (
                <button
                  key={x.hour}
                  type="button"
                  data-testid={`bw-hour-${x.hour}`}
                  data-in-window={inWindow(x.hour) || undefined}
                  aria-label={label}
                  aria-pressed={sel}
                  title={label}
                  onClick={() => onSelectHour(x.hour)}
                  className={`flex min-h-12 flex-col items-stretch rounded-md pb-1 transition-colors hover:bg-raised-2 ${
                    inWindow(x.hour) ? 'bg-accent/15' : ''
                  } ${sel ? 'ring-2 ring-text' : ''}`}
                >
                  <div className="relative h-32">
                    {has && (
                      <div
                        className="absolute inset-x-1 bottom-0 rounded-t"
                        style={{
                          height: `${Math.max(1.5, x.score)}%`,
                          background: barColor(x.score),
                          opacity: x.confidence < LOW ? 0.55 : 1,
                          backgroundImage: x.confidence < LOW ? HATCH : undefined,
                        }}
                      />
                    )}
                  </div>
                  <span className="mt-1 text-center text-2xs font-semibold text-text tabular-nums">
                    {String(x.hour).padStart(2, '0')}
                  </span>
                  <span className="text-center text-2xs text-subtle tabular-nums">
                    {Number.isFinite(conf) ? conf : '–'}
                  </span>
                  <span className="mt-0.5 flex justify-center">
                    <WindArrow dirFrom={x.wind?.dirFrom} fit={x.fit} size={16} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-3 pl-7 text-2xs text-subtle">
        <span>
          {t('sites.chart.confidence')} · {t('sites.chart.wind')}
        </span>
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-3 w-4 rounded-sm"
            style={{ background: 'rgb(255,167,38)', opacity: 0.55, backgroundImage: HATCH }}
          />
          {t('sites.chart.lowConfidence')}
        </span>
      </figcaption>
    </figure>
  );
}
