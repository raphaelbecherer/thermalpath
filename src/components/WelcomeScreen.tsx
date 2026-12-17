import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { useDialog } from './ui/useDialog';
import { BrandMark, IconChart, IconRoute, IconShield, IconThermal } from './ui/icons';

const BASE = import.meta.env.BASE_URL;

const POINTS = [
  { key: 'forecast', Icon: IconThermal },
  { key: 'plan', Icon: IconRoute },
  { key: 'learn', Icon: IconChart },
] as const;

/** First-run welcome (shown once; re-open from About). */
export function WelcomeScreen() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.welcomeOpen);
  const setOpen = useUiStore((s) => s.setWelcomeOpen);
  const ref = useDialog<HTMLDivElement>(open, () => setOpen(false));
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-scrim motion-safe:animate-fade-in sm:items-center sm:p-6">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        aria-describedby="welcome-tagline"
        data-testid="welcome"
        tabIndex={-1}
        className="scroll-area relative flex w-full max-w-4xl flex-col overflow-y-auto bg-bg text-text outline-none sm:max-h-[min(92vh,720px)] sm:rounded-sheet sm:shadow-modal md:flex-row md:overflow-hidden"
      >
        <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden md:aspect-auto md:w-[46%]">
          <img
            src={`${BASE}brand/hero-800.webp`}
            srcSet={`${BASE}brand/hero-800.webp 800w, ${BASE}brand/hero-1600.webp 1600w`}
            sizes="(min-width: 768px) 420px, 100vw"
            alt=""
            className="h-full w-full object-cover object-[60%_50%]"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-bg via-bg/20 to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-bg"
          />
        </div>
        <div className="relative -mt-10 flex flex-1 flex-col gap-6 px-6 pb-6 md:mt-0 md:justify-center md:overflow-y-auto md:p-10">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <BrandMark size={44} />
              <h1 id="welcome-title" className="text-3xl font-bold tracking-tight">
                ThermalPath
              </h1>
            </div>
            <p id="welcome-tagline" className="text-lg leading-snug text-muted">
              {t('welcome.tagline')}
            </p>
          </div>
          <ul className="space-y-4">
            {POINTS.map(({ key, Icon }) => (
              <li key={key} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-accent/15 text-accent-text">
                  <Icon size={22} />
                </span>
                <span>
                  <span className="block font-semibold">{t(`welcome.points.${key}.title`)}</span>
                  <span className="block text-sm leading-snug text-muted">
                    {t(`welcome.points.${key}.text`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-2 text-sm text-muted">
            <IconShield size={18} className="mt-px shrink-0 text-caution" />
            {t('welcome.safety')}
          </p>
          <button
            type="button"
            data-autofocus
            onClick={() => setOpen(false)}
            className="btn btn-primary btn-lg btn-block"
          >
            {t('welcome.start')}
          </button>
        </div>
      </div>
    </div>
  );
}
