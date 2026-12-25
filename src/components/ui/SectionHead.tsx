import type { ReactNode } from 'react';

/** Heading of a panel section, with a value or a small action at its end. */
export function SectionHead({
  id,
  title,
  children,
}: {
  id?: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3">
      <h2 id={id} className="min-w-0 truncate text-base leading-6 font-semibold">
        {title}
      </h2>
      {children}
    </div>
  );
}
