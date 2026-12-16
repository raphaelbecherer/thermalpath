import { useTranslation } from 'react-i18next';

/** Persistent safety disclaimer (SPEC §9). Intentionally not dismissible. */
export function Disclaimer() {
  const { t } = useTranslation();
  return (
    <p role="note" className="bg-amber-400 px-3 py-1 text-center text-xs text-slate-950">
      {t('disclaimer')}
    </p>
  );
}
