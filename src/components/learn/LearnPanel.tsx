import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLearnStore, type LearnLayer } from '../../store/learnStore';
import { useHotspotStore } from '../../store/hotspotStore';
import { useForecastStore } from '../../store/forecastStore';
import { DEFAULT_COMPARE_CONFIG } from '../../lib/learn';
import { DEFAULT_ROUTE_CONFIG } from '../../lib/routing';
import { CLIMB_COLORS } from '../../map/learnStyle';
import { fmtDuration, fmtTime } from './format';

const chip = (active: boolean) =>
  `min-h-12 rounded-xl px-3 text-sm font-semibold ${
    active ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-200'
  }`;

const LAYERS: LearnLayer[] = ['track', 'score', 'route', 'missed'];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-800/70 p-2">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Learn tab (SPEC §5 Phase 3): IGC upload, stats, thermals, forecast comparison, hotspots. */
export function LearnPanel() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const l = useLearnStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void l.loadFile(f);
  };

  const a = l.analysis;
  const s = a?.stats;
  const offset = l.fc.utcOffsetSeconds;
  const time = (ms: number) => fmtTime(ms, offset);
  const weakIds = new Set(l.result?.weak.weak.map((w) => w.thermalId) ?? []);
  const fcScore = new Map(l.result?.match.perThermal.map((p) => [p.thermalId, p.score]) ?? []);

  return (
    <section
      aria-label={t('learn.title')}
      data-testid="learn-panel"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onFiles(e.dataTransfer.files);
      }}
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col bg-slate-900/95 text-white shadow-2xl sm:inset-y-3 sm:right-auto sm:left-3 sm:w-[26rem] sm:rounded-2xl ${
        open ? 'max-h-[60%] sm:max-h-none' : ''
      } ${dragging ? 'ring-4 ring-orange-400' : ''}`}
    >
      <header className="flex items-center gap-2 border-b border-slate-800 p-3">
        <h1 className="flex-1 text-lg font-bold">{t('learn.title')}</h1>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={open ? t('learn.collapse') : t('learn.expand')}
          className="min-h-12 min-w-12 rounded-xl bg-slate-800 px-3 text-lg font-bold"
        >
          {open ? '▾' : '▴'}
        </button>
      </header>
      {/* The route comparison is never checked against airspace: say so, also when collapsed. */}
      {l.result?.plan?.best && (
        <p
          role="alert"
          data-testid="learn-airspace"
          className="mx-3 mt-2 rounded-lg bg-red-900/80 p-2 text-sm font-semibold"
        >
          {t('learn.compare.airspace')}
        </p>
      )}
      {open && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          <div>
            <input
              ref={inputRef}
              type="file"
              accept=".igc,.IGC"
              data-testid="igc-input"
              aria-label={t('learn.upload.button')}
              className="sr-only"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="min-h-12 w-full rounded-xl border-2 border-dashed border-slate-600 bg-slate-800 px-3 font-semibold"
            >
              {a ? t('learn.upload.another') : t('learn.upload.button')}
            </button>
            <p className="mt-1 text-xs text-slate-400">
              {dragging ? t('learn.upload.drop') : t('learn.upload.hint')}
            </p>
            {l.status === 'reading' && <p className="mt-1 text-sm">{t('learn.upload.reading')}</p>}
            {l.status === 'error' && l.error && (
              <p role="alert" data-testid="learn-error" className="mt-1 text-sm text-red-300">
                {l.fileName ? `${l.fileName}: ` : ''}
                {t(`learn.error.${l.error}`)}
              </p>
            )}
          </div>

          {a && s && l.flight && (
            <>
              <div data-testid="learn-flight">
                <h2 className="font-semibold">{l.fileName}</h2>
                <p className="text-sm text-slate-300">
                  {[
                    l.flight.header.date,
                    l.flight.header.pilot,
                    l.flight.header.gliderType,
                    l.flight.header.site,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="text-xs text-slate-400" data-testid="learn-parse-ms">
                  {t('learn.parsed', { ms: Math.round(l.parseMs) })} · {t('learn.flight.altitude')}:{' '}
                  {t(`learn.flight.${l.flight.altitudeSource}`)}
                </p>
                {l.flight.warnings.map((w) => (
                  <p key={w} className="text-xs text-amber-300">
                    {w}
                  </p>
                ))}
              </div>

              <section aria-label={t('learn.stats.title')}>
                <h2 className="mb-1 text-sm font-semibold text-slate-300">
                  {t('learn.stats.title')}
                </h2>
                <dl className="grid grid-cols-2 gap-2 text-sm" data-testid="learn-stats">
                  <Stat
                    label={`${t('learn.stats.takeoff')} – ${t('learn.stats.landing')}`}
                    value={`${time(s.takeoff.time)} – ${time(s.landing.time)}`}
                  />
                  <Stat label={t('learn.stats.duration')} value={fmtDuration(s.durationS)} />
                  <Stat label={t('learn.stats.track')} value={`${s.trackKm.toFixed(1)} km`} />
                  <Stat label={t('learn.stats.straight')} value={`${s.straightKm.toFixed(1)} km`} />
                  <Stat
                    label={t('learn.stats.maxFrom')}
                    value={`${s.maxFromTakeoffKm.toFixed(1)} km`}
                  />
                  <Stat label={t('learn.stats.maxAlt')} value={`${Math.round(s.maxAlt)} m`} />
                  <Stat
                    label={t('learn.stats.totalClimb')}
                    value={`${Math.round(s.totalClimbM)} m`}
                  />
                  <Stat
                    label={t('learn.stats.avgThermal')}
                    value={
                      Number.isFinite(s.avgThermalClimb)
                        ? `${s.avgThermalClimb.toFixed(1)} m/s`
                        : '–'
                    }
                  />
                  <Stat label={t('learn.stats.maxClimb')} value={`${s.maxClimb.toFixed(1)} m/s`} />
                  <Stat label={t('learn.stats.maxSink')} value={`${s.maxSink.toFixed(1)} m/s`} />
                  <Stat
                    label={t('learn.stats.thermalTime')}
                    value={`${fmtDuration(s.thermalTimeS)} (${Math.round((100 * s.thermalTimeS) / Math.max(1, s.durationS))} %)`}
                  />
                  <Stat
                    label={t('learn.stats.glide')}
                    value={Number.isFinite(s.glideRatio) ? `${s.glideRatio.toFixed(1)} : 1` : '–'}
                  />
                </dl>
              </section>

              <div>
                <p className="mb-1 text-xs text-slate-400">{t('learn.legend.climb')}</p>
                <div className="flex text-[10px] text-slate-950">
                  {CLIMB_COLORS.map(([v, c]) => (
                    <span key={v} className="flex-1 text-center" style={{ background: c }}>
                      {v > 0 ? `+${v}` : v}
                    </span>
                  ))}
                </div>
              </div>

              <fieldset>
                <legend className="mb-1 text-sm font-semibold text-slate-300">
                  {t('learn.layers.title')}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {LAYERS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={l.layers[k]}
                      onClick={() => l.toggleLayer(k)}
                      className={chip(l.layers[k])}
                    >
                      {t(`learn.layers.${k}`)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <section aria-label={t('learn.thermals.title', { count: a.thermals.length })}>
                <h2 className="mb-1 text-sm font-semibold text-slate-300">
                  {t('learn.thermals.title', { count: a.thermals.length })}
                </h2>
                {a.thermals.length === 0 ? (
                  <p className="text-sm text-slate-400">{t('learn.thermals.none')}</p>
                ) : (
                  <>
                    <p className="mb-1 text-xs text-slate-400">{t('learn.thermals.hint')}</p>
                    <ol className="space-y-1" data-testid="learn-thermals">
                      {a.thermals.map((th) => {
                        const fs = fcScore.get(th.id);
                        return (
                          <li key={th.id}>
                            <button
                              type="button"
                              aria-label={t('learn.thermals.show', { n: th.id + 1 })}
                              aria-pressed={l.selectedThermal === th.id}
                              onClick={() => l.selectThermal(th.id)}
                              className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left text-sm ${
                                l.selectedThermal === th.id
                                  ? 'bg-orange-500 text-slate-950'
                                  : 'bg-slate-800'
                              }`}
                            >
                              <span className="w-6 font-bold">{th.id + 1}</span>
                              <span className="w-12 tabular-nums">{time(th.entryTime)}</span>
                              <span className="w-16 font-semibold tabular-nums">
                                {t('learn.thermals.climb', { v: th.avgClimb.toFixed(1) })}
                              </span>
                              <span className="w-16 tabular-nums">
                                {t('learn.thermals.gain', { m: Math.round(th.heightGain) })}
                              </span>
                              <span className="flex-1 text-right text-xs">
                                {fmtDuration(th.durationS)}
                                {weakIds.has(th.id) && (
                                  <span className="ml-1 rounded bg-slate-600 px-1 text-white">
                                    {t('learn.thermals.weak')}
                                  </span>
                                )}
                                {fs !== undefined && Number.isFinite(fs) && (
                                  <span className="block opacity-80">
                                    {t('learn.thermals.forecast', { score: Math.round(fs) })}
                                  </span>
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                )}
              </section>

              <Comparison />
            </>
          )}

          <HotspotSection />
        </div>
      )}
    </section>
  );
}

