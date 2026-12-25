import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { exportFileName, writeGpx, writeXctsk, type ExportInput } from '../../lib/export';
import type { PlannedRoute } from '../../lib/routing';
import { IconDownload } from '../ui/icons';
import { SectionHead } from '../ui/SectionHead';
import { Switch } from '../ui/Switch';
import { routesOf, type DoneOutcome } from './routeOutcome';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Task and route as files for XCTrack and other apps. */
export function ExportRoute({ outcome, route }: { outcome: DoneOutcome; route: PlannedRoute }) {
  const { t } = useTranslation();
  const [thermals, setThermals] = useState(false);
  const { task, date } = outcome;

  const input = (): ExportInput => ({
    task: task.map((p, i) => ({
      name:
        p.name ??
        (i === 0
          ? t('plan.point.launch')
          : i === task.length - 1
            ? t('plan.point.goal')
            : `TP${i}`),
      lat: p.lat,
      lon: p.lon,
      altitude:
        i === 0
          ? (p.altitude ?? route.waypoints[0]?.terrainM ?? 0)
          : (route.waypoints.find((w) => w.lat === p.lat && w.lon === p.lon)?.terrainM ?? 0),
    })),
    route,
    alternatives: routesOf(outcome).filter((r) => r !== route),
    takeoff: outcome.takeoff,
    title: `ThermalPath ${date}`,
  });
  const file = (ext: string) => exportFileName(date, task[0]?.name ?? '', ext);

  return (
    <section aria-labelledby="plan-export">
      <SectionHead id="plan-export" title={t('plan.export')} />
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() =>
            download(
              file('xctsk'),
              writeXctsk(input(), { includeThermals: thermals }),
              'application/json',
            )
          }
          className="btn btn-secondary flex-1"
        >
          <IconDownload size={19} />
          {t('plan.exportXctsk')}
        </button>
        <button
          type="button"
          onClick={() => download(file('gpx'), writeGpx(input()), 'application/gpx+xml')}
          className="btn btn-secondary flex-1"
        >
          <IconDownload size={19} />
          {t('plan.exportGpx')}
        </button>
      </div>
      <button
        type="button"
        aria-pressed={thermals}
        onClick={() => setThermals(!thermals)}
        className="-mx-2 mt-1.5 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-control px-2 text-left text-sm transition-colors hover:bg-raised"
      >
        {t('plan.includeThermals')}
        <Switch on={thermals} />
      </button>
    </section>
  );
}
