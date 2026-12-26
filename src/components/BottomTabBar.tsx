import { useTranslation } from 'react-i18next';
import { useUiStore, type Tab } from '../store/uiStore';
import { BrandMark, IconChart, IconGlider, IconMap, IconRoute, IconSettings } from './ui/icons';

const TABS: Array<{ id: Tab; Icon: typeof IconMap }> = [
  { id: 'map', Icon: IconMap },
  { id: 'plan', Icon: IconRoute },
  { id: 'learn', Icon: IconChart },
  { id: 'fly', Icon: IconGlider },
];

const item =
  'group flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-control text-2xs transition-colors lg:min-h-15 lg:w-full lg:gap-1';
const pill = 'flex h-7 w-14 items-center justify-center rounded-full transition-colors lg:h-8';

/** Bottom tab bar on phones and tablets; a slim navigation rail on wide screens. */
export function BottomTabBar() {
  const { t } = useTranslation();
  const tab = useUiStore((s) => s.tab);
  const setTab = useUiStore((s) => s.setTab);
  const inFlight = useUiStore((s) => s.inFlight);
  const aboutOpen = useUiStore((s) => s.aboutOpen);
  const setAboutOpen = useUiStore((s) => s.setAboutOpen);

  return (
    <div
      className={`relative z-30 order-last shrink-0 flex-col border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] lg:order-first lg:flex lg:w-21 lg:items-center lg:border-t-0 lg:border-r lg:px-1 lg:py-3 ${
        inFlight ? 'hidden' : 'flex'
      }`}
    >
      <div className="hidden pb-4 lg:block" title="ThermalPath">
        <BrandMark size={36} />
      </div>
      <nav
        aria-label={t('nav.main')}
        className="grid grid-cols-4 px-1 lg:flex lg:w-full lg:flex-col lg:gap-1 lg:px-0"
      >
        {TABS.map(({ id, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`${item} ${
                active ? 'font-semibold text-text' : 'font-medium text-subtle hover:text-text'
              }`}
            >
              <span className={`${pill} ${active ? 'bg-raised-2' : 'group-hover:bg-raised'}`}>
                <Icon size={21} />
              </span>
              {t(`tabs.${id}`)}
            </button>
          );
        })}
      </nav>
      {/* Phones have this button on the map. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aboutOpen}
        onClick={() => setAboutOpen(true)}
        className={`${item} mt-auto hidden font-medium text-subtle hover:text-text lg:flex`}
      >
        <span className={`${pill} group-hover:bg-raised`}>
          <IconSettings size={21} />
        </span>
        <span className="max-w-full truncate">{t('map.settings')}</span>
      </button>
    </div>
  );
}
