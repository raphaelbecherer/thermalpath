import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLearnStore } from '../../store/learnStore';
import { useSitesStore } from '../../store/sitesStore';
import { IconAirspace, IconClose, IconUpload, IconWarning } from '../ui/icons';
import { PanelShell } from '../ui/PanelShell';
import { Spinner } from '../ui/Spinner';
import { useDesktop } from '../useMediaQuery';
import { Barogram } from './Barogram';
import { FlightDetails } from './FlightDetails';
import { FlightDrop } from './FlightDrop';
import { FlightSummary } from './FlightSummary';
import { useFlightHeading } from './flightText';
import { ForecastReview } from './ForecastReview';
import { Hotspots } from './Hotspots';
import { ThermalTable } from './ThermalTable';

/** What is wrong with the file that was chosen last; a flight opened before stays. */
function FileError() {
  const { t } = useTranslation();
  const error = useLearnStore((s) => s.error);
  if (!error) return null;
  return (
    <div role="alert" data-testid="learn-error" className="alert alert-danger">
      <IconWarning size={18} strokeWidth={2} />
      <p className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{error.fileName}</span>
        {t(`learn.error.${error.reason}`)}
      </p>
      <button
        type="button"
        aria-label={t('learn.error.close')}
        onClick={() => useLearnStore.setState({ error: null })}
        className="btn btn-ghost btn-sm btn-icon -my-1.5 -mr-1.5"
      >
        <IconClose size={18} />
      </button>
    </div>
  );
}

/** Learn tab (SPEC §5 Phase 3): a flown flight, its thermals, and that day's forecast. */
export function LearnPanel() {
  const { t } = useTranslation();
  const docked = useDesktop();
  const [open, setOpen] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const analysis = useLearnStore((s) => s.analysis);
  const flightId = useLearnStore((s) => s.flightId);
  const reading = useLearnStore((s) => s.status === 'reading');
  const failed = useLearnStore((s) => s.error !== null);
  const suggested = useLearnStore((s) => !!s.result?.plan?.best);
  const comparing = useLearnStore(
    (s) => s.analysis !== null && (s.fc.status === 'loading' || s.computing),
  );
  const loadFile = useLearnStore((s) => s.loadFile);
  const loadSites = useSitesStore((s) => s.loadSites);
  const heading = useFlightHeading();
  const choose = () => input.current?.click();

  useEffect(() => {
    void loadSites();
  }, [loadSites]);

  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        data-testid="igc-input"
        // Phones may know no type for .igc and then grey those files out; the parser decides.
        accept={docked ? '.igc' : undefined}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadFile(file);
          e.target.value = '';
        }}
      />
      <PanelShell
        label={t('learn.title')}
        testId="learn-panel"
        title={heading?.title ?? t('learn.title')}
        subtitle={heading?.subtitle}
        view={flightId ?? 'none'}
        action={
          analysis && (
            <button
              type="button"
              onClick={choose}
              disabled={reading}
              aria-label={t('learn.upload.another')}
              title={t('learn.upload.another')}
              className="btn btn-ghost btn-icon"
            >
              <IconUpload size={21} />
            </button>
          )
        }
        open={open}
        onToggle={() => setOpen(!open)}
        expandLabel={t('learn.expand')}
        collapseLabel={t('learn.collapse')}
        pinned={
          (suggested || comparing || failed) && (
            <div className="space-y-2">
              <FileError />
              {/* Said for as long as there is a suggested route, also when folded. Until then the
                  progress keeps its place, so that nothing below jumps when it appears. */}
              {suggested ? (
                <p role="alert" data-testid="learn-airspace" className="alert alert-danger">
                  <IconAirspace size={18} strokeWidth={2} />
                  <span>{t('learn.compare.airspace')}</span>
                </p>
              ) : (
                comparing && (
                  <p data-testid="learn-comparing" className="alert bg-raised">
                    <Spinner />
                    <span className="text-muted">{t('learn.compare.pending')}</span>
                  </p>
                )
              )}
            </div>
          )
        }
      >
        <div className="divide-y divide-border px-5">
          {analysis ? (
            <>
              <section aria-label={t('learn.stats.title')} className="pt-4 pb-5">
                <FlightSummary analysis={analysis} />
                {!docked && (
                  <div data-testid="learn-profile" className="mt-5">
                    <Barogram docked={false} />
                  </div>
                )}
              </section>
              <section aria-labelledby="learn-thermals" className="py-5">
                <ThermalTable analysis={analysis} />
              </section>
              <div className="py-5">
                <ForecastReview analysis={analysis} />
              </div>
              <section className="py-2">
                <FlightDetails analysis={analysis} />
              </section>
            </>
          ) : (
            <section className="pt-4 pb-6">
              <FlightDrop docked={docked} onChoose={choose} />
            </section>
          )}
          <div className="pt-5 pb-6">
            <Hotspots />
          </div>
        </div>
      </PanelShell>
    </>
  );
}

export default LearnPanel;
