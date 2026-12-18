import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRolGeneral,
  buildRoomGrid,
  calendarRooms,
  classesInCalendar,
  daysLabel,
  isLongCourse,
  roomColumn,
  type RoleClass,
} from "./roleViewUtils.ts";

function session(overrides: Partial<RoleClass>): RoleClass {
  return {
    classDate: "2026-09-07",
    startTime: "08:00:00",
    endTime: "10:30:00",
    courseName: "Integral 1A",
    subjectName: "Matemáticas",
    teacherName: "Rafael Silva",
    classroom: "Aula 2",
    ...overrides,
  };
}

describe("role view rooms", () => {
  it("assigns the sede from the room name", () => {
    assert.equal(roomColumn("Aula 1").sede, "Piso 1");
    assert.equal(roomColumn("Aula 5").sede, "Piso 1");
    assert.equal(roomColumn("Aula 6").sede, "Piso 2");
    assert.equal(roomColumn("Aula 10").sede, "Piso 2");
    assert.equal(roomColumn("Sala 3").sede, "Virtual");
    assert.equal(roomColumn("Área 3").sede, "Piso 1");
    assert.equal(roomColumn("Patio").sede, "Otras");
  });

  it("treats Área 3 and Aula 3 as the same column and sorts physical rooms before virtual", () => {
    assert.equal(roomColumn("Área 3").key, roomColumn("Aula 3").key);
    const rooms = calendarRooms([
      session({ classroom: "Sala 2" }),
      session({ classroom: "Aula 10" }),
      session({ classroom: "Aula 2" }),
      session({ classroom: "Aula 2" }),
    ]);
    assert.deepEqual(
      rooms.map((room) => room.label),
      ["Aula 2", "Aula 10", "Sala 2"],
    );
  });
});

describe("role view calendar and Rol General", () => {
  it("keeps only the sessions of the selected calendar", () => {
    const rows = [session({ classDate: "2026-09-07" }), session({ classDate: "2026-12-14" })];
    assert.equal(classesInCalendar(rows, "2027A").length, 1);
  });

  it("places weekday sessions by time block, week and room, and counts the ones outside the blocks", () => {
    const { blocks, outsideBlocks } = buildRolGeneral([
      session({ classDate: "2026-09-07" }),
      session({ classDate: "2026-09-08" }),
      session({ classDate: "2026-09-14", teacherName: "Alejandro Cárdenas" }),
      session({ startTime: "13:30:00", endTime: "14:00:00", courseName: "Asesorías" }),
      session({ classDate: "2026-09-12" }),
    ]);

    const morning = blocks[0];
    assert.equal(morning.rows.length, 2);
    assert.equal(morning.rows[0].weekStart, "2026-09-07");
    assert.equal(morning.rows[0].cells.get("A2")?.length, 1);
    assert.equal(morning.rows[1].cells.get("A2")?.[0].teacherName, "Alejandro Cárdenas");
    assert.equal(blocks[1].rows.length, 0);
    assert.equal(outsideBlocks, 1);
  });

  it("uses the covering teacher when there is one", () => {
    const { blocks } = buildRolGeneral([session({ effectiveTeacherName: "Jorge Sánchez" })]);
    assert.equal(blocks[0].rows[0].cells.get("A2")?.[0].teacherName, "Jorge Sánchez");
  });
});

describe("Rol General only shows long courses", () => {
  it("tells long courses from regularizaciones, asesorías and talleres", () => {
    ["Integral 1A", "Exponencial 1VA", "Radical 2B", "50+ 1A", "EXANI // Sep 7 1VA", "Absoluto A"].forEach((name) =>
      assert.equal(isLongCourse(name), true, name),
    );
    ["Regularización Geometría", "Regularizacion 1", "Reg. 2", "Asesorías PAA", "Asesorias Mat.", "Taller de Comprensión de Textos 3"].forEach(
      (name) => assert.equal(isLongCourse(name), false, name),
    );
  });

  it("leaves out short classes and classes that start at a block time but last less", () => {
    const { blocks, outsideBlocks } = buildRolGeneral([
      session({ classroom: "Aula 2" }),
      session({ classroom: "Aula 9", startTime: "11:00:00", endTime: "12:30:00", courseName: "Regularización Geometría" }),
      session({ classroom: "Aula 3", startTime: "11:00:00", endTime: "12:30:00", courseName: "Curso corto" }),
      session({ classroom: "Aula 4", startTime: "11:00:00", endTime: "13:30:00", courseName: "Asesorías PAA" }),
    ]);
    assert.equal(blocks[0].rows[0].cells.size, 1);
    assert.equal(blocks[1].rows.length, 0);
    assert.equal(outsideBlocks, 3);
  });
});

describe("role view room grid", () => {
  it("merges a class repeated on several days into one card", () => {
    const rows = [
      session({ classDate: "2026-09-07" }),
      session({ classDate: "2026-09-08" }),
      session({ classDate: "2026-09-09" }),
      session({ classDate: "2026-09-10" }),
      session({ classDate: "2026-09-11" }),
    ];
    const grid = buildRoomGrid(rows, "2026-09-07", [0, 1, 2, 3, 4]);
    const entries = grid.get("A2") ?? [];
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].days, [0, 1, 2, 3, 4]);
    assert.equal(daysLabel(entries[0].days, [0, 1, 2, 3, 4]), "");
  });

  it("labels the days when the class does not happen on all of them", () => {
    const grid = buildRoomGrid(
      [session({ classDate: "2026-09-07" }), session({ classDate: "2026-09-09" })],
      "2026-09-07",
      [0, 1, 2, 3, 4],
    );
    assert.equal(daysLabel(grid.get("A2")![0].days, [0, 1, 2, 3, 4]), "L X");
  });

  it("filters by day of the weekend and by week", () => {
    const rows = [
      session({ classDate: "2026-09-12", classroom: "Aula 1" }),
      session({ classDate: "2026-09-13", classroom: "Aula 4" }),
      session({ classDate: "2026-09-19", classroom: "Aula 1" }),
    ];
    assert.deepEqual([...buildRoomGrid(rows, "2026-09-07", [5]).keys()], ["A1"]);
    assert.deepEqual([...buildRoomGrid(rows, "2026-09-07", [6]).keys()], ["A4"]);
  });
});
