import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { filterAndSortSites, type LaunchSite, type SiteSort } from '../../lib/sites';
import { useSitesStore } from '../../store/sitesStore';
import { IconSearch } from '../ui/icons';
import { ScoreChip } from '../ui/ScoreChip';
import { MiniBars } from './MiniBars';
import { siteSummary, siteWindow, windShort } from './siteText';
import type { SiteDay, SiteDays } from './useSiteHours';
import { WindArrow } from './WindFitBadge';

const SORTS: SiteSort[] = ['rating', 'name', 'elevation'];

function SiteRow({
  site,
  day,
  loading,
}: {
  site: LaunchSite;
  day: SiteDay | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const selectSite = useSitesStore((s) => s.selectSite);
  const best = day?.rating.best ?? null;
  const at = best && day?.hours.find((h) => h.hour === best.hour);
  const pending = loading && !day;
  const summary = pending ? t('sites.forecastLoading') : siteSummary(t, day);
  return (
    <button
      type="button"
      onClick={() => selectSite(site.id)}
      aria-label={`${site.name}, ${summary}`}
      title={summary}
      className="flex w-full items-center gap-3 rounded-control px-2 py-2.5 text-left transition-colors hover:bg-raised"
    >
      {pending ? (
        <span aria-hidden className="skeleton h-7 w-9 shrink-0" />
      ) : (
        <ScoreChip score={best ? best.score : null} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] leading-5 font-semibold">{site.name}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs leading-4 whitespace-nowrap text-muted tabular-nums">
          {best && at ? (
            <>
              {siteWindow(day) ?? summary}
              <WindArrow dirFrom={at.wind?.dirFrom} fit={at.fit} size={13} />
              {windShort(t, at.wind)}
            </>
          ) : (
            <>
              {t('sites.elevation', { m: site.elevation })}
              {/* Without forecasts at all, one line above the list says so. */}
              {day && ` · ${summary}`}
            </>
          )}
        </span>
      </span>
      {day && <MiniBars hours={day.hours} />}
    </button>
  );
}

/** All launch sites with the day's rating: best first, or by name or elevation. */
export function SiteList({ days, loading = false }: { days: SiteDays; loading?: boolean }) {
  const { t } = useTranslation();
  const sites = useSitesStore((s) => s.sites);
  const query = useSitesStore((s) => s.query);
  const sort = useSitesStore((s) => s.sort);
  const setQuery = useSitesStore((s) => s.setQuery);
  const setSort = useSitesStore((s) => s.setSort);
  const list = useMemo(() => {
    const ratings = Object.fromEntries(Object.entries(days).map(([id, d]) => [id, d.rating]));
    return filterAndSortSites(sites, ratings, query, sort);
  }, [sites, days, query, sort]);

  return (
    <div>
      <div className="mb-2 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <IconSearch
            size={17}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('sites.searchShort')}
            aria-label={t('sites.search')}
            className="field min-h-11 pl-9"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SiteSort)}
          aria-label={t('sites.sort')}
          className="field min-h-11 w-auto text-[0.875rem]"
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`sites.sortBy.${s}`)}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 && (
        <p className="py-8 text-center text-sm text-muted">{t('sites.noResults')}</p>
      )}
      <ul data-testid="site-list" className="-mx-2">
        {list.map((site) => (
          <li
            key={site.id}
            className="relative before:absolute before:inset-x-2 before:top-0 before:border-t before:border-border first:before:hidden"
          >
            <SiteRow site={site} day={days[site.id]} loading={loading} />
          </li>
        ))}
      </ul>
    </div>
  );
}
