/** Visual on/off switch inside a toggle button (the button carries aria-pressed). */
export function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`relative inline-flex h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${
        on ? 'bg-primary' : 'bg-raised-2 shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
      }`}
    >
      <span
        className={`absolute top-[3px] left-[3px] size-[18px] rounded-full transition-transform duration-200 ${
          on ? 'translate-x-4 bg-on-primary' : 'bg-border-strong'
        }`}
      />
    </span>
  );
}
