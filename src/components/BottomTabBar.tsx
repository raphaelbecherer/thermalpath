import { useTranslation } from 'react-i18next';
import { useUiStore, type Tab } from '../store/uiStore';

const TABS: Tab[] = ['map', 'plan', 'learn', 'fly'];

export function BottomTabBar() {
  const { t } = useTranslation();
  const tab = useUiStore((s) => s.tab);
  const setTab = useUiStore((s) => s.setTab);

  return (
    <nav
      aria-label="Main"
      className="grid grid-cols-4 border-t border-slate-700 bg-slate-900 pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => setTab(id)}
          className={`min-h-14 text-base font-semibold ${
            tab === id ? 'text-orange-400' : 'text-slate-300'
          }`}
        >
          {t(`tabs.${id}`)}
        </button>
      ))}
    </nav>
  );
}
