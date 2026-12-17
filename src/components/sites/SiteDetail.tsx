import { useTranslation } from 'react-i18next';
import { compass16 } from '../../lib/sites';
import type { LaunchSite } from '../../lib/sites';
import { useForecastStore } from '../../store/forecastStore';
import { BestWindowChart } from './BestWindowChart';
import { hh, type SiteDay } from './useSiteHours';
import { FIT_STYLE } from './fitStyle';
import { SaveAreaButton } from './SaveAreaButton';
import { IconChevronDown, IconMap, IconWarning } from '../ui/icons';

const round = (x: number, step = 1) => Math.round(x / step) * step;

/** Compact "10:00, 12:00–14:00" list of hours. */
function hourRanges(hours: number[]): string {
  const out: string[] = [];
  let start = -1;
  let prev = -1;
  const flush = () => {
    if (start >= 0) out.push(start === prev ? hh(start) : `${hh(start)}–${hh(prev)}`);
  };
  for (const h of [...hours].sort((a, b) => a - b)) {
    if (h !== prev + 1) {
      flush();
      start = h;
    }
    prev = h;
  }
  flush();
  return out.join(', ');
}

interface Props {
  site: LaunchSite;
  day: SiteDay | undefined;
  onShowOnMap: () => void;
}

/** Best-window chart for one site, with its wind fit and weather-risk warnings (always shown). */
export function SiteDetail({ site, day, onShowOnMap }: Props) {
  const { t, i18n } = useTranslation();
  const hour = useForecastStore((s) => s.hour);
  const setHour = useForecastStore((s) => s.setHour);
  const lang = i18n.language.startsWith('de') ? 'de' : 'en';
  const dirs = site.wind.map((d) => t(`compass16.${d}`)).join(', ');

  const warnings: string[] = [];
  if (day) {
    const hrs = (pred: (x: SiteDay['hours'][number]) => boolean) =>
      day.hours.filter(pred).map((x) => x.hour);
    const od = hrs((x) => x.odRisk !== 'low');
    const pr = hrs((x) => x.precip > 0.2);
    const w8 = hrs((x) => x.wind850 > 25);
    const st = hrs((x) => x.fit === 'strong');
    if (od.length) warnings.push(t('sites.warnings.overdevelopment', { hours: hourRanges(od) }));
    if (pr.length) warnings.push(t('sites.warnings.precipitation', { hours: hourRanges(pr) }));
    if (w8.length) warnings.push(t('sites.warnings.wind850', { hours: hourRanges(w8) }));
    if (st.length) warnings.push(t('sites.warnings.strong', { hours: hourRanges(st) }));
  }

  const w = day?.rating.window ?? null;
  const reason = !day
    ? t('sites.chart.reasonData')
    : !day.rating.windOk
      ? t('sites.chart.reasonWind')
      : day.rating.bestAny
        ? t('sites.chart.reasonScore')
        : t('sites.chart.reasonData');
  const sel = day?.hours.find((x) => x.hour === hour);

  return (
    <div data-testid="site-detail">
      <div className="mb-4">
        <h3 className="text-xl font-bold tracking-tight">{site.name}</h3>
        <p className="text-xs text-muted">
          {site.region} · {t('sites.elevation', { m: site.elevation })} ·{' '}
          {t('sites.launchWind', { dirs })}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{site.note[lang]}</p>
      </div>

      {warnings.length > 0 && (
        <div role="alert" className="alert alert-danger mb-4">
          <IconWarning size={20} />
          <ul className="list-none space-y-1">
            {warnings.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      <h4 className="eyebrow mb-1">{t('sites.chart.title')}</h4>
      <p data-testid="best-window" className="mb-3 text-sm">
        {w ? (
          <>
            {/* A window of hours h0..h1 covers h0:00 to (h1 + 1):00. */}
            <strong className="display block text-xl text-text">
              {t('sites.chart.window', { start: hh(w.start), end: hh(w.end + 1) })}
            </strong>
            <span className="block text-xs text-muted">
              {t('sites.chart.peak', {
                score: round(w.peakScore),
                time: hh(w.peakHour),
                pct: Number.isFinite(w.meanConfidence) ? round(w.meanConfidence * 100) : '–',
              })}
            </span>
          </>
        ) : (
          <span>
            <strong>{t('sites.chart.none')}</strong>: {reason}
          </span>
        )}
      </p>

      {day && (
        <BestWindowChart
          site={site}
          hours={day.hours}
          window={w}
          selectedHour={hour}
          onSelectHour={setHour}
        />
      )}

      {sel && Number.isFinite(sel.score) && (
        <p data-testid="site-hour" className="card mt-3 px-3 py-2 text-sm tabular-nums">
          <strong>{hh(sel.hour)}</strong> · {round(sel.score)} / 100 · {round(sel.confidence * 100)}{' '}
          % · {sel.climb.toFixed(1)} m/s
          {Number.isFinite(sel.ceiling) ? ` · ${round(sel.ceiling, 10)} m` : ''}
          <br />
          <span style={{ color: FIT_STYLE[sel.fit].color }}>{FIT_STYLE[sel.fit].icon}</span>{' '}
          {t(`sites.fit.${sel.fit}`)}
          {sel.wind &&
            ` · ${round(sel.wind.speed)} km/h ${t(`compass16.${compass16(sel.wind.dirFrom)}`)}`}
        </p>
      )}
      <p className="mt-1.5 text-2xs text-subtle">{t('sites.chart.tapHint')}</p>

      {day && (
        <details className="group mt-2 text-sm">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-semibold text-muted hover:text-text [&::-webkit-details-marker]:hidden">
            {t('sites.chart.table')}
            <IconChevronDown size={20} className="transition-transform group-open:rotate-180" />
          </summary>
          <table className="w-full text-right text-xs tabular-nums">
            <thead className="text-muted">
              <tr>
                {(['time', 'score', 'conf', 'climb', 'ceiling', 'wind'] as const).map((c) => (
                  <th key={c} className="px-1 py-1 font-normal first:text-left">
                    {t(`sites.chart.col.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {day.hours.map((x) => (
                <tr key={x.hour} className="border-t border-border">
                  <td className="px-1 py-1 text-left">{hh(x.hour)}</td>
                  <td className="px-1">{Number.isFinite(x.score) ? round(x.score) : '–'}</td>
                  <td className="px-1">
                    {Number.isFinite(x.confidence) ? `${round(x.confidence * 100)} %` : '–'}
                  </td>
                  <td className="px-1">{Number.isFinite(x.climb) ? x.climb.toFixed(1) : '–'}</td>
                  <td className="px-1">
                    {Number.isFinite(x.ceiling) ? round(x.ceiling, 10) : '–'}
                  </td>
                  <td className="px-1">
                    {x.wind
                      ? `${round(x.wind.speed)} ${t(`compass16.${compass16(x.wind.dirFrom)}`)}`
                      : '–'}{' '}
                    <span style={{ color: FIT_STYLE[x.fit].color }}>{FIT_STYLE[x.fit].icon}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <button type="button" onClick={onShowOnMap} className="btn btn-secondary btn-block mt-3">
        <IconMap size={20} />
        {t('sites.showOnMap')}
      </button>
      <SaveAreaButton key={site.id} site={site} />
    </div>
  );
}
