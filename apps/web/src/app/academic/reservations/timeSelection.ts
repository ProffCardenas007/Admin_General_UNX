export type TimeSelection = {
  startTime: string;
  endTime: string;
};

export type TimeSelectionResult = TimeSelection & {
  complete: boolean;
};

function addHalfHour(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  const totalMinutes = hours * 60 + minutes + 30;
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

export function selectTimeSlot(
  current: TimeSelection,
  slotStart: string,
  slotEnd: string,
): TimeSelectionResult {
  if (!current.startTime || current.endTime) {
    return { startTime: slotStart, endTime: "", complete: false };
  }

  const firstSlotEnd = addHalfHour(current.startTime);
  return {
    startTime: current.startTime < slotStart ? current.startTime : slotStart,
    endTime: firstSlotEnd > slotEnd ? firstSlotEnd : slotEnd,
    complete: true,
  };
}
