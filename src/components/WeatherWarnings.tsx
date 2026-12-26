import { useWeatherWarnings } from './useWeatherWarnings';
import { IconWarning } from './ui/icons';

/** Weather-risk warnings for the loaded area. Always shown; never behind a toggle (CLAUDE.md). */
export function WeatherWarnings() {
  const warnings = useWeatherWarnings();
  if (!warnings) return null;
  return (
    <div
      role="alert"
      className="surface pointer-events-auto flex max-w-sm overflow-hidden rounded-control motion-safe:animate-fade-in"
    >
      <span className="flex w-9 shrink-0 justify-center bg-danger-strong pt-2.5 text-white">
        <IconWarning size={19} strokeWidth={2} />
      </span>
      <div className="min-w-0 py-2 pr-3 pl-3 text-[0.8125rem] leading-[1.125rem]">
        <p className="font-semibold">{warnings.title}</p>
        <ul className="mt-0.5 text-muted">
          {warnings.risks.map((risk) => (
            <li key={risk}>{risk}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
