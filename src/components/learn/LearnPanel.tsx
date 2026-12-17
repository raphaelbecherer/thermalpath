import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLearnStore, type LearnLayer } from '../../store/learnStore';
import { useHotspotStore } from '../../store/hotspotStore';
import { useForecastStore } from '../../store/forecastStore';
import { DEFAULT_COMPARE_CONFIG } from '../../lib/learn';
import { DEFAULT_ROUTE_CONFIG } from '../../lib/routing';
import { CLIMB_COLORS } from '../../map/learnStyle';
import { fmtDuration, fmtTime } from './format';
import { PanelShell } from '../ui/PanelShell';
import { IconAirspace, IconChart, IconTrash, IconUpload } from '../ui/icons';

const BASE = import.meta.env.BASE_URL;

const LAYERS: LearnLayer[] = ['track', 'score', 'route', 'missed'];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-3 py-2">
      <dt className="text-xs leading-tight text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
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
    <PanelShell
      label={t('learn.title')}
      testId="learn-panel"
      title={t('learn.title')}
      icon={<IconChart size={22} />}
      open={open}
      onToggle={() => setOpen(!open)}
      expandLabel={t('learn.expand')}
      collapseLabel={t('learn.collapse')}
      className={dragging ? 'ring-4 ring-accent' : ''}
      sectionProps={{
        onDragOver: (e) => {
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (e) => {
          e.preventDefault();
          setDragging(false);
          onFiles(e.dataTransfer.files);
        },
      }}
      pinned={
        /* The route comparison is never checked against airspace: say so, also when collapsed. */
        l.result?.plan?.best && (
          <p role="alert" data-testid="learn-airspace" className="alert alert-danger mx-3 mt-3">
            <IconAirspace size={20} />
            <span className="font-semibold">{t('learn.compare.airspace')}</span>
          </p>
        )
      }
    >
      <div className="space-y-6 p-4">
        {!a && (
          <div className="relative -mx-4 -mt-4 h-40 overflow-hidden sm:h-48">
            <img
              src={`${BASE}brand/pilot-600.webp`}
              alt=""
              className="h-full w-full object-cover object-[50%_30%]"
            />
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-surface via-surface/40 to-transparent"
            />
            <div className="absolute inset-x-4 bottom-2">
              <h2 className="text-lg font-bold">{t('learn.empty.title')}</h2>
            </div>
          </div>
        )}
        <div>
          {!a && <p className="mb-3 text-sm leading-relaxed text-muted">{t('learn.empty.text')}</p>}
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
            className={`btn btn-block min-h-14 border-2 border-dashed ${
              dragging
                ? 'border-accent bg-accent/10'
                : 'border-border-strong bg-raised hover:bg-raised-2'
            }`}
          >
            <IconUpload size={22} className="text-accent-text" />
            {a ? t('learn.upload.another') : t('learn.upload.button')}
          </button>
          <p className="mt-1.5 text-xs text-muted">
            {dragging ? t('learn.upload.drop') : t('learn.upload.hint')}
          </p>
          {l.status === 'reading' && (
            <p className="mt-2 flex items-center gap-2 text-sm" role="status">
              <span className="skeleton inline-block h-3 w-3 rounded-full" />
              {t('learn.upload.reading')}
            </p>
          )}
          {l.status === 'error' && l.error && (
            <p role="alert" data-testid="learn-error" className="alert alert-danger mt-2">
              {l.fileName ? `${l.fileName}: ` : ''}
              {t(`learn.error.${l.error}`)}
            </p>
          )}
        </div>

        {a && s && l.flight && (
          <>
            <div data-testid="learn-flight">
              <h2 className="truncate text-base font-bold">{l.fileName}</h2>
              <p className="text-sm text-muted">
                {[
                  l.flight.header.date,
                  l.flight.header.pilot,
                  l.flight.header.gliderType,
                  l.flight.header.site,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-xs text-subtle" data-testid="learn-parse-ms">
                {t('learn.parsed', { ms: Math.round(l.parseMs) })} · {t('learn.flight.altitude')}:{' '}
                {t(`learn.flight.${l.flight.altitudeSource}`)}
              </p>
              {l.flight.warnings.map((w) => (
                <p key={w} className="text-xs text-caution">
                  {w}
                </p>
              ))}
            </div>

            <section aria-label={t('learn.stats.title')}>
              <h2 className="eyebrow mb-1.5">{t('learn.stats.title')}</h2>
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
                    Number.isFinite(s.avgThermalClimb) ? `${s.avgThermalClimb.toFixed(1)} m/s` : '–'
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
              <p className="mb-1 text-xs text-muted">{t('learn.legend.climb')}</p>
              <div className="flex overflow-hidden rounded-full text-2xs font-semibold text-navy-950 tabular-nums">
                {CLIMB_COLORS.map(([v, c]) => (
                  <span
                    key={v}
                    className="flex-1 py-0.5 text-center"
                    style={{ background: c, color: v <= -1.5 ? '#fff' : undefined }}
                  >
                    {v > 0 ? `+${v}` : v}
                  </span>
                ))}
              </div>
            </div>

            <fieldset>
              <legend className="eyebrow mb-1.5">{t('learn.layers.title')}</legend>
              <div className="flex flex-wrap gap-2">
                {LAYERS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={l.layers[k]}
                    onClick={() => l.toggleLayer(k)}
                    className="chip"
                  >
                    {t(`learn.layers.${k}`)}
                  </button>
                ))}
              </div>
            </fieldset>

            <section aria-label={t('learn.thermals.title', { count: a.thermals.length })}>
              <h2 className="eyebrow mb-1.5">
                {t('learn.thermals.title', { count: a.thermals.length })}
              </h2>
              {a.thermals.length === 0 ? (
                <p className="text-sm text-muted">{t('learn.thermals.none')}</p>
              ) : (
                <>
                  <p className="mb-2 text-xs text-muted">{t('learn.thermals.hint')}</p>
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
                            className={`flex min-h-12 w-full items-center gap-2 rounded-control px-3 py-1.5 text-left text-sm transition-colors ${
                              l.selectedThermal === th.id
                                ? 'bg-accent text-on-accent'
                                : 'card hover:bg-raised-2'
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
                                <span className="ml-1 rounded bg-raised-2 px-1.5 py-0.5 font-semibold text-text">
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
    </PanelShell>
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
      <h2 className="eyebrow">{t('learn.compare.title')}</h2>
      {fc.status === 'loading' && <p className="text-sm">{t('learn.compare.loading')}</p>}
      {fc.status === 'unavailable' && fc.reason && (
        <p role="status" className="alert alert-caution" data-testid="learn-fc-unavailable">
          {t(`learn.compare.unavailable.${fc.reason}`)}
        </p>
      )}
      {fc.status === 'error' && (
        <p role="status" className="alert alert-caution" data-testid="learn-fc-error">
          {t('learn.compare.error', { error: fc.error })}
        </p>
      )}
      {fc.status === 'ready' && fc.forecast && (
        <>
          <p className="text-xs leading-snug text-muted" data-testid="learn-fc-source">
            {t(`learn.compare.source.${fc.source ?? 'forecast'}`, {
              models: [...new Set(fc.forecast.modelByTime)]
                .map((m) => m.toUpperCase().replace('_', '-'))
                .join(' + '),
            })}{' '}
            {t('learn.compare.hotspotsNote')}
          </p>
          <label className="block text-sm">
            <span className="field-label">{t('learn.compare.hour')}</span>
            <select
              value={l.hour ?? ''}
              onChange={(e) => l.setHour(Number(e.target.value))}
              className="field tabular-nums"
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
                <ul className="mt-1 space-y-0.5 text-xs text-muted tabular-nums">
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
            <p className="text-xs leading-snug text-muted">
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
                      className="card flex min-h-12 w-full items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors hover:bg-raised-2"
                    >
                      <span className="w-8 font-bold text-route">M{i + 1}</span>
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
            <p className="text-xs leading-snug text-muted">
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
          <p className="text-xs text-subtle">{t('learn.compare.ms', { ms: Math.round(r.ms) })}</p>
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
      <h2 className="eyebrow">{t('learn.hotspots.title')}</h2>
      <p className="text-sm" data-testid="learn-hotspots-summary">
        {h.flights.length === 0
          ? t('learn.hotspots.none')
          : t('learn.hotspots.summary', { flights: h.flights.length, thermals })}
      </p>
      {flightId && h.flights.some((f) => f.id === flightId) && (
        <p className="text-xs text-success">{t('learn.hotspots.saved')}</p>
      )}
      {!h.storageOk && <p className="text-xs text-caution">{t('learn.hotspots.storageOff')}</p>}
      <p className="text-xs leading-snug text-muted">{t('learn.hotspots.privacy')}</p>
      <button
        type="button"
        aria-pressed={personal}
        onClick={() => toggleLayer('personal')}
        className="chip"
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
              className="btn btn-danger btn-sm"
            >
              {t('learn.hotspots.yes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(false)}
              className="btn btn-secondary btn-sm"
            >
              {t('learn.hotspots.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="btn btn-danger-outline btn-sm"
          >
            <IconTrash size={18} />
            {t('learn.hotspots.clear')}
          </button>
        ))}
    </section>
  );
}

export default LearnPanel;
