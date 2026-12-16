import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SCORE_STOPS, scoreColor, type Rgba } from '../../lib/scoring';
import { filterAndSortSites, type LaunchSite, type SiteSort } from '../../lib/sites';
import { useSitesStore } from '../../store/sitesStore';
import { hh, type SiteDay } from './useSiteHours';

const SORTS: SiteSort[] = ['rating', 'name', 'elevation'];

function Badge({ day }: { day: SiteDay | undefined }) {
  const best = day?.rating.best;
  if (!best) {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-700 text-lg font-bold text-slate-300">
        –
      </span>
    );
  }
  const [r, g, b] = scoreColor(SCORE_STOPS, Math.max(best.score, 25), [0, 0, 0, 0] as Rgba);
  return (
    <span
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-black text-slate-950"
      style={{ background: `rgb(${r},${g},${b})` }}
    >
      {Math.round(best.score)}
    </span>
  );
}

export function SiteList({ days }: { days: Record<string, SiteDay> }) {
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
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('sites.search')}
        aria-label={t('sites.search')}
        className="mb-2 min-h-12 w-full rounded-xl bg-slate-800 px-3 text-white placeholder:text-slate-400"
      />
      <div role="group" aria-label={t('sites.sort')} className="mb-2 flex items-center gap-2">
        <span className="text-xs text-slate-400">{t('sites.sort')}</span>
        {SORTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sort === s}
            onClick={() => setSort(s)}
            className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${
              sort === s ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-200'
            }`}
          >
            {t(`sites.sortBy.${s}`)}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="py-4 text-slate-300">{t('sites.noResults')}</p>}
      <ul className="space-y-1" data-testid="site-list">
        {list.map((site) => (
          <li key={site.id}>
            <button
              type="button"
              onClick={() => selectSite(site.id)}
              aria-label={`${site.name}, ${summary(site)}`}
              className="flex min-h-16 w-full items-center gap-3 rounded-xl bg-slate-800/80 px-3 py-2 text-left hover:bg-slate-700"
            >
              <Badge day={days[site.id]} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{site.name}</span>
                <span className="block truncate text-xs text-slate-400">
                  {site.region} · {t('sites.elevation', { m: site.elevation })} ·{' '}
                  {site.wind.map((d) => t(`compass16.${d}`)).join(' ')}
                </span>
                <span className="block text-xs text-slate-200">{summary(site)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
