import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { config } from '../../config';
import type { FlyView } from '../../app/fly/view';
import { useFlyStore } from '../../store/flyStore';
import { SectionHead } from '../ui/SectionHead';
import { PlanSelect } from './controls';
import { RADAR_MARKS, Radar } from './Radar';

const ALL_MARKS = ['target', 'thermal', 'climbing', 'pilot'] as const;

function Row({ label, testId, children }: { label: string; testId?: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6 border-t border-hud-rule py-2.5 text-sm leading-5">
      <dt className="shrink-0 text-hud-muted">{label}</dt>
      <dd className="text-right text-pretty" data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

/** Below the instrument: what it follows, where its data comes from and who else is around. */
export function HudDetails({ view, now }: { view: FlyView; now: number }) {
  const { t } = useTranslation();
  const batterySaver = useFlyStore((s) => s.batterySaver);
  const decidedAt = useFlyStore((s) => s.decidedAt);
  const live = useFlyStore((s) => s.live);
  const wakeLock = useFlyStore((s) => s.wakeLock);
  const lastCue = useFlyStore((s) => s.lastCue);
  // Without the relay nobody else can show up on the radar.
  const marks = config.fly.relayUrl || live.at !== null ? ALL_MARKS : (['target'] as const);
  const speech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const { fix, target } = view;
  let around = t('fly.live.connecting');
  if (!config.fly.relayUrl) around = t('fly.live.notConfigured');
  else if (live.status === 'error') around = t('fly.live.error');
  else if (live.status === 'connected')
    around = t('fly.live.connected', {
      aircraft: live.aircraft.length,
      thermals: live.thermals.length,
    });
  return (
    <div className="grid gap-x-10 border-t border-hud-rule px-4 pb-6 md:grid-cols-2 md:px-6">
      <section aria-labelledby="fly-guidance" className="pt-3.5" data-testid="fly-info">
        <SectionHead id="fly-guidance" title={t('fly.details.guidance')} />
        <div className="mt-2 mb-4">
          <PlanSelect />
        </div>
        <dl>
          <Row label={t('fly.details.arrow')}>{t(`fly.heading.${view.headingSource}`)}</Row>
          {decidedAt !== null && (
            <Row label={t('fly.details.updated')}>
              <span className="tabular-nums">
                {t('fly.rerouted', { s: Math.max(0, Math.round((now - decidedAt) / 1000)) })}
              </span>
            </Row>
          )}
          {wakeLock === 'active' && (
            <Row label={t('fly.details.screen')} testId="fly-wakelock">
              {t('fly.screenOn')}
            </Row>
          )}
          <Row label={t('fly.details.voice')} testId="fly-cue">
            {lastCue ?? t(speech ? 'fly.noCue' : 'fly.speechUnsupported')}
          </Row>
        </dl>
      </section>
      <section aria-labelledby="fly-nearby" className="pt-6 md:pt-3.5">
        <SectionHead id="fly-nearby" title={t('fly.details.nearby')} />
        <p className="text-sm leading-5 text-hud-muted" data-testid="fly-live">
          {around}
        </p>
        {!batterySaver && fix && (
          <div className="mt-3 flex items-center gap-6">
            <div className="aspect-square w-44 shrink-0">
              <Radar fix={fix} target={target} aircraft={live.aircraft} thermals={live.thermals} />
            </div>
            <ul className="space-y-2 text-sm leading-5">
              {marks.map((mark) => (
                <li key={mark} className="flex items-center gap-2.5">
                  <svg viewBox="-7 -7 14 14" width="16" height="16" aria-hidden>
                    {RADAR_MARKS[mark]}
                  </svg>
                  {t(`fly.mark.${mark}`)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
