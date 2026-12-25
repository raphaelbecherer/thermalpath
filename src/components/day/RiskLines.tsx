import { useTranslation } from 'react-i18next';
import type { DaySummary } from '../../lib/scoring';
import { IconWarning } from '../ui/icons';
import { riskTexts } from './insight';

/** Weather risks of the day with their hours. Shown whenever there are any (safety). */
export function RiskLines({
  risks,
  className = '',
}: {
  risks: DaySummary['risks'];
  className?: string;
}) {
  const { t } = useTranslation();
  const lines = riskTexts(t, risks);
  if (lines.length === 0) return null;
  return (
    <ul data-testid="day-risks" className={`space-y-0.5 text-[0.8125rem] leading-5 ${className}`}>
      {lines.map((r) => (
        <li key={r.risk} className="flex items-start gap-1.5">
          <IconWarning size={15} strokeWidth={2} className="mt-[0.1875rem] shrink-0 text-danger" />
          <span>
            <span className="font-semibold">{r.label}</span>{' '}
            <span className="text-muted tabular-nums">{r.hours}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
