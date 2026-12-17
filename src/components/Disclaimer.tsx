import { useTranslation } from 'react-i18next';
import { IconShield } from './ui/icons';

/** Persistent safety disclaimer (SPEC §9). Intentionally not dismissible. */
export function Disclaimer() {
  const { t } = useTranslation();
  return (
    <p
      role="note"
      className="relative z-40 flex items-center justify-center gap-2 border-b border-border/70 bg-bg px-3 pt-[max(0.3125rem,env(safe-area-inset-top))] pb-[0.3125rem] text-[0.6875rem] leading-snug text-muted"
    >
      <IconShield size={14} className="shrink-0 text-caution" />
      <span className="max-w-4xl">{t('disclaimer')}</span>
    </p>
  );
}
