export type DayOccupancy = "free" | "partial" | "full";

type ReservationInterval = {
  startAt: string;
  endAt: string;
};

const DAY_START_HOUR = 8;
const DAY_END_HOUR = 20;
const SLOT_MINUTES = 30;

export function getDayOccupancy(
  date: string,
  reservations: ReservationInterval[],
): DayOccupancy {
  const dayStart = new Date(`${date}T${String(DAY_START_HOUR).padStart(2, "0")}:00:00`);
  const slotCount = ((DAY_END_HOUR - DAY_START_HOUR) * 60) / SLOT_MINUTES;
  let occupiedSlots = 0;

  for (let index = 0; index < slotCount; index += 1) {
    const slotStart = new Date(dayStart.getTime() + index * SLOT_MINUTES * 60 * 1000);
    const slotEnd = new Date(slotStart.getTime() + SLOT_MINUTES * 60 * 1000);
    const occupied = reservations.some(
      (reservation) =>
        new Date(reservation.startAt) < slotEnd &&
        new Date(reservation.endAt) > slotStart,
    );

    if (occupied) {
      occupiedSlots += 1;
    }
  }

  if (occupiedSlots === 0) {
    return "free";
  }
  return occupiedSlots === slotCount ? "full" : "partial";
}
