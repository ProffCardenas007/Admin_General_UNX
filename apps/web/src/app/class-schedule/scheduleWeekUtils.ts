const DAY_IN_MS = 86_400_000;

export const SCHEDULE_GRID_START_MINUTES = 7 * 60;
export const SCHEDULE_GRID_END_MINUTES = 23 * 60;
export const SCHEDULE_GRID_SLOT_MINUTES = 30;

type ScheduleEvent = {
  startTime: string;
  endTime: string;
};

export type ScheduleGridPlacement<T> = {
  item: T;
  startMinutes: number;
  endMinutes: number;
  column: number;
  columnCount: number;
};

export function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

export function dateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(value: Date, days: number) {
  return new Date(value.getTime() + days * DAY_IN_MS);
}

export function mondayKey(value: string) {
  const date = dateFromKey(value);
  const dayOffset = (date.getDay() + 6) % 7;
  return dateKey(addDays(date, -dayOffset));
}

export function scheduleWeekStarts(classDates: string[], currentDate = new Date()) {
  return [
    ...new Set([
      mondayKey(dateKey(currentDate)),
      ...classDates.map((classDate) => mondayKey(classDate)),
    ]),
  ].sort();
}

export function scheduleGridSlots() {
  const slots: number[] = [];
  for (
    let minutes = SCHEDULE_GRID_START_MINUTES;
    minutes < SCHEDULE_GRID_END_MINUTES;
    minutes += SCHEDULE_GRID_SLOT_MINUTES
  ) {
    slots.push(minutes);
  }
  return slots;
}

export function scheduleTimeToMinutes(value: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  return hours * 60 + minutes;
}

export function layoutScheduleEvents<T extends ScheduleEvent>(
  events: T[],
): ScheduleGridPlacement<T>[] {
  const normalized = events
    .map((item) => {
      const start = scheduleTimeToMinutes(item.startTime);
      const end = scheduleTimeToMinutes(item.endTime);
      if (
        start === null ||
        end === null ||
        end <= start ||
        end <= SCHEDULE_GRID_START_MINUTES ||
        start >= SCHEDULE_GRID_END_MINUTES
      ) {
        return null;
      }

      return {
        item,
        startMinutes: Math.max(start, SCHEDULE_GRID_START_MINUTES),
        endMinutes: Math.min(end, SCHEDULE_GRID_END_MINUTES),
      };
    })
    .filter((event): event is NonNullable<typeof event> => event !== null)
    .sort(
      (left, right) =>
        left.startMinutes - right.startMinutes ||
        left.endMinutes - right.endMinutes,
    );

  const clusters: typeof normalized[] = [];
  let currentCluster: typeof normalized = [];
  let currentClusterEnd = -1;

  normalized.forEach((event) => {
    if (currentCluster.length === 0 || event.startMinutes < currentClusterEnd) {
      currentCluster.push(event);
      currentClusterEnd = Math.max(currentClusterEnd, event.endMinutes);
      return;
    }

    clusters.push(currentCluster);
    currentCluster = [event];
    currentClusterEnd = event.endMinutes;
  });

  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  return clusters.flatMap((cluster) => {
    const columnEnds: number[] = [];
    const placed = cluster.map((event) => {
      let column = columnEnds.findIndex(
        (columnEnd) => columnEnd <= event.startMinutes,
      );
      if (column === -1) {
        column = columnEnds.length;
      }
      columnEnds[column] = event.endMinutes;
      return { ...event, column };
    });

    return placed.map((event) => ({
      ...event,
      columnCount: columnEnds.length,
    }));
  });
}
