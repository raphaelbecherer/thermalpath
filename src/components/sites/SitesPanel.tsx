import { useTranslation } from 'react-i18next';
import { useSitesStore } from '../../store/sitesStore';
import { DaySelector } from '../dock/DaySelector';
import { IconBack, IconClose } from '../ui/icons';
import { useDialog } from '../ui/useDialog';
import { SiteBrowser } from './SiteBrowser';

/** Launch sites as a sheet over the map (phones and tablets; wide screens dock them). */
export function SitesPanel() {
  const { t } = useTranslation();
  const open = useSitesStore((s) => s.panelOpen);
  const selected = useSitesStore((s) => s.sites.some((x) => x.id === s.selectedId));
  const setPanelOpen = useSitesStore((s) => s.setPanelOpen);
  const selectSite = useSitesStore((s) => s.selectSite);
  const ref = useDialog<HTMLElement>(open, () => setPanelOpen(false));
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-30">
      <div
        aria-hidden
        className="absolute inset-0 bg-scrim motion-safe:animate-fade-in"
        onClick={() => setPanelOpen(false)}
      />
      <section
        ref={ref}
        role="dialog"
        aria-label={t('sites.title')}
        data-testid="sites-panel"
        tabIndex={-1}
        className="panel absolute inset-x-0 top-10 bottom-0 flex flex-col rounded-t-sheet shadow-sheet outline-none motion-safe:animate-sheet-in md:right-auto md:w-[26rem] md:rounded-tl-none"
      >
        <header className="flex items-center gap-2 py-2 pr-2 pl-5">
          {selected ? (
            <button
              type="button"
              onClick={() => selectSite(null)}
              className="btn btn-ghost btn-sm -ml-3 px-3"
            >
              <IconBack size={18} />
              {t('sites.back')}
            </button>
          ) : (
            <h2 className="text-lg font-semibold tracking-tight">{t('sites.title')}</h2>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setPanelOpen(false)}
            aria-label={t('sites.close')}
            className="btn btn-ghost btn-icon"
          >
            <IconClose size={22} />
          </button>
        </header>
        <div className="px-5 pb-3">
          <DaySelector />
        </div>
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border px-5 pt-4 pb-5">
          <SiteBrowser onShowOnMap={() => setPanelOpen(false)} />
        </div>
      </section>
    </div>
  );
}
