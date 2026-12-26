import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlyView } from '../../app/fly/view';
import { isFinal, useFlyStore } from '../../store/flyStore';
import { IconAirspace, IconGps, IconOffline, IconSun, IconWarning } from '../ui/icons';
import { useOfflineNotice } from '../useOfflineNotice';
import { useWeatherWarnings } from '../useWeatherWarnings';

const TONE = {
  /** Act now. */
  danger: 'bg-hud-bad text-[1.0625rem] leading-6 font-semibold text-white',
  caution: 'bg-hud-warn-bg text-sm leading-5 text-hud-text [&_svg]:text-hud-warn',
  note: 'bg-hud-panel text-sm leading-5 text-hud-muted',
} as const;

function Alert({
  tone,
  icon,
  testId,
  children,
}: {
  tone: keyof typeof TONE;
  icon: ReactNode;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'note' ? 'status' : 'alert'}
      data-testid={testId}
      className={`flex items-start gap-3 border-b border-hud-rule px-4 py-2.5 ${TONE[tone]}`}
    >
      {icon}
      <div className="min-w-0 flex-1 text-pretty">{children}</div>
    </div>
  );
}

/** Everything the pilot has to know first, above the instrument and never behind anything. */
export function HudAlerts({ view }: { view: FlyView }) {
  const { t } = useTranslation();
  const gpsError = useFlyStore((s) => s.gpsError);
  const wakeLock = useFlyStore((s) => s.wakeLock);
  const weather = useWeatherWarnings();
  const offline = useOfflineNotice();
  return (
    <div className="hud-alerts">
      {view.airspaceInside.length > 0 && (
        <Alert tone="danger" icon={<IconAirspace size={24} />} testId="fly-airspace-inside">
          {t('fly.airspace.inside', { names: view.airspaceInside.join(', ') })}
        </Alert>
      )}
      {gpsError && !(isFinal(gpsError) && !view.fix) && (
        <Alert tone="danger" icon={<IconGps size={24} />}>
          {t(`fly.gps.${gpsError}`)}
        </Alert>
      )}
      {view.gpsLostS !== null && (
        <Alert tone="danger" icon={<IconGps size={24} />}>
          {t('fly.gps.lost', { s: view.gpsLostS })}
        </Alert>
      )}
      {weather && (
        <Alert tone="caution" icon={<IconWarning size={20} strokeWidth={2} />}>
          <p className="font-semibold">{weather.title}</p>
          <ul className="text-hud-muted">
            {weather.risks.map((risk) => (
              <li key={risk}>{risk}</li>
            ))}
          </ul>
        </Alert>
      )}
      {view.airspaceGap && (
        <Alert
          tone="caution"
          icon={<IconAirspace size={20} strokeWidth={2} />}
          testId="fly-airspace-gap"
        >
          <p className="font-semibold">{t(`fly.airspace.${view.airspaceGap}`)}</p>
        </Alert>
      )}
      {offline && (
        <Alert
          tone={offline.stale ? 'caution' : 'note'}
          icon={<IconOffline size={20} strokeWidth={2} />}
        >
          <p className="font-semibold">{offline.title}</p>
          <p className="text-hud-muted">{offline.body}</p>
        </Alert>
      )}
      {(wakeLock === 'unsupported' || wakeLock === 'error') && (
        <Alert tone="note" icon={<IconSun size={20} />}>
          {t('fly.screenOff')}
        </Alert>
      )}
    </div>
  );
}
