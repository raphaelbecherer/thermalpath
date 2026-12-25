/**
 * Pretend the window has this width: the layout asks `matchMedia`, and jsdom answers as a
 * 1024 px window. Undo with `vi.unstubAllGlobals()`.
 */
export function mockViewport(width: number): void {
  vi.stubGlobal('matchMedia', (media: string) => {
    const min = /\(min-width:\s*(\d+)px\)/.exec(media);
    return {
      media,
      matches: min ? width >= Number(min[1]) : false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  });
}
