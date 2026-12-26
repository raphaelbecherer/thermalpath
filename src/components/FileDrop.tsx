import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../store/uiStore';
import { IconUpload } from './ui/icons';

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

/** Computers: a flight file dropped anywhere on the map pages opens in Learn. */
export function FileDrop() {
  const { t } = useTranslation();
  const [over, setOver] = useState(false);

  useEffect(() => {
    // Moving across the page fires leave events of its parts; only leaving the window ends it.
    const enter = (e: DragEvent) => hasFiles(e) && setOver(true);
    const leave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    // Without this the browser would leave the app and open the file itself.
    const drag = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      setOver(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      // The flight screen is not left by accident.
      if (!file || useUiStore.getState().tab === 'fly') return;
      useUiStore.getState().setTab('learn');
      // Loaded when needed, like the Learn panel, to keep the main bundle small.
      void import('../store/learnStore').then((m) => m.useLearnStore.getState().loadFile(file));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', drag);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', drag);
      window.removeEventListener('drop', drop);
    };
  }, []);

  if (!over) return null;
  return (
    <div
      data-testid="file-drop"
      className="pointer-events-none absolute inset-0 z-40 bg-scrim p-4 motion-safe:animate-fade-in"
    >
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-border-strong bg-surface/90 text-center">
        <IconUpload size={32} className="text-muted" />
        <p className="text-lg font-semibold">{t('learn.upload.anywhere')}</p>
      </div>
    </div>
  );
}
