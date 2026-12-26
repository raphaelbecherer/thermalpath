import {
  clock,
  dateText,
  decimal,
  distanceParts,
  durationText,
  grouped,
  hh,
  hourSpan,
  hourSpans,
  hoursMinutes,
  rounded,
  signed,
} from '../../src/lib/format';

describe('format', () => {
  it('hours and spans: an hour lasts until the next full hour', () => {
    expect(hh(8)).toBe('08:00');
    expect(hourSpan(12, 16)).toBe('12:00–17:00');
    expect(hourSpans([14])).toBe('14:00–15:00');
    expect(hourSpans([16, 17, 10, 18, 17])).toBe('10:00–11:00, 16:00–19:00');
    expect(hourSpans([])).toBe('');
  });

  it('distances change from metres to kilometres without "1000 m"', () => {
    const text = (m: number, lang = 'en') => Object.values(distanceParts(m, lang)).join(' ');
    expect(text(4)).toBe('0 m');
    expect(text(563)).toBe('560 m');
    expect(text(994)).toBe('990 m');
    expect(text(996)).toBe('1.0 km');
    expect(text(2440, 'de')).toBe('2,4 km');
    expect(text(9940)).toBe('9.9 km');
    expect(text(9960)).toBe('10 km');
    expect(text(12_400)).toBe('12 km');
    expect(text(NaN)).toBe('– km');
  });

  it('decimals follow the language', () => {
    expect(decimal(2.14, 1, 'en')).toBe('2.1');
    expect(decimal(2.14, 1, 'de')).toBe('2,1');
    expect(decimal(1234.5, 1, 'de')).toBe('1234,5');
    expect(decimal(NaN, 1, 'en')).toBe('–');
  });

  it('rounds to steps and never shows minus zero', () => {
    expect(rounded(2484, 10)).toBe('2480');
    expect(rounded(-0.2)).toBe('0');
    expect(rounded(NaN)).toBe('–');
  });

  it('writes time spans in the unit that fits', () => {
    expect([45, 59.6, 720, 3599, 3600, 7501].map(durationText)).toEqual([
      '45 s',
      '1 min',
      '12 min',
      '1:00 h',
      '1:00 h',
      '2:05 h',
    ]);
    expect(durationText(NaN)).toBe('–');
    expect(hoursMinutes(540)).toBe('0:09');
  });

  it('groups only figures with five digits or more', () => {
    expect(grouped(9874, 10, 'en')).toBe('9870');
    expect(grouped(10_234, 10, 'en')).toBe('10,230');
    expect(grouped(10_234, 10, 'de')).toBe('10.230');
    expect(grouped(NaN, 10, 'en')).toBe('–');
  });

  it('writes rates with their sign', () => {
    expect(signed(2.14, 1, 'en')).toBe('+2.1');
    expect(signed(-1.36, 1, 'de')).toBe('−1,4');
    expect(signed(-0.04, 1, 'en')).toBe('0.0');
    expect(signed(NaN, 1, 'en')).toBe('–');
  });

  it('writes clock times at the place, also across midnight', () => {
    const ms = Date.parse('2026-07-15T22:30:00Z');
    expect(clock(ms, 7200)).toBe('00:30');
    expect(clock(ms, 0)).toBe('22:30');
    expect(clock(ms, -12600)).toBe('19:00');
    expect(clock(NaN, 0)).toBe('–');
  });

  it('formats local dates without shifting the day', () => {
    expect(dateText('2026-06-19', 'en-GB', { weekday: 'long' })).toBe('Friday');
    expect(dateText('2026-06-19', 'de', { weekday: 'long', day: 'numeric', month: 'long' })).toBe(
      'Freitag, 19. Juni',
    );
  });
});
