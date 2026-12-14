import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectTimeSlot } from "./timeSelection.ts";

describe("selectTimeSlot", () => {
  it("uses the first click as the start of a selection", () => {
    assert.deepEqual(
      selectTimeSlot({ startTime: "", endTime: "" }, "09:00", "09:30"),
      { startTime: "09:00", endTime: "", complete: false },
    );
  });

  it("completes an inclusive range with the second click", () => {
    assert.deepEqual(
      selectTimeSlot({ startTime: "09:00", endTime: "" }, "10:00", "10:30"),
      { startTime: "09:00", endTime: "10:30", complete: true },
    );
  });

  it("accepts the two clicks in reverse order", () => {
    assert.deepEqual(
      selectTimeSlot({ startTime: "10:00", endTime: "" }, "09:00", "09:30"),
      { startTime: "09:00", endTime: "10:30", complete: true },
    );
  });

  it("starts a new selection after a completed range", () => {
    assert.deepEqual(
      selectTimeSlot(
        { startTime: "09:00", endTime: "10:30" },
        "11:00",
        "11:30",
      ),
      { startTime: "11:00", endTime: "", complete: false },
    );
  });
});
