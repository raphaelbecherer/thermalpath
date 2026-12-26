/** Something is under way; the text beside it says what. */
export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="block shrink-0 rounded-full border-2 border-border-strong border-t-text motion-safe:animate-spin"
    />
  );
}
