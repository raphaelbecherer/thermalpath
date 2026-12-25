import { useTranslation } from 'react-i18next';

/** Placeholder rows while a list loads. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <div className="skeleton h-7 w-9 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/5" />
            <div className="skeleton h-3 w-3/5" />
          </div>
          <div className="skeleton h-5.5 w-17" />
        </div>
      ))}
    </div>
  );
}

/** Side panel / bottom sheet placeholder while a lazily loaded panel arrives. */
export function PanelSkeleton({ docked = false }: { docked?: boolean }) {
  return (
    <div
      className={
        docked
          ? 'px-5 pt-4'
          : 'panel pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[45%] rounded-t-sheet px-5 pt-4 shadow-sheet md:inset-y-3 md:right-auto md:left-3 md:h-auto md:w-[25rem] md:rounded-card md:shadow-float'
      }
    >
      <div className="skeleton mb-6 h-6 w-2/5" />
      <div className="space-y-3">
        <div className="skeleton h-12" />
        <div className="skeleton h-12" />
        <div className="skeleton h-24" />
      </div>
    </div>
  );
}
