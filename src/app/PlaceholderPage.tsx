import { useTranslation } from 'react-i18next';
import type { Tab } from '../store/uiStore';

export function PlaceholderPage({ tab }: { tab: Exclude<Tab, 'map' | 'plan'> }) {
  const { t } = useTranslation();
  return (
    <section className="flex h-full items-center justify-center p-6 text-center">
      <div className="max-w-md">
        <h1 className="mb-3 text-2xl font-bold">{t(`tabs.${tab}`)}</h1>
        <p className="text-slate-300">{t(`comingSoon.${tab}`)}</p>
      </div>
    </section>
  );
}
