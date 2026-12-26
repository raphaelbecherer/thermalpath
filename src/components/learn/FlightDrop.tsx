import { useTranslation } from 'react-i18next';
import { useLearnStore } from '../../store/learnStore';
import { IconChevronRight, IconPlay, IconUpload } from '../ui/icons';

/** No flight yet: open one of your own, or look around with the sample. */
export function FlightDrop({ docked, onChoose }: { docked: boolean; onChoose: () => void }) {
  const { t } = useTranslation();
  const reading = useLearnStore((s) => s.status === 'reading');
  const loadSample = useLearnStore((s) => s.loadSample);
  const choose = (
    <button
      type="button"
      onClick={onChoose}
      disabled={reading}
      aria-busy={reading}
      className={`btn btn-primary ${docked ? 'mt-4' : 'btn-block mt-4'}`}
    >
      {!docked && <IconUpload size={20} strokeWidth={2} />}
      {t(reading ? 'learn.upload.reading' : 'learn.upload.choose')}
    </button>
  );
  const hint = (
    <p className="mt-3 text-xs leading-4 text-pretty text-subtle">{t('learn.upload.hint')}</p>
  );
  return (
    <>
      <p className="text-[0.9375rem] leading-6 text-pretty text-muted">{t('learn.upload.lead')}</p>
      {docked ? (
        <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-border-strong px-6 py-6 text-center">
          <IconUpload size={26} className="text-muted" />
          <p className="mt-2.5 text-base leading-6 font-semibold">{t('learn.upload.drop')}</p>
          {choose}
          {hint}
        </div>
      ) : (
        <>
          {choose}
          {hint}
        </>
      )}
      <button
        type="button"
        data-testid="learn-sample"
        disabled={reading}
        onClick={() => void loadSample()}
        className="card mt-4 flex min-h-16 w-full items-center gap-3.5 py-2.5 pr-3 pl-4 text-left transition-colors hover:bg-raised-2"
      >
        <IconPlay size={20} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] leading-5 font-semibold">
            {t('learn.sample.open')}
          </span>
          <span className="block text-xs leading-4 text-muted">{t('learn.sample.hint')}</span>
        </span>
        <IconChevronRight size={18} className="shrink-0 text-subtle" />
      </button>
    </>
  );
}
