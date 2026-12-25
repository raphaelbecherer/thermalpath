import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decimal } from '../../lib/format';
import { POLAR_PRESETS, validatePolar, type PolarId } from '../../lib/routing';
import { usePlanStore } from '../../store/planStore';
import { IconChevronDown, IconMinus, IconPlus } from '../ui/icons';

const POLARS: PolarId[] = ['en-a', 'en-b', 'en-c', 'custom'];
const CUSTOM = [
  ['trim', 'trimSpeedKmh', 1],
  ['glide', 'bestGlide', 0.1],
  ['sink', 'minSinkMs', 0.05],
  ['max', 'maxSpeedKmh', 1],
] as const;
const MARGIN = { min: 0, max: 1000, step: 50 };

/** Glider polar and safety margin: set once, so folded to one line that says what is set. */
export function GliderSection() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [unfolded, setUnfolded] = useState(false);
  const polarId = usePlanStore((s) => s.polarId);
  const custom = usePlanStore((s) => s.customPolar);
  const margin = usePlanStore((s) => s.glideMarginM);
  const setPolarId = usePlanStore((s) => s.setPolarId);
  const setCustomPolar = usePlanStore((s) => s.setCustomPolar);
  const setMargin = usePlanStore((s) => s.setGlideMargin);
  const issues = polarId === 'custom' ? validatePolar(custom) : [];
  const spec = polarId === 'custom' ? custom : POLAR_PRESETS[polarId];
  // Values that stop the planner must be on screen.
  const open = unfolded || issues.length > 0;
  const step = (by: number) =>
    setMargin(Math.min(MARGIN.max, Math.max(MARGIN.min, margin + by * MARGIN.step)));

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="plan-glider"
        onClick={() => setUnfolded(!open)}
        className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 text-left transition-colors hover:bg-raised"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-6 font-semibold">{t('plan.gliderMargin')}</span>
          <span className="num block truncate text-[0.8125rem] leading-5 text-muted">
            {t('plan.gliderSummary', { glider: t(`plan.polar.${polarId}`), m: margin })}
          </span>
        </span>
        <IconChevronDown
          size={20}
          className={`shrink-0 text-subtle transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id="plan-glider" hidden={!open} className="pt-2 pb-3">
        <div role="group" aria-label={t('plan.glider')} className="segmented">
          {POLARS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={polarId === id}
              onClick={() => setPolarId(id)}
              className="seg"
            >
              {t(`plan.polar.${id}`)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted tabular-nums">
          {t('plan.polarSummary', {
            trim: decimal(spec.trimSpeedKmh, Number.isInteger(spec.trimSpeedKmh) ? 0 : 1, lang),
            glide: decimal(spec.bestGlide, Number.isInteger(spec.bestGlide) ? 0 : 1, lang),
            sink: decimal(spec.minSinkMs, 1, lang),
          })}
        </p>
        {polarId === 'custom' && (
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
            {CUSTOM.map(([key, field, by]) => (
              <label key={key} className="flex flex-col justify-end">
                <span className="field-label">{t(`plan.custom.${key}`)}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step={by}
                  value={custom[field]}
                  onChange={(e) => setCustomPolar({ [field]: Number(e.target.value) })}
                  className="field tabular-nums"
                />
              </label>
            ))}
          </div>
        )}
        {issues.map((issue) => (
          <p key={issue} role="alert" className="mt-2 text-[0.8125rem] leading-5 text-danger">
            {t(`plan.polarIssue.${issue}`)}
          </p>
        ))}

        <div
          role="group"
          aria-label={t('plan.margin')}
          className="mt-4 flex items-center justify-between gap-4"
        >
          <div className="min-w-0">
            <p className="text-sm leading-5 font-semibold">{t('plan.margin')}</p>
            <p className="text-xs leading-4 text-pretty text-muted">{t('plan.marginHint')}</p>
          </div>
          <div className="flex shrink-0 items-center rounded-control bg-raised">
            <button
              type="button"
              aria-label={t('plan.marginLess')}
              disabled={margin <= MARGIN.min}
              onClick={() => step(-1)}
              className="btn btn-ghost btn-sm btn-icon"
            >
              <IconMinus size={18} strokeWidth={2} />
            </button>
            <output className="num w-15 text-center text-[0.9375rem] font-semibold">
              {margin} m
            </output>
            <button
              type="button"
              aria-label={t('plan.marginMore')}
              disabled={margin >= MARGIN.max}
              onClick={() => step(1)}
              className="btn btn-ghost btn-sm btn-icon"
            >
              <IconPlus size={18} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
