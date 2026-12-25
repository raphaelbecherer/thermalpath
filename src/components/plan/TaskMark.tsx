import { IconFlag } from '../ui/icons';

export type MarkKind = 'launch' | 'turnpoint' | 'goal' | 'thermal';

/** Symbol of a task point, the same as on the map; `n` numbers the turnpoints. */
export function TaskMark({
  kind,
  n,
  empty = false,
  className = '',
}: {
  kind: MarkKind;
  n?: number;
  /** Not set yet. */
  empty?: boolean;
  className?: string;
}) {
  const box = `flex size-6 shrink-0 items-center justify-center rounded-full ${className}`;
  if (kind === 'thermal')
    return (
      <span aria-hidden className={box}>
        <span className="size-3 rounded-full bg-route shadow-[0_0_0_3px_var(--color-surface)]" />
      </span>
    );
  if (empty)
    return (
      <span
        aria-hidden
        className={`${box} bg-surface text-2xs font-semibold text-subtle tabular-nums shadow-[inset_0_0_0_1.5px_var(--color-border-strong)]`}
      >
        {kind === 'goal' ? <IconFlag size={13} strokeWidth={2.25} /> : kind === 'turnpoint' && n}
      </span>
    );
  return (
    <span
      aria-hidden
      className={`${box} bg-text text-2xs font-semibold text-surface tabular-nums shadow-[0_0_0_3px_var(--color-surface)]`}
    >
      {kind === 'launch' ? (
        <span className="size-2 rounded-full bg-surface" />
      ) : kind === 'goal' ? (
        <IconFlag size={13} strokeWidth={2.5} />
      ) : (
        n
      )}
    </span>
  );
}
