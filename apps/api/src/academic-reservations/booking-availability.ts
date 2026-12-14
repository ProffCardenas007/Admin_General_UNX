export type ReservationInterval = {
  startAt: Date;
  endAt: Date;
};

export function countOverlappingReservations(
  reservations: ReservationInterval[],
  startAt: Date,
  endAt: Date,
) {
  return reservations.filter(
    (reservation) =>
      reservation.startAt < endAt && reservation.endAt > startAt,
  ).length;
}

export function availableResourceUnits(
  quantity: number,
  reservations: ReservationInterval[],
  startAt: Date,
  endAt: Date,
) {
  return Math.max(
    0,
    quantity - countOverlappingReservations(reservations, startAt, endAt),
  );
}

export function maxConcurrentReservations(
  reservations: ReservationInterval[],
) {
  const events = reservations.flatMap((reservation) => [
    { time: reservation.startAt.getTime(), delta: 1 },
    { time: reservation.endAt.getTime(), delta: -1 },
  ]);
  events.sort((left, right) => left.time - right.time || left.delta - right.delta);

  let concurrent = 0;
  let maximum = 0;
  for (const event of events) {
    concurrent += event.delta;
    maximum = Math.max(maximum, concurrent);
  }
  return maximum;
}
