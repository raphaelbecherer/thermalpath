import { decodeTerrarium } from '../../src/lib/terrain/terrarium';

describe('decodeTerrarium', () => {
  it('decodes sea level', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
  });
  it('decodes a typical alpine elevation', () => {
    // 1838 m (e.g. Feuerkogel area) => 32768 + 1838 = 34606 = 135*256 + 46
    expect(decodeTerrarium(135, 46, 0)).toBe(1838);
  });
  it('handles fractional blue channel', () => {
    expect(decodeTerrarium(128, 0, 128)).toBe(0.5);
  });
});
