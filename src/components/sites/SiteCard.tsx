import { useTranslation } from 'react-i18next';
import { useSitesStore } from '../../store/sitesStore';
import { IconArrowRight, IconChevronRight, IconClose, IconWarning } from '../ui/icons';
import { ScoreChip } from '../ui/ScoreChip';
import { MiniBars } from './MiniBars';
import { planFromSite } from './planFrom';
import { siteSummary, siteWarnings, siteWindow, windShort } from './siteText';
import { useSiteDays, useSitesLoading } from './useSiteHours';
import { WindArrow } from './WindFitBadge';

/** The launch site tapped on the map, in short (phones and tablets). */
export function SiteCard({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const site = useSitesStore((s) => s.sites.find((x) => x.id === s.selectedId));
  const selectSite = useSitesStore((s) => s.selectSite);
  const setPanelOpen = useSitesStore((s) => s.setPanelOpen);
  const day = useSiteDays()[site?.id ?? ''];
  const pending = useSitesLoading() && !day;
  if (!site) return null;
  const best = day?.rating.best ?? null;
  const at = best && day?.hours.find((h) => h.hour === best.hour);
  const warnings = siteWarnings(t, day);
  return (
    <section
      aria-label={site.name}
      data-testid="site-card"
      className={`surface scroll-area pointer-events-auto overflow-y-auto overscroll-contain px-4 pt-3 pb-3.5 motion-safe:animate-sheet-in ${className}`}
    >
      <div className="flex items-start gap-3">
        {pending ? (
          <span aria-hidden className="skeleton mt-0.5 h-13 w-15 shrink-0" />
        ) : (
          <ScoreChip score={best ? best.score : null} size="lg" className="mt-0.5" />
        )}
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="truncate text-base leading-6 font-semibold">{site.name}</h2>
          <p className="truncate text-[0.8125rem] leading-5 text-muted">
            {site.region} · {t('sites.elevation', { m: site.elevation })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectSite(null)}
          aria-label={t('info.close')}
          className="btn btn-ghost btn-icon -mt-1 -mr-2"
        >
          <IconClose size={20} />
        </button>
      </div>
      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-muted">{t('sites.chart.title')}</p>
          {pending ? (
            <div role="status" aria-label={t('common.loading')} className="h-11">
              <span className="skeleton mt-1 block h-4.5 w-28" />
              <span className="skeleton mt-2 block h-3 w-40" />
            </div>
          ) : (
            <>
              <p className="num text-lg leading-6 font-semibold">
                {siteWindow(day) ?? t('sites.chart.none')}
              </p>
              <p className="flex items-center gap-1.5 truncate text-[0.8125rem] leading-5 text-muted tabular-nums">
                {at ? (
                  <>
                    <WindArrow dirFrom={at.wind?.dirFrom} fit={at.fit} size={14} />
                    {windShort(t, at.wind)} · {t(`sites.fit.${at.fit}`)}
                  </>
                ) : (
                  siteSummary(t, day)
                )}
              </p>
            </>
          )}
        </div>
        {day && <MiniBars hours={day.hours} />}
      </div>
      {warnings.length > 0 && (
        <div role="alert" className="alert alert-danger mt-3">
          <IconWarning size={18} strokeWidth={2} />
          <ul className="space-y-0.5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="btn btn-secondary btn-sm flex-1"
        >
          {t('sites.openDetails')}
          <IconChevronRight size={17} strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => void planFromSite(site)}
          className="btn btn-secondary btn-sm flex-1"
        >
          {t('sites.planHere')}
          <IconArrowRight size={17} strokeWidth={2} />
        </button>
      </div>
    </section>
  );
}
