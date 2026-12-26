import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bearingLabel } from '../../lib/fly';
import { compassPoint } from '../../lib/forecast';
import { distanceParts, rounded, signed } from '../../lib/format';
import { climbColor } from '../../lib/igc';
import { flyView, type FlyView } from '../../app/fly/view';
import { useAirspaceStore } from '../../store/airspaceStore';
import { flySettings, isFinal, useFlyStore } from '../../store/flyStore';
import { useForecastStore } from '../../store/forecastStore';
import { useTerrainStore } from '../../store/terrainStore';
import { useUiStore } from '../../store/uiStore';
import { Spinner } from '../ui/Spinner';
import {
  IconBattery,
  IconCheck,
  IconExpand,
  IconMap,
  IconPlay,
  IconStop,
  IconVolume,
  IconVolumeOff,
  IconWarning,
} from '../ui/icons';
import { Dial } from './Dial';
import { Figure } from './Figure';
import { HudAlerts } from './HudAlerts';
import { HudDetails } from './HudDetails';
import { Key } from './controls';

/** A real minus, as in every other figure. */
const height = (m: number, step: number) => rounded(m, step).replace('-', '−');

/** The vario bar is full at this climb or sink (m/s). */
const VARIO_FULL = 5;

function DemoStrip() {
  const { t } = useTranslation();
  const speed = useFlyStore((s) => s.demoSpeed);
  const setSpeed = useFlyStore((s) => s.setDemoSpeed);
  return (
    <div
      className="flex shrink-0 items-center gap-3 bg-hud-demo pr-1 pl-4 text-white"
      data-testid="fly-demo-banner"
    >
      <p className="min-w-0 flex-1 py-2 text-sm leading-[1.125rem]">
        <strong className="mr-1.5 font-bold tracking-wide">{t('fly.demo.badge')}</strong>
        {t('fly.demo.text')}
      </p>
      <button
        type="button"
        className="min-h-12 min-w-12 shrink-0 rounded-control text-[0.9375rem] font-bold tabular-nums hover:bg-white/15"
        aria-label={t('fly.speed', { x: speed })}
        title={t('fly.speed', { x: speed })}
        onClick={() => setSpeed(speed === 1 ? 4 : speed === 4 ? 16 : 1)}
      >
        ×{speed}
      </button>
    </div>
  );
}

/** What keeps the arrow from showing, if anything. */
function useNoTarget(v: FlyView): { text: string; busy: boolean; done: boolean } | null {
  const { t } = useTranslation();
  const reason = useFlyStore((s) => s.decision?.reason ?? null);
  const gpsError = useFlyStore((s) => s.gpsError);
  const failed = useForecastStore((s) => (s.status === 'error' ? s.error : null));
  const wait = (text: string) => ({ text, busy: true, done: false });
  const say = (text: string, done = false) => ({ text, busy: false, done });
  if (!v.fix)
    return isFinal(gpsError) ? say(t(`fly.gps.${gpsError}`)) : wait(t('fly.noTarget.noFix'));
  if (!v.dataReady)
    return failed
      ? say(`${t('fly.noTarget.failed')} ${t(`forecast.failed.${failed.kind}`)}`)
      : wait(t('fly.noTarget.noData'));
  if (v.target) return null;
  if (!reason) return wait(t('fly.noTarget.noData'));
  if (reason === 'noAltitude') return wait(t('fly.noTarget.noAltitude'));
  return say(t(`fly.noTarget.${reason}`), reason === 'taskDone');
}

