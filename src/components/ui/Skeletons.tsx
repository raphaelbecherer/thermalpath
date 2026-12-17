import { useTranslation } from 'react-i18next';

/** Placeholder rows while a list loads. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-card p-2">
          <div className="skeleton h-12 w-12 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/3" />
            <div className="skeleton h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Side panel / bottom sheet placeholder while a lazily loaded panel arrives. */
export function PanelSkeleton() {
  return (
    <div className="panel pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[45%] rounded-t-sheet p-4 shadow-sheet md:inset-y-3 md:right-auto md:left-3 md:h-auto md:w-[26rem] md:rounded-card md:shadow-float">
      <div className="skeleton mb-5 h-6 w-1/3" />
      <div className="space-y-3">
        <div className="skeleton h-12" />
        <div className="skeleton h-12" />
        <div className="skeleton h-24" />
      </div>
    </div>
  );
}
