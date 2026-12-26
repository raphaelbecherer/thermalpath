import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { clockTicks, nearestIndex } from '../../lib/chart';
import { decimal, durationText, grouped, rounded, signed } from '../../lib/format';
import { climbColor, climbGradient } from '../../lib/igc';
import { activeMark, useLearnStore } from '../../store/learnStore';
import { useMapStore } from '../../store/mapStore';
import { useUiStore } from '../../store/uiStore';
import { AltitudeChart } from '../ui/AltitudeChart';
import { Metric } from '../ui/Metric';
import { ClimbMark } from './ClimbMark';
import { useFlightClock, useFlightOffset } from './flightText';

/** Range of the climb scale in the legend (m/s). */
const SCALE = 3;

/** What the colours of the track and the thermals mean. */
function ClimbScale() {
  const { t } = useTranslation();
  const theme = useUiStore((s) => s.theme);
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {t('learn.chart.scale')}
      <span className="ml-1">−{SCALE}</span>
      <span
        aria-hidden
        className="h-2 w-20 rounded-full"
        style={{ background: climbGradient(theme, -SCALE, SCALE) }}
      />
      <span>+{SCALE}</span>
    </span>
  );
}

/**
 * The flown altitude over the terrain, thermals as columns in the colour of their climb. Shows
 * the figures of the flight, of a chosen thermal, or of the moment pointed at, which the map
 * marks too. In the dock on the map (`docked`) or inside the panel.
 */
export function Barogram({ docked }: { docked: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const theme = useUiStore((s) => s.theme);
  const analysis = useLearnStore((s) => s.analysis);
  const profile = useLearnStore((s) => s.profile);
  const active = useLearnStore(activeMark('thermal'));
  const chosen = useLearnStore((s) => (s.selected?.kind === 'thermal' ? s.selected.i : null));
  const select = useLearnStore((s) => s.select);
  const showFlight = useLearnStore((s) => s.showFlight);
  const probe = useMapStore((s) => s.probe);
  const setProbe = useMapStore((s) => s.setProbe);
  const offset = useFlightOffset();
  const clock = useFlightClock();
  useEffect(() => () => setProbe(null), [setProbe, analysis]);

  const start = analysis?.stats.takeoff.time ?? 0;
  const points = useMemo(
    () =>
      (profile?.points ?? []).map((p, i) => ({
        x: (p.time - start) / 1000,
        alt: p.alt,
        ground: profile!.ground[i]!,
      })),
    [profile, start],
  );
  const bands = useMemo(
    () =>
      (analysis?.thermals ?? []).map((th) => ({
        from: (th.entryTime - start) / 1000,
        to: (th.exitTime - start) / 1000,
        color: climbColor(th.avgClimb, theme),
        label: String(th.id + 1),
      })),
    [analysis, start, theme],
  );
  if (!analysis || !profile) return null;
  const { stats, thermals } = analysis;

  const cursor = probe ? nearestIndex(points, (p) => p.x, probe.at) : null;
  const at = cursor === null ? null : (profile.points[cursor] ?? null);
  const above =
    at && cursor !== null ? rounded(Math.max(0, at.alt - profile.ground[cursor]!), 10) : '–';
  // Named above the chart: the thermal the cursor is in, else the one pointed out.
  const thermal = at
    ? thermals.find((th) => at.time >= th.entryTime && at.time <= th.exitTime)
    : active === null
      ? undefined
      : thermals[active];

  const figures: Array<[label: string, value: string, unit?: string]> = at
    ? [
        [t('learn.chart.time'), clock(at.time)],
        [t('learn.chart.altitude'), rounded(at.alt), 'm'],
        [t('learn.chart.above'), above, 'm'],
        [t('learn.chart.climb'), signed(at.vario, 1, lang), 'm/s'],
      ]
    : thermal
      ? [
          [t('learn.chart.climb'), signed(thermal.avgClimb, 1, lang), 'm/s'],
          [t('learn.chart.gain'), `+${rounded(thermal.heightGain)}`, 'm'],
          [t('learn.chart.duration'), durationText(thermal.durationS)],
          [t('learn.chart.best'), signed(thermal.maxClimb, 1, lang), 'm/s'],
        ]
      : [
          [t('learn.chart.totalClimb'), grouped(stats.totalClimbM, 10, lang), 'm'],
          [t('learn.chart.average'), signed(stats.avgThermalClimb, 1, lang), 'm/s'],
          [t('learn.chart.best'), signed(stats.maxClimb, 1, lang), 'm/s'],
          [t('learn.chart.glide'), decimal(stats.glideRatio, 1, lang)],
        ];
  const valueText = at
    ? t('learn.chart.value', {
        time: clock(at.time),
        alt: rounded(at.alt),
        agl: above,
        climb: signed(at.vario, 1, lang),
      })
    : '';
  const end = stats.landing.time;
  const ticks = clockTicks(start, end, docked ? 10 : 5, offset).map((ms) => ({
    at: (ms - start) / 1000,
    label: clock(ms),
  }));

  const title = (
    <h2 className="flex h-5 min-w-0 items-center gap-2 text-[0.9375rem] leading-5 font-semibold">
      {thermal ? (
        <>
          <ClimbMark n={thermal.id + 1} climb={thermal.avgClimb} className="-my-0.5" />
          {t('learn.chart.thermal', { n: thermal.id + 1 })}
        </>
      ) : (
        t('learn.chart.title')
      )}
    </h2>
  );
  const metrics = (
    <dl
      className={
        docked ? 'grid grid-cols-[repeat(4,6.5rem)] gap-x-4' : 'mt-3 grid grid-cols-4 gap-3'
      }
    >
      {figures.map(([label, value, unit], i) => (
        <Metric key={i} size="sm" label={label} value={value} unit={unit} />
      ))}
    </dl>
  );
  const chart = (
    <AltitudeChart
      points={points}
      bands={bands}
      selected={active}
      onBand={(i) => (i === chosen ? showFlight() : select({ kind: 'thermal', i }))}
      xTicks={ticks}
      line="var(--color-text)"
      cursor={cursor}
      onCursor={(i) => {
        const p = i === null ? undefined : profile.points[i];
        setProbe(p ? { lat: p.lat, lon: p.lon, at: (p.time - start) / 1000 } : null);
      }}
      label={t('learn.chart.position')}
      valueText={valueText}
      labelGap={docked ? 2.5 : 6}
      className={docked ? 'h-30' : 'h-28'}
    />
  );

  if (!docked)
    return (
      <>
        <div className="flex items-center justify-between gap-4 text-xs text-muted tabular-nums">
          {title}
          <ClimbScale />
        </div>
        {metrics}
        <div className="mt-3">{chart}</div>
      </>
    );
  return (
    <>
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          {title}
          <p className="mt-1 flex h-4 items-center gap-4 text-xs text-muted tabular-nums">
            <ClimbScale />
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-[3px] bg-ground shadow-[inset_0_0_0_1px_var(--color-ground-line)]"
              />
              {t('learn.chart.terrain')}
            </span>
          </p>
        </div>
        {metrics}
      </div>
      <div className="mt-3">{chart}</div>
    </>
  );
}