function Header({ view }: { view: FlyView }) {
  const { t } = useTranslation();
  const decision = useFlyStore((s) => s.decision);
  const choice = useFlyStore((s) => s.plan);
  const { plan } = flySettings(choice);
  const { target, headingSource } = view;
  // Following a plan that no longer works out from here is not what the pilot asked for.
  const astray = !!plan && decision?.mode !== 'route' && decision?.routeStatus !== 'ok';
  const mode =
    decision?.mode === 'route' && plan
      ? t('fly.mode.route', { name: plan.name })
      : t(astray ? 'fly.mode.fallback' : 'fly.mode.best');
  return (
    <header className="hud-target" data-testid="fly-target">
      <h1 className="hud-title flex flex-wrap items-center gap-x-3">
        {target && t(`fly.next.${target.kind}`)}
        {target?.name ? `: ${target.name}` : ''}
        {target?.liveBoosted && (
          <span className="text-sm font-semibold text-hud-ok">{t('fly.liveBoosted')}</span>
        )}
      </h1>
      <p className={`hud-note ${astray ? 'hud-note-warn' : ''}`} data-testid="fly-mode">
        {mode}
      </p>
      {headingSource === 'none' && (
        <p className="hud-note hud-note-warn">{t('fly.heading.none')}</p>
      )}
    </header>
  );
}

function Target({ view }: { view: FlyView }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { target, distanceM, bearingDeg, glide } = view;
  const distance = distanceParts(distanceM ?? NaN, lang);
  const climbs = target?.kind === 'thermal' || target?.kind === 'live';
  return (
    <dl className="hud-figures">
      <Figure
        size="lg"
        label={t('fly.distance')}
        value={distance.value}
        unit={distance.unit}
        testId="fly-distance"
      />
      <Figure
        label={t('fly.bearing')}
        value={bearingDeg === null ? '–' : `${bearingLabel(bearingDeg)}°`}
        unit={bearingDeg === null ? undefined : t(`compass.${compassPoint(bearingDeg)}`)}
        testId="fly-bearing"
      />
      {climbs ? (
        <Figure
          label={t('fly.climb')}
          value={signed(target.climbMs ?? NaN, 1, lang)}
          unit="m/s"
          testId="fly-climb"
        />
      ) : (
        <Figure
          label={t('fly.glideTime')}
          value={rounded(Math.max(1, (glide?.timeS ?? NaN) / 60))}
          unit="min"
        />
      )}
    </dl>
  );
}

function Glide({ view }: { view: FlyView }) {
  const { t } = useTranslation();
  const { glide, margin } = view;
  const Icon = margin === 'green' ? IconCheck : IconWarning;
  const state = t(`fly.margin.${margin}`);
  return (
    <dl className="hud-glide hud-pair" data-testid="fly-margin" data-margin={margin}>
      <Figure
        label={t('fly.glide')}
        value={
          <span
            className="hud-state flex items-center gap-[0.3em]"
            // "NICHT sicher" has to fit as well.
            style={state.length > 9 ? { fontSize: '0.78em' } : undefined}
          >
            {margin !== 'unknown' && (
              <Icon strokeWidth={2.75} style={{ width: '0.86em', height: '0.86em' }} />
            )}
            {state}
          </span>
        }
      />
      {glide && !glide.reachable ? (
        <div className="self-center text-pretty">
          <dt className="sr-only">{t('fly.arrival')}</dt>
          <dd className="hud-title">{t('fly.unreachable')}</dd>
        </div>
      ) : (
        <Figure
          label={t('fly.arrival')}
          value={height(glide?.arrivalAglM ?? NaN, 10)}
          unit="m"
          testId="fly-arrival"
        />
      )}
    </dl>
  );
}

/** Climb to the right, sink to the left. */
function VarioBar({ ms }: { ms: number | null }) {
  const x = Math.max(-1, Math.min(1, (ms ?? 0) / VARIO_FULL));
  return (
    <div aria-hidden className="hud-vario">
      <span style={{ transform: `scaleX(${x})`, background: climbColor(ms ?? 0, 'dark') }} />
    </div>
  );
}

function Own({ view }: { view: FlyView }) {
  const { t, i18n } = useTranslation();
  const { altM, varioMs, fix } = view;
  return (
    <dl className="hud-own hud-pair">
      <Figure
        size="xl"
        label={t('fly.altitude')}
        value={height(altM ?? NaN, 1)}
        unit="m"
        testId="fly-altitude"
      >
        {fix?.altAccuracy != null && (
          <p className="hud-note">{t('fly.accuracy', { m: Math.round(fix.altAccuracy) })}</p>
        )}
      </Figure>
      <Figure
        size="xl"
        label={t('fly.vario')}
        value={signed(varioMs ?? NaN, 1, i18n.language)}
        unit="m/s"
        testId="fly-vario"
      >
        <VarioBar ms={varioMs} />
      </Figure>
    </dl>
  );
}

