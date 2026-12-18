import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  layoutScheduleEvents,
  scheduleGridSlots,
  scheduleWeekStarts,
} from "./scheduleWeekUtils.ts";

const CURRENT_DATE = new Date(2026, 11, 18, 12);

describe("class schedule weeks", () => {
  it("includes the current week when there are no assigned classes", () => {
    assert.deepEqual(scheduleWeekStarts([], CURRENT_DATE), ["2026-12-14"]);
  });

  it("keeps the current week alongside weeks that contain classes", () => {
    assert.deepEqual(
      scheduleWeekStarts(
        ["2026-12-02", "2026-12-21", "2026-12-23"],
        CURRENT_DATE,
      ),
      ["2026-11-30", "2026-12-14", "2026-12-21"],
    );
  });
});

describe("class schedule grid", () => {
  it("covers the same 7:00 am to 11:00 pm range in half-hour slots", () => {
    const slots = scheduleGridSlots();

    assert.equal(slots.length, 32);
    assert.equal(slots[0], 7 * 60);
    assert.equal(slots.at(-1), 22 * 60 + 30);
  });

  it("places overlapping classes side by side and reuses free columns", () => {
    const placements = layoutScheduleEvents([
      { id: "a", startTime: "08:00", endTime: "10:00" },
      { id: "b", startTime: "09:00", endTime: "11:00" },
      { id: "c", startTime: "10:00", endTime: "12:00" },
      { id: "d", startTime: "13:00", endTime: "14:00" },
    ]);

    assert.deepEqual(
      placements.map(({ item, column, columnCount }) => ({
        id: item.id,
        column,
        columnCount,
      })),
      [
        { id: "a", column: 0, columnCount: 2 },
        { id: "b", column: 1, columnCount: 2 },
        { id: "c", column: 0, columnCount: 2 },
        { id: "d", column: 0, columnCount: 1 },
      ],
    );
  });

  it("preserves a class ending in the middle of an hour", () => {
    const [placement] = layoutScheduleEvents([
      { id: "half-hour", startTime: "08:00", endTime: "10:30" },
    ]);

    assert.equal(placement.startMinutes, 8 * 60);
    assert.equal(placement.endMinutes, 10 * 60 + 30);
  });

  it("places an incidence beside an overlapping class", () => {
    const placements = layoutScheduleEvents([
      {
        kind: "class",
        startTime: "08:00",
        endTime: "10:30",
      },
      {
        kind: "incidence",
        startTime: "09:00",
        endTime: "10:00",
      },
    ]);

    assert.deepEqual(
      placements.map(({ item, column, columnCount }) => ({
        kind: item.kind,
        column,
        columnCount,
      })),
      [
        { kind: "class", column: 0, columnCount: 2 },
        { kind: "incidence", column: 1, columnCount: 2 },
      ],
    );
  });
});
