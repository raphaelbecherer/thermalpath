import { useRef, type ReactNode } from 'react';
import { useDesktop } from '../useMediaQuery';
import { useMapInset } from '../useMapInset';
import { IconChevronDown, IconChevronUp } from './icons';

interface Props {
  label: string;
  testId: string;
  title: ReactNode;
  /** Extra header buttons (left of the collapse button). */
  actions?: ReactNode;
  /** Shown under the header even when collapsed (safety notices). */
  pinned?: ReactNode;
  /** Fixed at the bottom of the panel, below the scrolling content (the main action). */
  footer?: ReactNode;
  open: boolean;
  onToggle: () => void;
  expandLabel: string;
  collapseLabel: string;
  children: ReactNode;
  sectionProps?: React.HTMLAttributes<HTMLElement>;
}

/**
 * Tool panel for Plan and Learn. Wide screens dock it beside the map, where it needs no
 * collapsing; tablets float it over the left of the map; phones get a collapsible bottom sheet.
 */
export function PanelShell({
  label,
  testId,
  title,
  actions,
  pinned,
  footer,
  open,
  onToggle,
  expandLabel,
  collapseLabel,
  children,
  sectionProps,
}: Props) {
  const docked = useDesktop();
  const ref = useRef<HTMLElement>(null);
  useMapInset(ref, !docked);
  const shown = docked || open;
  return (
    <section
      ref={ref}
      aria-label={label}
      data-testid={testId}
      {...sectionProps}
      className={
        docked
          ? 'flex h-full flex-col'
          : `panel pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-sheet shadow-sheet motion-safe:animate-sheet-in md:inset-y-3 md:right-auto md:left-3 md:w-[25rem] md:rounded-card md:shadow-float ${
              open ? 'max-h-[62%] md:max-h-none' : 'md:bottom-auto'
            }`
      }
    >
      <header className="flex shrink-0 items-center gap-1 py-2 pr-2 pl-5 lg:pt-3">
        <h1 className="flex-1 truncate text-lg font-semibold lg:text-xl">{title}</h1>
        {actions}
        {!docked && (
          <button
            type="button"
            aria-expanded={open}
            onClick={onToggle}
            aria-label={open ? collapseLabel : expandLabel}
            className="btn btn-ghost btn-icon"
          >
            {open ? <IconChevronDown size={22} /> : <IconChevronUp size={22} />}
          </button>
        )}
      </header>
      {pinned && <div className="shrink-0 px-5 pb-3">{pinned}</div>}
      {shown && (
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border">
          {children}
        </div>
      )}
      {shown && footer && <div className="shrink-0 border-t border-border px-5 py-3">{footer}</div>}
    </section>
  );
}
