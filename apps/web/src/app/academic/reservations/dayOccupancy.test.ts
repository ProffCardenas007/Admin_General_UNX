import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDayOccupancy } from "./dayOccupancy.ts";

const DATE = "2026-12-18";

describe("material reservation day occupancy", () => {
  it("marks a day without reservations as free", () => {
    assert.equal(getDayOccupancy(DATE, []), "free");
  });

  it("marks a day with some occupied slots as partial", () => {
    assert.equal(
      getDayOccupancy(DATE, [
        {
          startAt: `${DATE}T10:00:00`,
          endAt: `${DATE}T11:30:00`,
        },
      ]),
      "partial",
    );
  });

  it("marks a day with every visible slot occupied as full", () => {
    assert.equal(
      getDayOccupancy(DATE, [
        {
          startAt: `${DATE}T08:00:00`,
          endAt: `${DATE}T14:00:00`,
        },
        {
          startAt: `${DATE}T14:00:00`,
          endAt: `${DATE}T20:00:00`,
        },
      ]),
      "full",
    );
  });

  it("ignores reservations outside the visible schedule", () => {
    assert.equal(
      getDayOccupancy(DATE, [
        {
          startAt: `${DATE}T06:00:00`,
          endAt: `${DATE}T07:00:00`,
        },
      ]),
      "free",
    );
  });
});
