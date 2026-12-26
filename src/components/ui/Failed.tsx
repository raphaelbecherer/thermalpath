import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { IconWarning } from './icons';

/** Stands in for a part of the app that could not be loaded. */
export function Failed({
  title,
  hint,
  reload = true,
  onClose,
  className = '',
  style,
}: {
  title: string;
  hint: string;
  /** Offer to load the app again; not where that cannot help. */
  reload?: boolean;
  onClose?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      style={style}
      className={`flex flex-col items-center justify-center p-6 text-center ${className}`}
    >
      <IconWarning size={26} className="text-caution" />
      <p className="mt-3 text-base leading-6 font-semibold">{title}</p>
      <p className="mt-1 max-w-80 text-[0.8125rem] leading-5 text-pretty text-muted">{hint}</p>
      {(reload || onClose) && (
        <div className="mt-4 flex gap-2">
          {onClose && (
            <button type="button" onClick={onClose} className="btn btn-ghost">
              {t('info.close')}
            </button>
          )}
          {reload && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn btn-secondary"
            >
              {t('common.reload')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