function Comparison() {
  const { t } = useTranslation();
  const l = useLearnStore();
  const fc = l.fc;
  const r = l.result;
  const s = l.analysis?.stats;
  const time = (ms: number) => fmtTime(ms, fc.utcOffsetSeconds);
  const cc = DEFAULT_COMPARE_CONFIG;
  const pct = Math.round(cc.weakFraction * 100);

  return (
    <section
      aria-label={t('learn.compare.title')}
      data-testid="learn-compare"
      className="space-y-3"
    >
      <h2 className="text-sm font-semibold text-slate-300">{t('learn.compare.title')}</h2>
      {fc.status === 'loading' && <p className="text-sm">{t('learn.compare.loading')}</p>}
      {fc.status === 'unavailable' && fc.reason && (
        <p role="status" className="text-sm text-amber-300" data-testid="learn-fc-unavailable">
          {t(`learn.compare.unavailable.${fc.reason}`)}
        </p>
      )}
      {fc.status === 'error' && (
        <p role="status" className="text-sm text-amber-300" data-testid="learn-fc-error">
          {t('learn.compare.error', { error: fc.error })}
        </p>
      )}
      {fc.status === 'ready' && fc.forecast && (
        <>
          <p className="text-xs text-slate-400" data-testid="learn-fc-source">
            {t(`learn.compare.source.${fc.source ?? 'forecast'}`, {
              models: [...new Set(fc.forecast.modelByTime)]
                .map((m) => m.toUpperCase().replace('_', '-'))
                .join(' + '),
            })}{' '}
            {t('learn.compare.hotspotsNote')}
          </p>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-300">{t('learn.compare.hour')}</span>
            <select
              value={l.hour ?? ''}
              onChange={(e) => l.setHour(Number(e.target.value))}
              className="min-h-12 w-full rounded-xl bg-slate-800 px-3"
            >
              {fc.hours.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {l.computing && <p className="text-sm">{t('learn.compare.computing')}</p>}
      {r && s && (
        <>
          <div className="text-sm" data-testid="learn-match">
            {Number.isFinite(r.match.hitRate) && (
              <p>
                {t('learn.compare.match', {
                  min: DEFAULT_ROUTE_CONFIG.thermal.minScore,
                  pct: Math.round(r.match.hitRate * 100),
                })}
              </p>
            )}
            {Number.isFinite(r.match.climbRatio) && (
              <p>{t('learn.compare.climbRatio', { ratio: r.match.climbRatio.toFixed(2) })}</p>
            )}
          </div>

          <div data-testid="learn-weak">
            <h3 className="text-sm font-semibold">{t('learn.compare.weakTitle')}</h3>
            {r.weak.weak.length === 0 ? (
              <p className="text-sm">
                {t('learn.compare.weakNone', { pct, ref: r.weak.referenceClimb.toFixed(1) })}
              </p>
            ) : (
              <>
                <p className="text-sm">
                  {t('learn.compare.weakSummary', {
                    min: Math.round(r.weak.totalLostS / 60),
                    count: r.weak.weak.length,
                    pct,
                    ref: r.weak.referenceClimb.toFixed(1),
                  })}
                </p>
                <ul className="mt-1 space-y-0.5 text-xs text-slate-300">
                  {r.weak.weak.map((w) => (
                    <li key={w.thermalId}>
                      {t('learn.compare.weakRow', {
                        n: w.thermalId + 1,
                        climb: w.avgClimb.toFixed(1),
                        dur: fmtDuration(w.durationS),
                        lost: fmtDuration(w.lostS),
                      })}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div data-testid="learn-missed">
            <h3 className="text-sm font-semibold">{t('learn.compare.missedTitle')}</h3>
            <p className="text-xs text-slate-400">
              {t('learn.compare.missedHint', { min: cc.missedMinScore, margin: cc.glideMarginM })}
            </p>
            {r.missed.length === 0 ? (
              <p className="text-sm">{t('learn.compare.missedNone')}</p>
            ) : (
              <ol className="mt-1 space-y-1">
                {r.missed.map((m, i) => (
                  <li key={`${m.lat},${m.lon}`}>
                    <button
                      type="button"
                      aria-label={t('learn.compare.showMissed', { n: i + 1 })}
                      onClick={() => l.focusPoint(m.lat, m.lon)}
                      className="flex min-h-12 w-full items-center gap-2 rounded-xl bg-slate-800 px-3 text-left text-sm"
                    >
                      <span className="w-8 font-bold text-cyan-300">M{i + 1}</span>
                      <span className="flex-1">
                        {t('learn.compare.missedRow', {
                          score: Math.round(m.score),
                          climb: m.climb.toFixed(1),
                          km: (m.distanceM / 1000).toFixed(1),
                          time: time(m.time),
                          agl: Math.round(m.arrivalAglM),
                        })}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div data-testid="learn-route">
            <h3 className="text-sm font-semibold">{t('learn.compare.routeTitle')}</h3>
            <p className="text-xs text-slate-400">
              {t(r.task.length === 3 ? 'learn.compare.routeTask3' : 'learn.compare.routeTask2')}
            </p>
            {r.plan?.best ? (
              <p className="text-sm">
                {t('learn.compare.routeSummary', {
                  km: (r.plan.best.distanceM / 1000).toFixed(1),
                  dur: fmtDuration(r.plan.best.durationS),
                  n: r.plan.best.thermalIds.length,
                  hour: String(r.planHour).padStart(2, '0'),
                })}{' '}
                {t('learn.compare.routeFlown', { dur: fmtDuration(s.durationS) })}
              </p>
            ) : (
              <p className="text-sm">
                {t('learn.compare.routeNone', { hour: String(r.planHour).padStart(2, '0') })}
              </p>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {t('learn.compare.ms', { ms: Math.round(r.ms) })}
          </p>
        </>
      )}
    </section>
  );
}

function HotspotSection() {
  const { t } = useTranslation();
  const h = useHotspotStore();
  const personal = useForecastStore((s) => s.layers.personal);
  const toggleLayer = useForecastStore((s) => s.toggleLayer);
  const flightId = useLearnStore((s) => s.flightId);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    void h.load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const thermals = h.flights.reduce((n, f) => n + f.thermals.length, 0);
  return (
    <section
      aria-label={t('learn.hotspots.title')}
      data-testid="learn-hotspots"
      className="space-y-2"
    >
      <h2 className="text-sm font-semibold text-slate-300">{t('learn.hotspots.title')}</h2>
      <p className="text-sm" data-testid="learn-hotspots-summary">
        {h.flights.length === 0
          ? t('learn.hotspots.none')
          : t('learn.hotspots.summary', { flights: h.flights.length, thermals })}
      </p>
      {flightId && h.flights.some((f) => f.id === flightId) && (
        <p className="text-xs text-emerald-300">{t('learn.hotspots.saved')}</p>
      )}
      {!h.storageOk && <p className="text-xs text-amber-300">{t('learn.hotspots.storageOff')}</p>}
      <p className="text-xs text-slate-400">{t('learn.hotspots.privacy')}</p>
      <button
        type="button"
        aria-pressed={personal}
        onClick={() => toggleLayer('personal')}
        className={chip(personal)}
      >
        {t('learn.hotspots.layer')}
      </button>
      {h.flights.length > 0 &&
        (confirm ? (
          <div className="flex flex-wrap items-center gap-2" role="group">
            <span className="text-sm">{t('learn.hotspots.confirm')}</span>
            <button
              type="button"
              onClick={() => {
                void h.clear();
                setConfirm(false);
              }}
              className="min-h-12 rounded-xl bg-red-700 px-3 text-sm font-semibold"
            >
              {t('learn.hotspots.yes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(false)}
              className="min-h-12 rounded-xl bg-slate-800 px-3 text-sm font-semibold"
            >
              {t('learn.hotspots.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="block min-h-12 rounded-xl bg-slate-800 px-3 text-sm font-semibold text-red-300"
          >
            {t('learn.hotspots.clear')}
          </button>
        ))}
    </section>
  );
}

export default LearnPanel;
