import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { setLanguage } from '../i18n';
import { useDialog } from './ui/useDialog';
import { IconClose, IconExternal, IconSparkle } from './ui/icons';

const BASE = import.meta.env.BASE_URL;

const SOURCES = [
  { name: 'OpenFreeMap', url: 'https://openfreemap.org', note: 'Base map tiles' },
  {
    name: '© OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    note: 'Map data (ODbL)',
  },
  { name: 'OpenMapTiles', url: 'https://openmaptiles.org', note: 'Vector tile schema' },
  {
    name: 'AWS Terrain Tiles / Mapzen',
    url: 'https://registry.opendata.aws/terrain-tiles/',
    note: 'Elevation data',
  },
  { name: 'Open-Meteo', url: 'https://open-meteo.com', note: 'Weather forecast API (CC BY 4.0)' },
  {
    name: 'Open-Meteo Historical Forecast API',
    url: 'https://open-meteo.com/en/docs/historical-forecast-api',
    note: 'Archived forecasts for uploaded flights in Learn mode (CC BY 4.0)',
  },
  { name: 'DWD ICON', url: 'https://www.dwd.de', note: 'Weather model data' },
  {
    name: 'NOAA GFS',
    url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    note: 'Boundary layer height and lifted index (via Open-Meteo)',
  },
  { name: 'suncalc', url: 'https://github.com/mourner/suncalc', note: 'Sun position (BSD-2)' },
  {
    name: 'Turf.js',
    url: 'https://turfjs.org',
    note: 'Geometry for the airspace check in route planning (MIT)',
  },
  { name: 'OpenAIP', url: 'https://www.openaip.net', note: 'Airspace data (CC BY-NC 4.0)' },
  {
    name: 'KK7 thermal maps (Michael von Känel)',
    url: 'https://thermal.kk7.ch',
    note: 'Historical thermal hotspots; also read into the thermal score while the layer is on (CC BY-NC-SA 4.0)',
  },
  {
    name: 'Open Glider Network (OGN)',
    url: 'https://www.glidernet.org',
    note: 'Live nearby-pilot climbs in Fly mode via the ThermalPath relay, when configured. OGN data usage rules apply: aircraft with no-tracking or stealth flags are never shown.',
  },
  {
    name: 'Launch sites',
    url: 'https://github.com/raphaelbecherer/thermalpath/blob/main/public/data/sites.json',
    note: 'Hand-curated from public knowledge; approximate',
  },
  {
    name: 'Inter typeface (Rasmus Andersson)',
    url: 'https://rsms.me/inter/',
    note: 'UI font, bundled with the app (SIL Open Font License 1.1)',
  },
];

export function AboutDialog() {
  const { t, i18n } = useTranslation();
  const open = useUiStore((s) => s.aboutOpen);
  const setOpen = useUiStore((s) => s.setAboutOpen);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setWelcomeOpen = useUiStore((s) => s.setWelcomeOpen);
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
        className="panel flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-sheet shadow-modal outline-none motion-safe:animate-sheet-in sm:rounded-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto">
          <div className="relative h-44 overflow-hidden sm:h-52">
            <img
              src={`${BASE}brand/pilot-600.webp`}
              alt=""
              className="h-full w-full object-cover object-[50%_28%]"
            />
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-surface via-surface/30 to-transparent"
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('about.close')}
              className="map-btn absolute top-3 right-3"
            >
              <IconClose size={22} />
            </button>
            <div className="absolute inset-x-5 bottom-3">
              <h2 id="about-title" className="text-2xl font-bold tracking-tight">
                {t('about.title')}
              </h2>
            </div>
          </div>
          <div className="space-y-6 px-5 pt-2 pb-5">
            <p className="text-muted">{t('about.intro')}</p>

            <section className="space-y-3" aria-labelledby="about-settings">
              <h3 id="about-settings" className="eyebrow">
                {t('about.settings')}
              </h3>
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3">
                <span className="text-sm font-semibold text-muted">{t('about.language')}</span>
                <div role="group" aria-label={t('about.language')} className="segmented">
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
                </div>
                <span className="text-sm font-semibold text-muted">{t('about.theme')}</span>
                <div role="group" aria-label={t('about.theme')} className="segmented">
                  {(['dark', 'light'] as const).map((th) => (
                    <button
                      key={th}
                      type="button"
                      aria-pressed={theme === th}
                      onClick={() => theme !== th && toggleTheme()}
                      className="seg"
                    >
                      {th === 'dark' ? t('map.themeDark') : t('map.themeLight')}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setWelcomeOpen(true);
                }}
                className="btn btn-secondary btn-block"
              >
                <IconSparkle size={18} />
                {t('about.showWelcome')}
              </button>
            </section>

            <section aria-labelledby="about-sources">
              <h3 id="about-sources" className="eyebrow mb-2">
                {t('about.sources')}
              </h3>
              <ul className="divide-y divide-border">
                {SOURCES.map((s) => (
                  <li key={s.name} className="py-2.5">
                    <a
                      className="inline-flex items-center gap-1 font-semibold text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-accent-text"
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {s.name}
                      <IconExternal size={14} />
                    </a>
                    <p className="text-sm leading-snug text-muted">{s.note}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-subtle">{t('about.imagery')}</p>
            </section>
          </div>
        </div>
        <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            data-autofocus
            onClick={() => setOpen(false)}
            className="btn btn-primary btn-block"
          >
            {t('about.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
