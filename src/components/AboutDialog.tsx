import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';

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
];

export function AboutDialog() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.aboutOpen);
  const setOpen = useUiStore((s) => s.setAboutOpen);
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
      onClick={() => setOpen(false)}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-slate-900 p-6 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="about-title" className="mb-2 text-xl font-bold">
          {t('about.title')}
        </h2>
        <p className="mb-4 text-slate-300">{t('about.intro')}</p>
        <h3 className="mb-2 font-semibold">{t('about.sources')}</h3>
        <ul className="mb-6 space-y-2">
          {SOURCES.map((s) => (
            <li key={s.name}>
              <a
                className="text-orange-400 underline"
                href={s.url}
                target="_blank"
                rel="noreferrer"
              >
                {s.name}
              </a>
              <span className="text-slate-400"> — {s.note}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-12 w-full rounded-xl bg-orange-500 font-semibold text-slate-950"
        >
          {t('about.close')}
        </button>
      </div>
    </div>
  );
}
