import { useOfflineNotice } from './useOfflineNotice';
import { IconOffline } from './ui/icons';

/** Offline or saved-forecast notice on the map. It cannot be dismissed. */
export function OfflineBanner() {
  const notice = useOfflineNotice();
  if (!notice) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="surface pointer-events-auto flex max-w-sm overflow-hidden rounded-control motion-safe:animate-fade-in"
    >
      <span
        className={`flex w-9 shrink-0 justify-center pt-2.5 ${
          notice.stale ? 'bg-caution-bg text-caution' : 'bg-raised-2 text-text'
        }`}
      >
        <IconOffline size={19} strokeWidth={2} />
      </span>
      <div className="min-w-0 py-2 pr-3 pl-3 text-[0.8125rem] leading-[1.125rem]">
        <p className="font-semibold">{notice.title}</p>
        <p className="mt-0.5 text-muted">{notice.body}</p>
      </div>
    </div>
  );
}
