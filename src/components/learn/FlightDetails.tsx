import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal, durationText, grouped, rounded, signed } from '../../lib/format';
import type { FlightAnalysis } from '../../lib/igc';
import { useLearnStore } from '../../store/learnStore';
import { IconChevronDown } from '../ui/icons';
import { useFlightClock } from './flightText';

/** An altitude error smaller than this is what any logger has (m). */
const SHIFT_SHOWN_M = 15;

/** Everything else about the flight, folded to one line. */
export function FlightDetails({ analysis }: { analysis: FlightAnalysis }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [open, setOpen] = useState(false);
  const flight = useLearnStore((s) => s.flight);
  const fileName = useLearnStore((s) => s.fileName);
  const shift = useLearnStore((s) => s.altitudeShift);
  const clock = useFlightClock();
  const s = analysis.stats;
  const km = (x: number) => `${decimal(x, 1, lang)} km`;
  const rate = (x: number) => `${signed(x, 1, lang)} m/s`;
  const share = Math.round((100 * s.thermalTimeS) / Math.max(1, s.durationS));

  const rows: Array<[key: string, value: string | false | null | undefined]> = [
    ['takeoff', `${clock(s.takeoff.time)} · ${rounded(s.takeoff.alt)} m`],
    ['landing', `${clock(s.landing.time)} · ${rounded(s.landing.alt)} m`],
    ['straight', km(s.straightKm)],
    ['farthest', km(s.maxFromTakeoffKm)],
    ['track', km(s.trackKm)],
    ['speed', `${rounded(s.avgSpeedKmh)} km/h`],
    ['thermalTime', `${durationText(s.thermalTimeS)} · ${share} %`],
    ['totalClimb', `${grouped(s.totalClimbM, 10, lang)} m`],
    ['average', Number.isFinite(s.avgThermalClimb) && rate(s.avgThermalClimb)],
    ['best', rate(s.maxClimb)],
    ['sink', rate(s.maxSink)],
    ['glide', Number.isFinite(s.glideRatio) && decimal(s.glideRatio, 1, lang)],
    ['altitude', flight && t(`learn.details.${flight.altitudeSource}`)],
    [
      'shift',
      Math.abs(shift) >= SHIFT_SHOWN_M &&
        t(`learn.details.${shift > 0 ? 'shiftLow' : 'shiftHigh'}`, {
          m: rounded(Math.abs(shift), 5),
        }),
    ],
    ['pilot', flight?.header.pilot],
    ['glider', flight?.header.gliderType],
    ['file', fileName],
  ];

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="learn-details"
        onClick={() => setOpen(!open)}
        className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 text-left transition-colors hover:bg-raised"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-6 font-semibold">
            {t('learn.details.title')}
          </span>
          <span className="block truncate text-[0.8125rem] leading-5 text-muted tabular-nums">
            {t('learn.details.summary', {
              km: decimal(s.trackKm, 0, lang),
              climb: grouped(s.totalClimbM, 10, lang),
            })}
          </span>
        </span>
        <IconChevronDown
          size={20}
          className={`shrink-0 text-subtle transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id="learn-details" hidden={!open} data-testid="learn-flight" className="pt-1 pb-3">
        <dl className="divide-y divide-border text-[0.8125rem] leading-5">
          {rows.map(
            ([key, value]) =>
              value && (
                <div key={key} className="flex items-baseline justify-between gap-6 py-2">
                  <dt className="shrink-0 text-muted">{t(`learn.details.${key}`)}</dt>
                  <dd className="min-w-0 text-right font-medium break-words tabular-nums">
                    {value}
                  </dd>
                </div>
              ),
          )}
        </dl>
        {flight?.warnings.map((w) => (
          <p key={w} className="mt-2 text-xs leading-4 text-subtle">
            {w}
          </p>
        ))}
      </div>
    </>
  );
}
