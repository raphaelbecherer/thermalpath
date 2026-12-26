import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLearnStore } from '../../store/learnStore';
import { useMapInset } from '../useMapInset';
import { Barogram } from './Barogram';

/** Wide screens: the altitude of the flight along the bottom of the map. */
export function LearnDock() {
  const { t } = useTranslation();
  const ready = useLearnStore((s) => s.profile !== null);
  const ref = useRef<HTMLElement>(null);
  useMapInset(ref, ready);
  if (!ready) return null;
  return (
    <section
      ref={ref}
      aria-label={t('learn.chart.title')}
      data-testid="learn-profile"
      className="panel pointer-events-auto rounded-card px-4 pt-3 pb-1.5 shadow-float motion-safe:animate-sheet-in"
    >
      <Barogram docked />
    </section>
  );
}

export default LearnDock;