function useFullscreen() {
  const [full, setFull] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  return {
    available: !!document.fullscreenEnabled,
    full,
    toggle: () =>
      void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(
        () => undefined,
      ),
  };
}

/** The in-flight display: where to go, whether the glide gets there, altitude and climb. */
export function FlyHud() {
  const { t } = useTranslation();
  const s = useFlyStore();
  // Re-render when the area's data arrives.
  useForecastStore((x) => x.forecast);
  useForecastStore((x) => x.hour);
  useTerrainStore((x) => x.terrain);
  useAirspaceStore((x) => x.collection);
  const setTab = useUiStore((x) => x.setTab);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), s.batterySaver ? 10_000 : 1_000);
    return () => clearInterval(id);
  }, [s.batterySaver]);
  // In flight the tab bar gives its room to the instrument.
  useEffect(() => {
    useUiStore.setState({ inFlight: true });
    return () => useUiStore.setState({ inFlight: false });
  }, []);
  const fullscreen = useFullscreen();
  const v = flyView(s, now);
  const none = useNoTarget(v);

  return (
    <div
      className="flex h-full flex-col bg-hud-bg text-hud-text"
      data-testid="fly-hud"
      data-battery={s.batterySaver ? 'on' : 'off'}
    >
      <div className="hud-top">
        {s.source === 'demo' && <DemoStrip />}
        <HudAlerts view={v} />
      </div>
      <div className="hud-view scroll-area">
        {fullscreen.available && (
          <button
            type="button"
            aria-pressed={fullscreen.full}
            aria-label={t('fly.fullscreen')}
            title={t('fly.fullscreen')}
            onClick={fullscreen.toggle}
            className="hud-expand btn btn-icon text-hud-muted hover:text-hud-text"
          >
            <IconExpand size={22} />
          </button>
        )}
        <div className="hud-main" data-waiting={none !== null}>
          {none ? (
            <div role="status" className="hud-wait">
              {none.busy ? (
                <Spinner size={28} />
              ) : none.done ? (
                <IconCheck size={32} strokeWidth={2.25} className="text-hud-ok" />
              ) : (
                <IconWarning size={32} className="text-hud-warn" />
              )}
              <p data-testid="fly-no-target">{none.text}</p>
              {!v.fix && !none.busy && (
                <button
                  type="button"
                  onClick={() => s.start('demo')}
                  className="btn btn-secondary btn-lg"
                >
                  <IconPlay size={18} />
                  {t('fly.start.demo')}
                </button>
              )}
            </div>
          ) : (
            <>
              <Header view={v} />
              <div className="hud-dial">
                <Dial deg={v.arrowDeg} heading={v.heading} animate={!s.batterySaver} />
              </div>
              <Target view={v} />
              <Glide view={v} />
            </>
          )}
          <Own view={v} />
        </div>
        <HudDetails view={v} now={now} />
      </div>
      <div className="hud-bar" role="toolbar" aria-label={t('fly.controls')}>
        <Key icon={<IconMap size={22} />} label={t('tabs.map')} onClick={() => setTab('map')} />
        <Key
          testId="fly-sound"
          icon={s.muted ? <IconVolumeOff size={22} /> : <IconVolume size={22} />}
          label={t(s.muted ? 'fly.soundOff' : 'fly.soundOn')}
          onClick={() => s.setMuted(!s.muted)}
        />
        <Key
          testId="fly-battery"
          icon={<IconBattery size={22} />}
          label={t('fly.battery')}
          on={s.batterySaver}
          onClick={() => s.setBatterySaver(!s.batterySaver)}
        />
        <Key
          icon={<IconStop size={22} className="text-danger" />}
          label={t('fly.stop')}
          onClick={s.stop}
        />
      </div>
    </div>
  );
}
