import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaStore } from '../store/pwaStore';
import { useUiStore, type ThemeSetting } from '../store/uiStore';
import { setLanguage } from '../i18n';
import { useDialog } from './ui/useDialog';
import { IconCheck, IconClose, IconExternal, IconInstall, IconSparkle } from './ui/icons';

const BASE = import.meta.env.BASE_URL;

/** Names stay as published; notes are translated (about.notes.*). */
const SOURCES = [
  { name: 'Open-Meteo', url: 'https://open-meteo.com', note: 'openMeteo' },
  {
    name: 'Open-Meteo Historical Forecast API',
    url: 'https://open-meteo.com/en/docs/historical-forecast-api',
    note: 'openMeteoHistorical',
  },
  { name: 'DWD ICON', url: 'https://www.dwd.de', note: 'dwd' },
  {
    name: 'NOAA GFS',
    url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    note: 'gfs',
  },
  { name: 'OpenAIP', url: 'https://www.openaip.net', note: 'openaip' },
  {
    name: 'KK7 thermal maps (Michael von Känel)',
    url: 'https://thermal.kk7.ch',
    note: 'kk7',
  },
  {
    name: 'Open Glider Network (OGN)',
    url: 'https://www.glidernet.org',
    note: 'ogn',
  },
  { name: 'OpenFreeMap', url: 'https://openfreemap.org', note: 'openfreemap' },
  {
    name: '© OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    note: 'osm',
  },
  { name: 'OpenMapTiles', url: 'https://openmaptiles.org', note: 'openmaptiles' },
  {
    name: 'AWS Terrain Tiles / Mapzen',
    url: 'https://registry.opendata.aws/terrain-tiles/',
    note: 'terrain',
  },
  {
    name: 'Launch sites',
    url: 'https://github.com/raphaelbecherer/thermalpath/blob/main/public/data/sites.json',
    note: 'sites',
  },
  { name: 'suncalc', url: 'https://github.com/mourner/suncalc', note: 'suncalc' },
  {
    name: 'Turf.js',
    url: 'https://turfjs.org',
    note: 'turf',
  },
  {
    name: 'Inter typeface (Rasmus Andersson)',
    url: 'https://rsms.me/inter/',
    note: 'inter',
  },
];

const THEMES: Array<{ id: ThemeSetting; label: 'themeAuto' | 'themeLight' | 'themeDark' }> = [
  { id: 'auto', label: 'themeAuto' },
  { id: 'light', label: 'themeLight' },
  { id: 'dark', label: 'themeDark' },
];

function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="field-label">{label}</p>
      <div role="group" aria-label={label} className="segmented">
        {children}
      </div>
      {hint && <p className="mt-2 text-xs leading-4 text-subtle">{hint}</p>}
    </div>
  );
}

/** Settings, what the app is, and the attribution of every data source (CLAUDE.md). */
export function AboutDialog() {
  const { t, i18n } = useTranslation();
  const open = useUiStore((s) => s.aboutOpen);
  const setOpen = useUiStore((s) => s.setAboutOpen);
  const themeSetting = useUiStore((s) => s.themeSetting);
  const setTheme = useUiStore((s) => s.setTheme);
  const setWelcomeOpen = useUiStore((s) => s.setWelcomeOpen);
  const installEvent = usePwaStore((s) => s.installEvent);
  const offlineReady = usePwaStore((s) => s.offlineReady);
  const setPwa = usePwaStore((s) => s.set);
  const ref = useDialog<HTMLDivElement>(open, () => setOpen(false));
  if (!open) return null;
  const lang = i18n.language.startsWith('de') ? 'de' : 'en';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim motion-safe:animate-fade-in sm:items-center sm:p-6"
      onClick={() => setOpen(false)}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        tabIndex={-1}
        className="panel flex max-h-[92%] w-full max-w-lg flex-col overflow-hidden rounded-t-sheet shadow-modal outline-none motion-safe:animate-sheet-in sm:max-h-[min(90%,52rem)] sm:rounded-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center border-b border-border py-2 pr-2 pl-5">
          <h2 id="about-title" className="flex-1 text-lg font-semibold">
            {t('about.title')}
          </h2>
          <button
            type="button"
            data-autofocus
            onClick={() => setOpen(false)}
            aria-label={t('about.close')}
            className="btn btn-ghost btn-icon"
          >
            <IconClose size={22} />
          </button>
        </header>
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="space-y-5">
            <Setting label={t('about.theme')} hint={t('about.themeHint')}>
              {THEMES.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={themeSetting === id}
                  onClick={() => setTheme(id)}
                  className="seg"
                >
                  {t(`about.${label}`)}
                </button>
              ))}
            </Setting>
            <Setting label={t('about.language')}>
              {(['en', 'de'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  lang={l}
                  aria-pressed={lang === l}
                  onClick={() => setLanguage(l)}
                  className="seg"
                >
                  {l === 'en' ? 'English' : 'Deutsch'}
                </button>
              ))}
            </Setting>
          </div>

          <section aria-labelledby="about-app" className="mt-8">
            <h3 id="about-app" className="text-base font-semibold">
              {t('about.about')}
            </h3>
            <img
              src={`${BASE}brand/pilot-600.webp`}
              alt=""
              className="mt-3 h-36 w-full rounded-card object-cover object-[50%_46%]"
            />
            <p className="mt-3 text-sm leading-5 text-muted">{t('about.intro')}</p>
            {offlineReady && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
                <IconCheck size={16} strokeWidth={2.25} className="text-success" />
                {t('pwa.offlineReady')}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {installEvent && (
                <button
                  type="button"
                  onClick={() => {
                    setPwa({ installEvent: null });
                    void installEvent.prompt().catch(() => undefined);
                  }}
                  className="btn btn-primary btn-sm flex-1"
                >
                  <IconInstall size={18} />
                  {t('pwa.install')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setWelcomeOpen(true);
                }}
                className="btn btn-secondary btn-sm flex-1"
              >
                <IconSparkle size={18} />
                {t('about.showWelcome')}
              </button>
            </div>
          </section>

          <section aria-labelledby="about-sources" className="mt-8">
            <h3 id="about-sources" className="text-base font-semibold">
              {t('about.sources')}
            </h3>
            <ul className="mt-1 divide-y divide-border">
              {SOURCES.map((s) => (
                <li key={s.name} className="py-2.5">
                  <a
                    className="inline-flex items-center gap-1.5 text-sm font-semibold underline decoration-border-strong/60 underline-offset-3 hover:decoration-text"
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {s.name}
                    <IconExternal size={13} className="text-subtle" />
                  </a>
                  <p className="mt-0.5 text-[0.8125rem] leading-[1.125rem] text-muted">
                    {t(`about.notes.${s.note}`)}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-4 text-subtle">{t('about.imagery')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
