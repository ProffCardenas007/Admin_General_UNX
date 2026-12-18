import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canEditAvailability,
  rotateAvailabilityStatus,
  type AvailabilityMap,
} from "./availability.ts";

describe("availability color cycle", () => {
  it("cycles gray, green, yellow, red and back to gray", () => {
    const key = "Lunes-7:00 am";
    let availability: AvailabilityMap = {};

    availability = rotateAvailabilityStatus(availability, key);
    assert.equal(availability[key], "full");

    availability = rotateAvailabilityStatus(availability, key);
    assert.equal(availability[key], "confirm");

    availability = rotateAvailabilityStatus(availability, key);
    assert.equal(availability[key], "busy");

    availability = rotateAvailabilityStatus(availability, key);
    assert.equal(availability[key], undefined);
  });

  it("does not change other cells when one returns to gray", () => {
    const availability: AvailabilityMap = {
      "Lunes-7:00 am": "busy",
      "Martes-8:00 am": "full",
    };

    assert.deepEqual(rotateAvailabilityStatus(availability, "Lunes-7:00 am"), {
      "Martes-8:00 am": "full",
    });
  });
});

describe("saved availability permissions", () => {
  it("allows the first capture for every teaching role", () => {
    assert.equal(canEditAvailability("worker", false), true);
    assert.equal(canEditAvailability("lead", false), true);
  });

  it("locks saved availability except for management", () => {
    assert.equal(canEditAvailability("worker", true), false);
    assert.equal(canEditAvailability("lead", true), false);
    assert.equal(canEditAvailability("manager", true), true);
  });
});
