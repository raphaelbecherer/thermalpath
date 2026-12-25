import {
  dateText,
  decimal,
  durationText,
  hh,
  hourSpan,
  hourSpans,
  hoursMinutes,
  rounded,
} from '../../src/lib/format';

describe('format', () => {
  it('hours and spans: an hour lasts until the next full hour', () => {
    expect(hh(8)).toBe('08:00');
    expect(hourSpan(12, 16)).toBe('12:00–17:00');
    expect(hourSpans([14])).toBe('14:00–15:00');
    expect(hourSpans([16, 17, 10, 18, 17])).toBe('10:00–11:00, 16:00–19:00');
    expect(hourSpans([])).toBe('');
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

  it('formats local dates without shifting the day', () => {
    expect(dateText('2026-06-19', 'en-GB', { weekday: 'long' })).toBe('Friday');
    expect(dateText('2026-06-19', 'de', { weekday: 'long', day: 'numeric', month: 'long' })).toBe(
      'Freitag, 19. Juni',
    );
  });
});
