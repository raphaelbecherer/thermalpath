import { useTranslation } from 'react-i18next';
import { hh } from '../../lib/format';
import { useForecastStore } from '../../store/forecastStore';
import { useSitesStore } from '../../store/sitesStore';
import { IconChevronRight, IconPin } from '../ui/icons';
import { ScoreChip } from '../ui/ScoreChip';
import { useDayBests } from './useSiteHours';

/** Way into the launch sites on phones: the day's best one, or just the title until rated. */
export function BestSiteButton() {
  const { t } = useTranslation();
  const date = useForecastStore((s) => s.date);
  const setPanelOpen = useSitesStore((s) => s.setPanelOpen);
  const open = useSitesStore((s) => s.panelOpen);
  const best = useDayBests()[date];
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={
        best
          ? t('sites.bestSite', {
              name: best.site.name,
              score: Math.round(best.score),
              time: hh(best.hour),
            })
          : t('sites.button')
      }
      onClick={() => setPanelOpen(true)}
      className="surface pointer-events-auto flex h-11 max-w-full items-center gap-2.5 rounded-control pr-2 pl-2.5 text-left transition-colors hover:bg-raised"
    >
      {best ? (
        <>
          <ScoreChip score={best.score} size="md" />
          <span className="min-w-0">
            <span className="block truncate text-[0.875rem] leading-[1.125rem] font-semibold">
              {best.site.name}
            </span>
            <span className="block truncate text-2xs leading-3.5 text-muted">
              {t('sites.button')}
            </span>
          </span>
        </>
      ) : (
        <>
          <IconPin size={19} />
          <span className="text-[0.875rem] font-semibold">{t('sites.button')}</span>
        </>
      )}
      <IconChevronRight size={16} strokeWidth={2} className="shrink-0 text-subtle" />
    </button>
  );
}
