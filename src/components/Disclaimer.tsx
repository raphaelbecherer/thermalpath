import { useTranslation } from 'react-i18next';

/**
 * Persistent safety disclaimer (SPEC §9): a strip above everything on phones, a status bar at
 * the bottom of wide screens. Intentionally not dismissible.
 */
export function Disclaimer() {
  const { t } = useTranslation();
  return (
    <p
      role="note"
      className="relative z-40 shrink-0 border-b border-border bg-bg px-2 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1 text-center text-[0.65625rem] leading-[0.875rem] text-muted sm:text-2xs lg:order-last lg:border-t lg:border-b-0 lg:py-1"
    >
      {t('disclaimer')}
    </p>
  );
}
