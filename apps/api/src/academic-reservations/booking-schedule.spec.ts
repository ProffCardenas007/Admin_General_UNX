import { isWithinCubicleHours, weeklyIntervals } from './booking-schedule';

// Ciudad de México está en UTC-6 todo el año.
const at = (time: string) => new Date(`2026-12-15T${time}:00-06:00`);

describe('cubicle booking schedule', () => {
  it('accepts half-hour blocks between 8:00 and 20:00', () => {
    expect(isWithinCubicleHours(at('08:00'), at('08:30'))).toBe(true);
    expect(isWithinCubicleHours(at('19:00'), at('20:00'))).toBe(true);
  });

  it('rejects times outside opening hours or off the half hour', () => {
    expect(isWithinCubicleHours(at('07:30'), at('08:30'))).toBe(false);
    expect(isWithinCubicleHours(at('19:30'), at('20:30'))).toBe(false);
    expect(isWithinCubicleHours(at('09:15'), at('10:00'))).toBe(false);
  });

  it('repeats the same time every week', () => {
    const intervals = weeklyIntervals(at('09:00'), at('10:00'), 3);
    expect(intervals.map((item) => item.startAt.toISOString())).toEqual([
      '2026-12-15T15:00:00.000Z',
      '2026-12-22T15:00:00.000Z',
      '2026-12-29T15:00:00.000Z',
    ]);
  });
});
