import type { ReactNode } from 'react';

/** One figure with its label above and its unit beside it, for rows and grids of figures. */
export function Metric({
  label,
  value,
  unit,
  sub,
  size = 'md',
  loading = false,
  testId,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** The value is on its way: a placeholder stands in for it. */
  loading?: boolean;
  testId?: string;
}) {
  const type =
    size === 'lg'
      ? 'text-[1.625rem] leading-8'
      : size === 'md'
        ? 'text-lg leading-6'
        : 'text-[0.9375rem] leading-5';
  return (
    <div data-testid={testId} className="min-w-0">
      <dt className="truncate text-xs text-muted">{label}</dt>
      <dd className="mt-0.5">
        {loading ? (
          <span className={`block ${type}`}>
            <span className="skeleton inline-block h-[0.8em] w-[3.2em] align-middle" />
          </span>
        ) : (
          <span className={`num font-semibold whitespace-nowrap ${type}`}>
            {value}
            {unit && (
              <span className="ml-[0.2em] text-[0.72em] font-medium tracking-normal text-muted">
                {unit}
              </span>
            )}
          </span>
        )}
        {sub && <span className="mt-0.5 block text-xs leading-snug text-subtle">{sub}</span>}
      </dd>
    </div>
  );
}
