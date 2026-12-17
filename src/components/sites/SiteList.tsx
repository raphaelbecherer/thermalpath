import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SCORE_STOPS, badgeTextColor, scoreColor, type Rgba } from '../../lib/scoring';
import { filterAndSortSites, type LaunchSite, type SiteSort } from '../../lib/sites';
import { useSitesStore } from '../../store/sitesStore';
import { hh, type SiteDay } from './useSiteHours';
import { IconChevronRight, IconSearch } from '../ui/icons';

const SORTS: SiteSort[] = ['rating', 'name', 'elevation'];

function Badge({ day, loading }: { day: SiteDay | undefined; loading: boolean }) {
  const best = day?.rating.best;
  if (!best) {
    if (loading && !day) return <span className="skeleton h-12 w-12 shrink-0" />;
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-raised-2 text-lg font-bold text-muted">
        –
      </span>
    );
  }
  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(best.score, 25), [0, 0, 0, 0] as Rgba);
  return (
    <span
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control text-xl font-extrabold tabular-nums"
      style={{ background: `rgb(${r},${g},${b})`, color: badgeTextColor(r, g, b) }}
    >
      {Math.round(best.score)}
    </span>
  );
}

export function SiteList({
  days,
  loading = false,
}: {
  days: Record<string, SiteDay>;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const sites = useSitesStore((s) => s.sites);
  const query = useSitesStore((s) => s.query);
  const sort = useSitesStore((s) => s.sort);
  const setQuery = useSitesStore((s) => s.setQuery);
  const setSort = useSitesStore((s) => s.setSort);
  const selectSite = useSitesStore((s) => s.selectSite);
  const list = useMemo(() => {
    const ratings = Object.fromEntries(Object.entries(days).map(([id, d]) => [id, d.rating]));
    return filterAndSortSites(sites, ratings, query, sort);
  }, [sites, days, query, sort]);

  const summary = (site: LaunchSite) => {
    const d = days[site.id];
    if (!d || !d.rating.bestAny) return t('sites.noData');
    if (!d.rating.best) return t('sites.windNever');
    return t('sites.best', {
      score: Math.round(d.rating.best.score),
      time: hh(d.rating.best.hour),
    });
  };

  return (
    <div>
      <div className="relative mb-3">
        <IconSearch
          size={20}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('sites.search')}
          aria-label={t('sites.search')}
          className="field pl-11"
        />
      </div>
      <div className="mb-3 flex items-center gap-3">
        <span className="eyebrow shrink-0">{t('sites.sort')}</span>
        <div role="group" aria-label={t('sites.sort')} className="segmented flex-1">
          {SORTS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className="seg"
            >
              {t(`sites.sortBy.${s}`)}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 && (
        <p className="card px-4 py-6 text-center text-muted">{t('sites.noResults')}</p>
      )}
      <ul className="space-y-1.5" data-testid="site-list">
        {list.map((site) => (
          <li key={site.id}>
            <button
              type="button"
              onClick={() => selectSite(site.id)}
              aria-label={`${site.name}, ${summary(site)}`}
              className="card flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-raised-2"
            >
              <Badge day={days[site.id]} loading={loading} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{site.name}</span>
                <span className="block truncate text-xs text-muted">
                  {site.region} · {t('sites.elevation', { m: site.elevation })} ·{' '}
                  {site.wind.map((d) => t(`compass16.${d}`)).join(' ')}
                </span>
                <span className="block text-xs font-medium text-text">{summary(site)}</span>
              </span>
              <IconChevronRight size={20} className="text-subtle" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
