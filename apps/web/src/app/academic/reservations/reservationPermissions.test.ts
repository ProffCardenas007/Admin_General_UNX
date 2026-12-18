import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReleaseReservation } from "./reservationPermissions.ts";

const NOW = new Date("2026-12-18T12:00:00");
const FUTURE = "2026-12-18T13:00:00";
const STARTED = "2026-12-18T11:00:00";

describe("material reservation release permissions", () => {
  it("lets the owner release a future reservation", () => {
    assert.equal(
      canReleaseReservation({ isMine: true, startAt: FUTURE }, false, NOW),
      true,
    );
  });

  it("lets reservation managers release another user's future reservation", () => {
    assert.equal(
      canReleaseReservation({ isMine: false, startAt: FUTURE }, true, NOW),
      true,
    );
  });

  it("does not let another regular user release the reservation", () => {
    assert.equal(
      canReleaseReservation({ isMine: false, startAt: FUTURE }, false, NOW),
      false,
    );
  });

  it("does not release a reservation that already started", () => {
    assert.equal(
      canReleaseReservation({ isMine: true, startAt: STARTED }, true, NOW),
      false,
    );
  });
});
