import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CEILING_STOPS, CLOUD_STOPS, WIND_BANDS } from '../../lib/forecast';
import { rampGradient, SCORE_GRADIENT } from '../../lib/scoring';
import { useForecastStore } from '../../store/forecastStore';
import { useTerrainStore } from '../../store/terrainStore';

/** Stripes as drawn on the map where confidence is low. */
const STRIPES =
  'repeating-linear-gradient(135deg, rgb(242 102 32) 0 3px, rgb(242 102 32 / 0.28) 3px 6px)';

function Row({
  label,
  background,
  ticks,
  children,
  testId,
}: {
  label: string;
  background?: string;
  ticks?: ReactNode[];
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="min-w-0">
      <p className="mb-1.5 text-xs font-semibold">{label}</p>
      {background && (
        <div
          aria-hidden
          // The map's own ground colour, so the colours read as they do on the map.
          className="h-2 rounded-full bg-map-land"
          style={{ backgroundImage: background }}
        />
      )}
      {ticks && (
        <div className="mt-1 flex justify-between text-2xs leading-none text-subtle tabular-nums">
          {ticks.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

function Swatch({ style, children }: { style: React.CSSProperties; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className="h-2.5 w-4 shrink-0 rounded-[3px]" style={style} />
      {children}
    </li>
  );
}

const note = 'mt-1.5 text-2xs leading-snug text-muted';

/** What the colours on the map mean, for every layer that is on. */
export function Legend() {
  const { t } = useTranslation();
  const layers = useForecastStore((s) => s.layers);
  const forecast = useForecastStore((s) => s.forecast);
  const terrain = useTerrainStore((s) => s.source);
  const ceilingSource = forecast?.supplements?.boundary_layer_height
    ? 'ceilingFromGfs'
    : forecast?.available.includes('boundary_layer_height')
      ? 'ceilingFromBlh'
      : 'ceilingFromCloudbase';
  return (
    <div className="grid gap-x-8 gap-y-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
      {layers.score && (
        <Row
          testId="score-legend"
          label={t('forecast.legend.score')}
          background={SCORE_GRADIENT}
          ticks={[0, 25, 50, 75, 100]}
        >
          <ul className="mt-2 space-y-1 text-2xs leading-snug text-muted">
            <Swatch
              style={{
                background: 'linear-gradient(to right, rgb(242 102 32 / 0.3), rgb(242 102 32) 70%)',
              }}
            >
              {t('forecast.legend.scoreFull')}
            </Swatch>
            <Swatch style={{ background: STRIPES }}>
              {t('forecast.legend.scoreLowConfidence')}
            </Swatch>
          </ul>
          {forecast && terrain !== 'dem' && (
            <p className={note}>
              {terrain === 'forecast'
                ? t('forecast.legend.scoreTerrainFallback')
                : t('forecast.legend.scoreTerrainLoading')}
            </p>
          )}
        </Row>
      )}
      {layers.wind && (
        <Row label={t('forecast.legend.wind')}>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-2xs text-muted tabular-nums">
            {WIND_BANDS.map((b, i) => (
              <Swatch
                key={b.color}
                style={{ background: b.color, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.15)' }}
              >
                {i === 0
                  ? `< ${b.max}`
                  : Number.isFinite(b.max)
                    ? `${WIND_BANDS[i - 1]!.max}–${b.max}`
                    : `> ${WIND_BANDS[i - 1]!.max}`}
              </Swatch>
            ))}
          </ul>
        </Row>
      )}
      {layers.ceiling && (
        <Row
          label={t('forecast.legend.ceiling')}
          background={rampGradient(CEILING_STOPS)}
          ticks={CEILING_STOPS.map((s) => s.at)}
        >
          <p className={note}>{t(`forecast.legend.${ceilingSource}`)}</p>
        </Row>
      )}
      {layers.cloud && (
        <Row
          label={t('forecast.legend.cloud')}
          background={rampGradient(CLOUD_STOPS)}
          ticks={[0, 50, 100]}
        />
      )}
      {layers.hotspots && <p className={note}>{t('forecast.legend.hotspots')}</p>}
      {layers.personal && <p className={note}>{t('forecast.legend.personal')}</p>}
    </div>
  );
}
