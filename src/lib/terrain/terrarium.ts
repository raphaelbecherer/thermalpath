/**
 * Decode an elevation (metres) from a Terrarium-encoded RGB pixel.
 * See https://github.com/tilezen/joerd/blob/master/docs/formats.md#terrarium
 */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}
