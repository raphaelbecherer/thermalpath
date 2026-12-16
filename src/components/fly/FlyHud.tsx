import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { config } from '../../config';
import { bearingLabel, type MarginClass } from '../../lib/fly';
import { useFlyStore } from '../../store/flyStore';
import { useForecastStore } from '../../store/forecastStore';
import { useTerrainStore } from '../../store/terrainStore';
import { useAirspaceStore } from '../../store/airspaceStore';
import { flyView } from '../../app/fly/view';
import { flySettings } from '../../store/flyStore';
import { WeatherWarnings } from '../WeatherWarnings';
import { OfflineBanner } from '../OfflineBanner';
import { Arrow } from './Arrow';
import { Radar } from './Radar';
import { PlanSelect, Toggle } from './controls';

const MARGIN_STYLE: Record<MarginClass, string> = {
  green: 'bg-green-500 text-black',
  amber: 'bg-amber-400 text-black',
  red: 'bg-red-600 text-white',
  unknown: 'bg-slate-700 text-white',
};

const signed = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(d)}`;

function fmtDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

function Big({
  label,
  value,
  unit,
  testId,
  note,
}: {
  label: string;
  value: string;
  unit?: string;
  testId: string;
  note?: string;
}) {
  return (
    <div className="rounded-2xl bg-slate-900 p-2 text-center" data-testid={testId}>
      <div className="text-sm font-semibold text-slate-300 uppercase">{label}</div>
      <div className="text-5xl leading-tight font-extrabold tabular-nums">
        {value}
        {unit && <span className="ml-1 text-2xl font-bold">{unit}</span>}
      </div>
      {note && <div className="text-sm font-semibold text-amber-300">{note}</div>}
    </div>
  );
}

/** Fullscreen in-flight display: big arrow, distance, climb, glide margin, altitude, vario. */
export function FlyHud() {
  const { t } = useTranslation();
  const s = useFlyStore();
  // Re-render when the area's data arrives.
  useForecastStore((x) => x.forecast);
  useForecastStore((x) => x.hour);
  useTerrainStore((x) => x.terrain);
  useAirspaceStore((x) => x.collection);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), s.batterySaver ? 10_000 : 1_000);
    return () => clearInterval(id);
  }, [s.batterySaver]);

  const v = flyView(s, now);
  const d = s.decision;
  const { plan } = flySettings(s.plan);
  const animate = !s.batterySaver;
  const canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const speech = typeof window !== 'undefined' && 'speechSynthesis' in window;

  let noTarget: string | null = null;
  if (!v.fix) noTarget = t('fly.noTarget.noFix');
  else if (!v.dataReady) noTarget = t('fly.noTarget.noData');
  else if (!v.target && d?.reason) noTarget = t(`fly.noTarget.${d.reason}`);
  else if (!v.target) noTarget = t('fly.noTarget.noData');

  const modeText =
    d?.mode === 'route' && plan
      ? t('fly.mode.route', { name: plan.name })
      : plan && d?.routeStatus && d.routeStatus !== 'ok'
        ? t('fly.mode.fallback')
        : t('fly.mode.best');

  return (
    <div
      className="flex h-full flex-col overflow-y-auto bg-black text-white"
      data-testid="fly-hud"
      data-battery={s.batterySaver ? 'on' : 'off'}
    >
      {s.source === 'demo' && (
        <div
          className="flex items-center justify-between gap-2 bg-fuchsia-700 px-3 py-2 text-lg font-extrabold"
          data-testid="fly-demo-banner"
        >
          <span>{t('fly.demoBanner')}</span>
          <button
            type="button"
            className="min-h-12 rounded-xl border-2 border-white px-3"
            onClick={() => s.setDemoSpeed(s.demoSpeed === 1 ? 4 : s.demoSpeed === 4 ? 16 : 1)}
          >
            {t('fly.speed', { x: s.demoSpeed })}
          </button>
        </div>
      )}

      <div className="space-y-2 px-2 pt-2">
        {s.gpsError && (
          <p role="alert" className="rounded-xl bg-red-700 p-2 text-lg font-bold">
            {t(`fly.gps.${s.gpsError}`)}
          </p>
        )}
        {v.gpsLostS !== null && (
          <p role="alert" className="rounded-xl bg-red-700 p-2 text-lg font-bold">
            {t('fly.gps.lost', { s: v.gpsLostS })}
          </p>
        )}
        {v.airspaceInside.length > 0 && (
          <p
            role="alert"
            className="rounded-xl bg-red-700 p-2 text-lg font-bold"
            data-testid="fly-airspace-inside"
          >
            ⚠ {t('fly.airspace.inside', { names: v.airspaceInside.join(', ') })}
          </p>
        )}
        {v.airspaceGap && (
          <p
            className="rounded-xl border-2 border-amber-400 p-2 font-bold text-amber-300"
            data-testid="fly-airspace-gap"
          >
            ⚠ {t(`fly.airspace.${v.airspaceGap}`)}
          </p>
        )}
        <WeatherWarnings />
        <OfflineBanner />
      </div>

      <section className="flex flex-col items-center px-2" data-testid="fly-target">
        <div className="mt-1 text-2xl font-extrabold">
          {v.target ? t(`fly.next.${v.target.kind}`) : '—'}
          {v.target?.name ? `: ${v.target.name}` : ''}
        </div>
        {v.target?.liveBoosted && (
          <div className="rounded-full bg-green-600 px-3 text-sm font-bold text-black">
            {t('fly.liveBoosted')}
          </div>
        )}
        {noTarget ? (
          <p
            className="my-6 rounded-2xl bg-slate-800 p-4 text-center text-2xl font-bold"
            data-testid="fly-no-target"
          >
            {noTarget}
          </p>
        ) : (
          <div className="flex w-full justify-center">
            <Arrow deg={v.arrowDeg} animate={animate} />
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2 px-2">
        <Big
          label={t('fly.distance')}
          value={v.distanceM === null ? '—' : fmtDistance(v.distanceM)}
          note={
            v.bearingDeg === null ? undefined : `${t('fly.bearing')} ${bearingLabel(v.bearingDeg)}°`
          }
          testId="fly-distance"
        />
        <Big
          label={t('fly.climb')}
          value={v.target?.climbMs != null ? signed(v.target.climbMs) : '—'}
          unit="m/s"
          testId="fly-climb"
        />
        <div
          className={`col-span-2 rounded-2xl p-2 text-center ${MARGIN_STYLE[v.margin]}`}
          data-testid="fly-margin"
          data-margin={v.margin}
        >
          <div className="text-sm font-semibold uppercase">{t('fly.glide')}</div>
          <div className="text-3xl font-extrabold">{t(`fly.margin.${v.margin}`)}</div>
          {v.glide &&
            (v.glide.reachable ? (
              <div className="text-lg font-bold">
                {t('fly.arrival', { m: Math.round(v.glide.arrivalAglM) })}
              </div>
            ) : (
              <div className="text-lg font-bold">{t('fly.unreachable')}</div>
            ))}
        </div>
        <Big
          label={t('fly.altitude')}
          value={v.altM === null ? '—' : String(Math.round(v.altM))}
          unit="m"
          note={
            v.fix?.altAccuracy != null
              ? t('fly.accuracy', { m: Math.round(v.fix.altAccuracy) })
              : undefined
          }
          testId="fly-altitude"
        />
        <Big
          label={t('fly.vario')}
          value={v.varioMs === null ? '—' : signed(v.varioMs)}
          unit="m/s"
          testId="fly-vario"
        />
      </div>

      {!s.batterySaver && v.fix && (
        <div className="mx-auto my-2 h-40 w-40">
          <Radar
            fix={v.fix}
            target={v.target}
            aircraft={s.live.aircraft}
            thermals={s.live.thermals}
          />
        </div>
      )}

      <div className="space-y-1 px-3 py-2 text-base text-slate-300" data-testid="fly-info">
        <p data-testid="fly-mode">{modeText}</p>
        <p>{t(`fly.heading.${v.headingSource}`)}</p>
        {s.decidedAt !== null && (
          <p>{t('fly.rerouted', { s: Math.max(0, Math.round((now - s.decidedAt) / 1000)) })}</p>
        )}
        <p data-testid="fly-live">
          {!config.fly.relayUrl
            ? t('fly.live.notConfigured')
            : s.live.status === 'connected'
              ? t('fly.live.connected', {
                  aircraft: s.live.aircraft.length,
                  thermals: s.live.thermals.length,
                })
              : s.live.status === 'error'
                ? t('fly.live.error')
                : t('fly.live.connecting')}
        </p>
        <p data-testid="fly-wakelock">
          {s.wakeLock === 'active'
            ? t('fly.wakeLock.active')
            : s.wakeLock === 'error'
              ? t('fly.wakeLock.error')
              : s.wakeLock === 'unsupported'
                ? t('fly.wakeLock.unsupported')
                : ''}
        </p>
        {!speech && <p>{t('fly.speechUnsupported')}</p>}
        {s.lastCue && (
          <p className="font-semibold text-white" data-testid="fly-cue">
            🔊 {s.lastCue}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 px-2 pb-3">
        <Toggle
          on={!s.muted}
          onChange={(on) => s.setMuted(!on)}
          label={s.muted ? t('fly.soundOff') : t('fly.soundOn')}
          testId="fly-sound"
        />
        <Toggle
          on={s.batterySaver}
          onChange={s.setBatterySaver}
          label={t('fly.battery')}
          testId="fly-battery"
        />
        {canFullscreen && (
          <button
            type="button"
            className="min-h-16 rounded-2xl border-2 border-slate-500 text-lg font-bold"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen().catch(() => undefined);
            }}
          >
            {t('fly.fullscreen')}
          </button>
        )}
        <button
          type="button"
          className="min-h-16 rounded-2xl border-2 border-red-500 text-lg font-bold"
          onClick={s.stop}
        >
          {t('fly.stop')}
        </button>
        <div className="col-span-2">
          <PlanSelect />
        </div>
      </div>
    </div>
  );
}
