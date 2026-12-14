import {
  availableResourceUnits,
  countOverlappingReservations,
  maxConcurrentReservations,
} from './booking-availability';

const interval = (startAt: string, endAt: string) => ({
  startAt: new Date(startAt),
  endAt: new Date(endAt),
});

describe('resource booking availability', () => {
  it('does not count reservations that only touch the requested interval boundary', () => {
    const reservations = [
      interval('2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z'),
    ];

    expect(
      countOverlappingReservations(
        reservations,
        new Date('2026-12-10T10:00:00Z'),
        new Date('2026-12-10T11:00:00Z'),
      ),
    ).toBe(0);
  });

  it('allows booking while any resource units remain free', () => {
    const reservations = [
      interval('2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z'),
      interval('2026-12-10T09:30:00Z', '2026-12-10T10:30:00Z'),
    ];

    expect(
      availableResourceUnits(
        3,
        reservations,
        new Date('2026-12-10T09:45:00Z'),
        new Date('2026-12-10T10:15:00Z'),
      ),
    ).toBe(1);
    expect(
      availableResourceUnits(
        2,
        reservations,
        new Date('2026-12-10T09:45:00Z'),
        new Date('2026-12-10T10:15:00Z'),
      ),
    ).toBe(0);
  });

  it('calculates maximum concurrent bookings for safe inventory changes', () => {
    const reservations = [
      interval('2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z'),
      interval('2026-12-10T09:30:00Z', '2026-12-10T10:30:00Z'),
      interval('2026-12-10T10:30:00Z', '2026-12-10T11:00:00Z'),
    ];

    expect(maxConcurrentReservations(reservations)).toBe(2);
  });
});
