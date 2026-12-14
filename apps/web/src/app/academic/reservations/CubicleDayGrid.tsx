type GridResource = { id: string; name: string };

type GridReservation = {
  id: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  isMine: boolean;
  className?: string;
  reservedBy?: string;
};

type Props = {
  date: string;
  resources: GridResource[];
  reservations: GridReservation[];
  selection: { resourceId: string; startTime: string; endTime: string };
  onPick: (resourceId: string, startTime: string, endTime: string) => void;
};

// Bloques de media hora de 8:00 a 20:00; el último valor es la hora de cierre.
export const HALF_HOURS = Array.from({ length: 25 }, (_, index) => {
  const minutes = 8 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 === 0 ? "00" : "30"}`;
});

export default function CubicleDayGrid({ date, resources, reservations, selection, onPick }: Props) {
  const now = new Date();

  return (
    <div className="mt-5 max-h-[34rem] overflow-auto rounded-xl border border-[var(--line)] bg-white">
      <table className="w-full min-w-[560px] table-fixed border-collapse text-xs">
        <thead className="sticky top-0 bg-white">
          <tr>
            <th className="w-16 border-b border-[var(--line)] px-2 py-2 text-left">Hora</th>
            {resources.map((resource) => (
              <th key={resource.id} className="border-b border-l border-[var(--line)] px-2 py-2">
                {resource.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {HALF_HOURS.slice(0, -1).map((time, index) => {
            const end = HALF_HOURS[index + 1];
            const slotStart = new Date(`${date}T${time}:00`);
            const slotEnd = new Date(`${date}T${end}:00`);
            return (
              <tr key={time}>
                <th className="border-b border-[var(--line)] px-2 text-left font-medium text-[var(--ink-muted)]">
                  {time}
                </th>
                {resources.map((resource) => {
                  const booking = reservations.find(
                    (item) =>
                      item.resourceId === resource.id &&
                      new Date(item.startAt) < slotEnd &&
                      new Date(item.endAt) > slotStart,
                  );
                  const selected =
                    selection.resourceId === resource.id &&
                    (selection.endTime
                      ? time >= selection.startTime && time < selection.endTime
                      : time === selection.startTime);
                  return (
                    <td key={resource.id} className="h-8 border-b border-l border-[var(--line)] p-0.5">
                      {booking ? (
                        <div
                          className={`truncate rounded px-2 py-1.5 ${
                            booking.isMine ? "bg-indigo-100 text-indigo-900" : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {booking.isMine
                            ? booking.className || "Tu reserva"
                            : booking.reservedBy || "Ocupado"}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={slotStart <= now}
                          onClick={() => onPick(resource.id, time, end)}
                          aria-label={`Apartar ${resource.name} a las ${time}`}
                          aria-pressed={selected}
                          className={`h-full w-full rounded ${
                            selected ? "bg-emerald-200" : "hover:bg-emerald-50"
                          } disabled:cursor-not-allowed disabled:bg-[var(--background)]`}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
