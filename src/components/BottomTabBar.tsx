import { useTranslation } from 'react-i18next';
import { useUiStore, type Tab } from '../store/uiStore';
import { BrandMark, IconChart, IconGlider, IconMap, IconRoute } from './ui/icons';

const TABS: Array<{ id: Tab; Icon: typeof IconMap }> = [
  { id: 'map', Icon: IconMap },
  { id: 'plan', Icon: IconRoute },
  { id: 'learn', Icon: IconChart },
  { id: 'fly', Icon: IconGlider },
];

/** Bottom tab bar on phones and tablets; a left navigation rail on wide screens. */
export function BottomTabBar() {
  const { t } = useTranslation();
  const tab = useUiStore((s) => s.tab);
  const setTab = useUiStore((s) => s.setTab);

  return (
    <nav
      aria-label={t('nav.main')}
      className="relative z-30 order-last grid grid-cols-4 border-t border-border/70 bg-bg px-1 pb-[env(safe-area-inset-bottom)] lg:order-first lg:flex lg:w-24 lg:flex-col lg:gap-1 lg:border-t-0 lg:border-r lg:border-border/70 lg:px-2 lg:pt-3 lg:pb-3"
    >
      <div className="hidden justify-center pb-4 lg:flex" title="ThermalPath">
        <BrandMark size={40} />
      </div>
      {TABS.map(({ id, Icon }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => setTab(id)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-control text-[0.6875rem] font-medium tracking-wide transition-colors lg:min-h-18 ${
              active ? 'text-text' : 'text-subtle hover:text-text'
            }`}
          >
            <span
              className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${
                active
                  ? 'bg-accent/15 text-accent-text shadow-[inset_0_0_0_1px_rgb(255_138_61/0.3)]'
                  : ''
              }`}
            >
              <Icon size={22} />
            </span>
            {t(`tabs.${id}`)}
          </button>
        );
      })}
    </nav>
  );
}
