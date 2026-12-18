import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classScheduleColor } from "./classScheduleColors.ts";

describe("class schedule colors", () => {
  it("uses the same color for every course in the same family", () => {
    const first = classScheduleColor("Integral 1VA");
    const second = classScheduleColor("Integral 3B");

    assert.equal(first.key, "integral");
    assert.equal(second.key, "integral");
    assert.equal(first.className, second.className);
  });

  it("uses distinct colors for the main class families", () => {
    const colors = [
      classScheduleColor("Integral 1VA").className,
      classScheduleColor("Exponencial 1A").className,
      classScheduleColor("Asesorías Matemáticas").className,
      classScheduleColor("Taller PAA").className,
    ];

    assert.equal(new Set(colors).size, colors.length);
  });

  it("normalizes accents and regularization aliases", () => {
    assert.equal(classScheduleColor("Asesorías Español").key, "asesorias");
    assert.equal(classScheduleColor("Regularización A").key, "regularizacion");
    assert.equal(classScheduleColor("Reg. Matemáticas").key, "regularizacion");
  });

  it("keeps a stable fallback color for unlisted families", () => {
    const first = classScheduleColor("Acel Lect");
    const second = classScheduleColor("Acel Lectura");

    assert.equal(first.key, second.key);
    assert.equal(first.className, second.className);
  });
});
