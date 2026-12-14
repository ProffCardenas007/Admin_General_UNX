// Horario en que se pueden apartar los cubículos, en la hora local de las sedes.
const TIME_ZONE = 'America/Mexico_City';
const OPENING_MINUTES = 8 * 60;
const CLOSING_MINUTES = 20 * 60;
const SLOT_MINUTES = 30;

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function localParts(date: Date) {
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function isWithinCubicleHours(startAt: Date, endAt: Date) {
  const start = localParts(startAt);
  const end = localParts(endAt);
  return (
    start.day === end.day &&
    start.minutes >= OPENING_MINUTES &&
    end.minutes <= CLOSING_MINUTES &&
    start.minutes % SLOT_MINUTES === 0 &&
    end.minutes % SLOT_MINUTES === 0
  );
}

export function weeklyIntervals(startAt: Date, endAt: Date, weeks: number) {
  const week = 7 * 24 * 60 * 60 * 1000;
  return Array.from({ length: weeks }, (_, index) => ({
    startAt: new Date(startAt.getTime() + index * week),
    endAt: new Date(endAt.getTime() + index * week),
  }));
}
