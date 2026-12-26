import type { ReactNode } from 'react';

const SIZE = { md: '', lg: 'hud-value-lg', xl: 'hud-value-xl' } as const;

/** One figure of the in-flight display. The value and its unit read as one, "560 m"; "–" is none. */
export function Figure({
  label,
  value,
  unit,
  size = 'md',
  children,
  testId,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  size?: keyof typeof SIZE;
  /** Shown under the value. */
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <dt className="hud-label">{label}</dt>
      <dd>
        <span className={`hud-value block ${SIZE[size]}`}>
          {value}
          {unit && value !== '–' && <span className="hud-unit"> {unit}</span>}
        </span>
        {children}
      </dd>
    </div>
  );
}
