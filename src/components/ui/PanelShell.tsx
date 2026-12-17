import type { ReactNode } from 'react';
import { IconChevronDown, IconChevronUp } from './icons';

interface Props {
  label: string;
  testId: string;
  title: ReactNode;
  icon?: ReactNode;
  /** Extra header buttons (left of the collapse button). */
  actions?: ReactNode;
  /** Shown under the header even when collapsed (safety notices). */
  pinned?: ReactNode;
  open: boolean;
  onToggle: () => void;
  expandLabel: string;
  collapseLabel: string;
  className?: string;
  children: ReactNode;
  sectionProps?: React.HTMLAttributes<HTMLElement>;
}

/**
 * Tool panel for Plan and Learn: a collapsible bottom sheet on phones, a full-height side panel
 * on tablets and desktops (the map stays visible next to it).
 */
export function PanelShell({
  label,
  testId,
  title,
  icon,
  actions,
  pinned,
  open,
  onToggle,
  expandLabel,
  collapseLabel,
  className = '',
  children,
  sectionProps,
}: Props) {
  return (
    <section
      aria-label={label}
      data-testid={testId}
      {...sectionProps}
      className={`panel pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-sheet shadow-sheet motion-safe:animate-sheet-in md:inset-y-3 md:right-auto md:left-3 md:w-[26rem] md:rounded-card md:shadow-float ${
        open ? 'max-h-[62%] md:max-h-none' : ''
      } ${className}`}
    >
      <header className="flex items-center gap-2 border-b border-border py-2 pr-2 pl-4">
        {icon && <span className="text-accent-text">{icon}</span>}
        <h1 className="flex-1 truncate text-lg font-bold tracking-tight">{title}</h1>
        {actions}
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          aria-label={open ? collapseLabel : expandLabel}
          className="btn btn-ghost btn-icon"
        >
          {open ? <IconChevronDown size={22} /> : <IconChevronUp size={22} />}
        </button>
      </header>
      {pinned}
      {open && (
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
      )}
    </section>
  );
}
