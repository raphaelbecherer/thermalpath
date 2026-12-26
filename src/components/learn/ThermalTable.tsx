import { useTranslation } from 'react-i18next';
import { durationText, rounded, signed } from '../../lib/format';
import type { FlightAnalysis, Thermal } from '../../lib/igc';
import { useLearnStore } from '../../store/learnStore';
import { ScoreChip } from '../ui/ScoreChip';
import { SectionHead } from '../ui/SectionHead';
import { ClimbMark } from './ClimbMark';
import { useFlightClock } from './flightText';

const COLUMNS =
  'grid grid-cols-[1.5rem_2.75rem_minmax(0,1fr)_minmax(0,1fr)_3.25rem_2.25rem] items-center gap-x-2.5';

/** Every climb of the flight; choosing one shows it on the map and in the altitude chart. */
export function ThermalTable({ analysis }: { analysis: FlightAnalysis }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const selected = useLearnStore((s) => (s.selected?.kind === 'thermal' ? s.selected.i : null));
  const hovered = useLearnStore((s) => (s.hover?.kind === 'thermal' ? s.hover.i : null));
  const select = useLearnStore((s) => s.select);
  const setHover = useLearnStore((s) => s.setHover);
  const showFlight = useLearnStore((s) => s.showFlight);
  const match = useLearnStore((s) => s.result?.match);
  const clock = useFlightClock();
  const { thermals } = analysis;

  const score = (th: Thermal) => {
    const v = match?.perThermal[th.id]?.score;
    return v !== undefined && Number.isFinite(v) ? v : null;
  };
  const describe = (th: Thermal) =>
    [
      t('learn.thermals.show', { n: th.id + 1 }),
      t('learn.thermals.row', {
        time: clock(th.entryTime),
        climb: signed(th.avgClimb, 1, lang),
        gain: rounded(th.heightGain),
        duration: durationText(th.durationS),
      }),
      score(th) !== null && t('learn.thermals.score', { score: Math.round(score(th)!) }),
    ]
      .filter(Boolean)
      .join(': ');

  return (
    <>
      <SectionHead id="learn-thermals" title={t('learn.thermals.title')}>
        {selected === null ? (
          <span className="num text-[0.9375rem] font-semibold text-muted">{thermals.length}</span>
        ) : (
          <button
            type="button"
            onClick={showFlight}
            className="btn btn-ghost btn-sm -my-2 -mr-3 px-3 text-[0.8125rem]"
          >
            {t('learn.thermals.all')}
          </button>
        )}
      </SectionHead>
      {thermals.length === 0 ? (
        <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted">{t('learn.thermals.none')}</p>
      ) : (
        <>
          <div aria-hidden className={`${COLUMNS} mt-2 pb-1 text-xs text-subtle`}>
            <span />
            <span>{t('learn.thermals.start')}</span>
            <span className="text-right">{t('learn.thermals.climb')}</span>
            <span className="text-right">{t('learn.thermals.gain')}</span>
            <span className="text-right">{t('learn.thermals.time')}</span>
            <span className="text-right" title={t('learn.thermals.forecast')}>
              {match && t('learn.thermals.forecastShort')}
            </span>
          </div>
          <ol data-testid="learn-thermals" className="-mx-2" onPointerLeave={() => setHover(null)}>
            {thermals.map((th) => {
              const on = th.id === selected;
              return (
                <li
                  key={th.id}
                  onPointerEnter={(e) =>
                    e.pointerType === 'mouse' && setHover({ kind: 'thermal', i: th.id })
                  }
                >
                  <button
                    type="button"
                    aria-label={describe(th)}
                    aria-pressed={on}
                    onClick={() => (on ? showFlight() : select({ kind: 'thermal', i: th.id }))}
                    className={`w-full rounded-control px-2 py-2 text-left text-[0.8125rem] leading-6 tabular-nums transition-colors ${
                      on ? 'bg-raised-2' : th.id === hovered ? 'bg-raised' : ''
                    }`}
                  >
                    <span className={COLUMNS}>
                      <ClimbMark n={th.id + 1} climb={th.avgClimb} />
                      <span className="text-muted">{clock(th.entryTime)}</span>
                      <span className="num text-right text-[0.9375rem] font-semibold">
                        {signed(th.avgClimb, 1, lang)}
                        <Unit>m/s</Unit>
                      </span>
                      <span className="num text-right text-[0.9375rem] font-medium">
                        +{rounded(th.heightGain)}
                        <Unit>m</Unit>
                      </span>
                      <span className="text-right text-muted">{durationText(th.durationS)}</span>
                      <span className="flex justify-end">
                        {match && <ScoreChip score={score(th)} size="sm" />}
                      </span>
                    </span>
                    {on && (
                      <span className="mt-0.5 block pl-8.5 text-xs leading-5 text-muted">
                        {t('learn.thermals.detail', {
                          from: rounded(th.entryAlt),
                          to: rounded(th.exitAlt),
                          best: signed(th.maxClimb, 1, lang),
                        })}
                        {` · ${t(`learn.thermals.${th.direction}`)}`}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </>
  );
}

function Unit({ children }: { children: string }) {
  return (
    <span className="ml-[0.2em] text-xs font-normal tracking-normal text-subtle">{children}</span>
  );
}
