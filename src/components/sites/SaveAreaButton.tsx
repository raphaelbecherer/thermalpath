import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LaunchSite } from '../../lib/sites';
import { config } from '../../config';
import { useForecastStore } from '../../store/forecastStore';
import { usePwaStore } from '../../store/pwaStore';
import {
  canSaveOffline,
  readSavedAreas,
  recordSavedArea,
  saveAreaOffline,
  type SaveProgress,
} from '../../app/offline/saveArea';

type State =
  | { kind: 'idle' }
  | { kind: 'saving'; p: SaveProgress }
  | { kind: 'done'; tiles: number; failed: number; reduced: boolean }
  | { kind: 'error' };

/** "Save area offline": map, terrain (and KK7 if shown) tiles around a launch site. */
export function SaveAreaButton({ site }: { site: LaunchSite }) {
  const { t, i18n } = useTranslation();
  const online = usePwaStore((s) => s.online);
  const kk7 = useForecastStore((s) => s.layers.hotspots);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [saved, setSaved] = useState(() => readSavedAreas()[site.id] ?? null);
  const abort = useRef<AbortController | null>(null);
  if (!canSaveOffline()) return null;

  const start = async () => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setState({ kind: 'saving', p: { done: 0, total: 0, failed: 0 } });
    try {
      const r = await saveAreaOffline(site.lat, site.lon, {
        includeKk7: kk7,
        signal: ctrl.signal,
        onProgress: (p) => setState({ kind: 'saving', p }),
      });
      if (ctrl.signal.aborted) {
        setState({ kind: 'idle' });
        return;
      }
      const rec = { id: site.id, savedAt: Date.now(), tiles: r.done - r.failed };
      recordSavedArea(rec);
      setSaved(rec);
      setState({ kind: 'done', tiles: rec.tiles, failed: r.failed, reduced: r.plan.reduced });
    } catch {
      setState({ kind: 'error' });
    }
  };

  const savedOn = saved
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(saved.savedAt)
    : '';

  return (
    <div className="mt-3 rounded-lg bg-slate-800 p-2 text-sm" data-testid="save-area">
      {state.kind === 'saving' ? (
        <div className="flex items-center gap-2">
          <span className="flex-1" role="status">
            {t('offline.save.progress', { done: state.p.done, total: state.p.total })}
          </span>
          <button
            type="button"
            className="min-h-11 rounded-lg bg-slate-700 px-3 font-semibold"
            onClick={() => abort.current?.abort()}
          >
            {t('offline.save.cancel')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={!online}
          onClick={() => void start()}
          className="min-h-11 w-full rounded-lg bg-sky-600 px-3 font-semibold text-white disabled:opacity-50"
        >
          {t('offline.save.button', { km: config.pwa.saveArea.radiusKm })}
        </button>
      )}
      <p className="mt-1 text-xs text-slate-400">
        {state.kind === 'done'
          ? t(state.failed ? 'offline.save.donePartial' : 'offline.save.done', {
              tiles: state.tiles,
              failed: state.failed,
            }) + (state.reduced ? ` ${t('offline.save.reduced')}` : '')
          : state.kind === 'error'
            ? t('offline.save.error')
            : !online
              ? t('offline.save.needsOnline')
              : saved
                ? t('offline.save.savedOn', { date: savedOn, tiles: saved.tiles })
                : t('offline.save.hint')}
      </p>
    </div>
  );
}
