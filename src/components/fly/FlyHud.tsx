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
import {
  IconAirspace,
  IconBattery,
  IconExpand,
  IconStop,
  IconVolume,
  IconVolumeOff,
  IconWarning,
} from '../ui/icons';

const MARGIN_STYLE: Record<MarginClass, string> = {
  // Tinted with a strong ring: colour-coded at a glance, bright text on black for sunlight.
  green: 'bg-hud-ok/10 text-hud-ok shadow-[inset_0_0_0_2px_var(--color-hud-ok)]',
  amber: 'bg-hud-warn/10 text-hud-warn shadow-[inset_0_0_0_2px_var(--color-hud-warn)]',
  red: 'bg-hud-bad text-white',
  unknown: 'bg-hud-panel text-hud-text shadow-[inset_0_0_0_2px_var(--color-hud-line)]',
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
    <div
      className="rounded-card bg-hud-panel px-2 pt-2 pb-2.5 text-center shadow-[inset_0_0_0_1px_var(--color-hud-line),inset_0_1px_0_rgb(255_255_255/0.05)]"
      data-testid={testId}
    >
      <div className="text-xs font-semibold tracking-[0.14em] text-hud-muted uppercase">
        {label}
      </div>
      <div className="text-5xl leading-tight font-bold tracking-[-0.03em] tabular-nums">
        {value}
        {unit && <span className="ml-1 text-xl font-semibold text-hud-muted">{unit}</span>}
      </div>
      {note && <div className="text-base font-bold text-hud-warn tabular-nums">{note}</div>}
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
      className="scroll-area flex h-full flex-col overflow-y-auto bg-hud-bg text-hud-text"
      data-testid="fly-hud"
      data-battery={s.batterySaver ? 'on' : 'off'}
    >
      {s.source === 'demo' && (
        <div
          className="flex items-center justify-between gap-2 border-b border-hud-demo bg-hud-demo/25 px-3 py-2 text-lg font-bold text-white"
          data-testid="fly-demo-banner"
        >
          <span>{t('fly.demoBanner')}</span>
          <button
            type="button"
            className="min-h-12 rounded-control bg-white/10 px-3 tabular-nums shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]"
            onClick={() => s.setDemoSpeed(s.demoSpeed === 1 ? 4 : s.demoSpeed === 4 ? 16 : 1)}
          >
            {t('fly.speed', { x: s.demoSpeed })}
          </button>
        </div>
      )}

      <div className="space-y-2 px-2 pt-2 empty:hidden">
        {s.gpsError && (
          <p role="alert" className="rounded-card bg-hud-bad p-3 text-lg font-bold text-white">
            {t(`fly.gps.${s.gpsError}`)}
          </p>
        )}
        {v.gpsLostS !== null && (
          <p role="alert" className="rounded-card bg-hud-bad p-3 text-lg font-bold text-white">
            {t('fly.gps.lost', { s: v.gpsLostS })}
          </p>
        )}
        {v.airspaceInside.length > 0 && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-card bg-hud-bad p-3 text-lg font-bold text-white"
            data-testid="fly-airspace-inside"
          >
            <IconWarning size={26} />
            {t('fly.airspace.inside', { names: v.airspaceInside.join(', ') })}
          </p>
        )}
        {v.airspaceGap && (
          <p
            className="flex items-center gap-2 rounded-card bg-hud-warn/10 p-3 font-bold text-hud-warn shadow-[inset_0_0_0_2px_var(--color-hud-warn)]"
            data-testid="fly-airspace-gap"
          >
            <IconAirspace size={24} />
            {t(`fly.airspace.${v.airspaceGap}`)}
          </p>
        )}
        <WeatherWarnings />
        <OfflineBanner />
      </div>

      <section className="flex flex-col items-center px-2" data-testid="fly-target">
        <div className="mt-2 text-center text-2xl font-bold tracking-[-0.02em]">
          {v.target ? t(`fly.next.${v.target.kind}`) : '—'}
          {v.target?.name ? `: ${v.target.name}` : ''}
        </div>
        {v.target?.liveBoosted && (
          <div className="mt-1 rounded-full bg-hud-ok px-3 py-0.5 text-sm font-bold text-black">
            {t('fly.liveBoosted')}
          </div>
        )}
        {noTarget ? (
          <p
            className="my-6 rounded-card bg-hud-panel p-5 text-center text-2xl font-bold shadow-[inset_0_0_0_1px_var(--color-hud-line)]"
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
          className={`col-span-2 rounded-card px-2 py-2.5 text-center ${MARGIN_STYLE[v.margin]}`}
          data-testid="fly-margin"
          data-margin={v.margin}
        >
          <div className="text-xs font-semibold tracking-[0.14em] uppercase opacity-90">
            {t('fly.glide')}
          </div>
          <div className="text-4xl font-bold tracking-[-0.02em]">{t(`fly.margin.${v.margin}`)}</div>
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

      <div className="space-y-1 px-3 py-2 text-base text-hud-muted" data-testid="fly-info">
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
          <p className="flex items-center gap-2 font-semibold text-hud-text" data-testid="fly-cue">
            <IconVolume size={20} />
            {s.lastCue}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 px-2 pb-3">
        <Toggle
          on={!s.muted}
          onChange={(on) => s.setMuted(!on)}
          label={s.muted ? t('fly.soundOff') : t('fly.soundOn')}
          testId="fly-sound"
          icon={s.muted ? <IconVolumeOff size={22} /> : <IconVolume size={22} />}
        />
        <Toggle
          on={s.batterySaver}
          onChange={s.setBatterySaver}
          label={t('fly.battery')}
          testId="fly-battery"
          icon={<IconBattery size={22} />}
        />
        {canFullscreen && (
          <button
            type="button"
            className="flex min-h-16 items-center justify-center gap-2 rounded-card bg-hud-panel text-lg font-semibold shadow-[inset_0_0_0_1px_var(--color-hud-line)]"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen().catch(() => undefined);
            }}
          >
            <IconExpand size={22} />
            {t('fly.fullscreen')}
          </button>
        )}
        <button
          type="button"
          className="flex min-h-16 items-center justify-center gap-2 rounded-card bg-hud-panel text-lg font-semibold shadow-[inset_0_0_0_2px_var(--color-hud-bad)]"
          onClick={s.stop}
        >
          <IconStop size={22} className="text-hud-bad" />
          {t('fly.stop')}
        </button>
        <div className="col-span-2">
          <PlanSelect />
        </div>
      </div>
    </div>
  );
}
