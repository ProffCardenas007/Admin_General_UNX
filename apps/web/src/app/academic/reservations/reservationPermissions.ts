type ReleasableReservation = {
  isMine: boolean;
  startAt: string;
};

export function canReleaseReservation(
  reservation: ReleasableReservation,
  canManage: boolean,
  now = new Date(),
) {
  return (reservation.isMine || canManage) && new Date(reservation.startAt) > now;
}
