export type AvailabilityStatus = "full" | "confirm" | "busy";
export type AvailabilityDisplayStatus = AvailabilityStatus | "unset";
export type AvailabilityMap = Record<string, AvailabilityStatus>;

export const AVAILABILITY_STATUS_FLOW: AvailabilityStatus[] = [
  "full",
  "confirm",
  "busy",
];

export const canEditAvailability = (role: string, saved: boolean) =>
  role === "manager" || !saved;

export const rotateAvailabilityStatus = (
  availability: AvailabilityMap,
  cellKey: string,
): AvailabilityMap => {
  const active = availability[cellKey];

  if (!active) {
    return { ...availability, [cellKey]: "full" };
  }

  if (active === "busy") {
    const next = { ...availability };
    delete next[cellKey];
    return next;
  }

  const activeIndex = AVAILABILITY_STATUS_FLOW.indexOf(active);
  return {
    ...availability,
    [cellKey]: AVAILABILITY_STATUS_FLOW[activeIndex + 1],
  };
};
