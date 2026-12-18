import { calendarOf } from "../../lib/calendar.ts";
import { dateFromKey, mondayKey } from "../class-schedule/scheduleWeekUtils.ts";

/** Datos mínimos de una clase para armar el rol. Compatible con AssignedClassRow. */
export type RoleClass = {
  id?: string;
  classDate: string;
  startTime: string;
  endTime: string;
  courseName: string;
  subjectName: string;
  teacherName: string;
  effectiveTeacherName?: string;
  classroom?: string;
};

export type Sede = "Piso 1" | "Piso 2" | "Virtual" | "Otras";

// Por ahora solo se maneja López Cotilla: Piso 1, Piso 2 y Virtual.
export const SEDES: Sede[] = ["Piso 1", "Piso 2", "Virtual", "Otras"];
export const SEDE_TITLES: Record<Sede, string> = {
  "Piso 1": "Presencial Piso 1",
  "Piso 2": "Presencial Piso 2",
  Virtual: "Virtual",
  Otras: "Otras",
};

export const ROLE_BLOCKS = [
  { start: "08:00", end: "10:30", label: "8:00 am - 10:30 am" },
  { start: "11:00", end: "13:30", label: "11:00 am - 1:30 pm" },
  { start: "16:00", end: "18:30", label: "4:00 pm - 6:30 pm" },
  { start: "19:00", end: "21:30", label: "7:00 pm - 9:30 pm" },
] as const;

export type RoomColumn = { key: string; label: string; sede: Sede; order: number };

const ROOM_PATTERN = /^(aula|area|área|sala)\s*(\d+)/i;

function stripAccents(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Aula 1-5 = Piso 1, Aula 6-10 = Piso 2, Sala = Virtual. */
export function roomColumn(classroom: string | undefined): RoomColumn {
  const text = (classroom ?? "").trim();
  const match = ROOM_PATTERN.exec(stripAccents(text));
  if (!match) {
    return { key: `X:${text || "sin aula"}`, label: text || "Sin aula", sede: "Otras", order: 9999 };
  }
  const kind = match[1].toLowerCase();
  const number = Number(match[2]);
  if (kind === "sala") {
    return { key: `S${number}`, label: `Sala ${number}`, sede: "Virtual", order: 100 + number };
  }
  return {
    key: `A${number}`,
    label: `${kind === "aula" ? "Aula" : "Área"} ${number}`,
    sede: number <= 5 ? "Piso 1" : number <= 10 ? "Piso 2" : "Otras",
    order: number,
  };
}

export function sortRooms(rooms: RoomColumn[]) {
  return [...rooms].sort(
    (left, right) =>
      SEDES.indexOf(left.sede) - SEDES.indexOf(right.sede) ||
        left.order - right.order ||
        left.label.localeCompare(right.label, "es"),
  );
}

export function teacherOf(item: RoleClass) {
  return item.effectiveTeacherName || item.teacherName;
}

export function hhmm(value: string) {
  return value.slice(0, 5);
}

/** 0 = lunes ... 6 = domingo. */
export function dayIndex(classDate: string) {
  return (dateFromKey(classDate).getDay() + 6) % 7;
}

export function classesInCalendar<T extends RoleClass>(classes: T[], calendar: string) {
  return classes.filter((item) => calendarOf(item.classDate) === calendar);
}

export function calendarRooms(classes: RoleClass[]) {
  const rooms = new Map<string, RoomColumn>();
  classes.forEach((item) => {
    const room = roomColumn(item.classroom);
    if (!rooms.has(room.key)) rooms.set(room.key, room);
  });
  return sortRooms([...rooms.values()]);
}

export function weekStartsOf(classes: RoleClass[]) {
  return [...new Set(classes.map((item) => mondayKey(item.classDate)))].sort();
}

export type RoleCell = { courseName: string; subjectName: string; teacherName: string };

export type RolGeneralBlock = {
  label: string;
  start: string;
  rows: Array<{ weekStart: string; cells: Map<string, RoleCell[]> }>;
};

const SHORT_COURSE_PATTERN = /^(reg(?:ularizacion)?(?:\.|\s|$)|asesorias?\b|taller\b)/;

/** El Rol General solo lleva los cursos largos (Integral, Radical, 50+...), no regularizaciones, asesorías ni talleres. */
export function isLongCourse(courseName: string) {
  return !SHORT_COURSE_PATTERN.test(stripAccents(courseName).trim().toLowerCase());
}

/** Rol General: un bloque por horario, una fila por semana y una celda por aula (lunes a viernes). */
export function buildRolGeneral(classes: RoleClass[]): { blocks: RolGeneralBlock[]; outsideBlocks: number } {
  const weekdays = classes.filter((item) => dayIndex(item.classDate) <= 4);
  let outsideBlocks = 0;

  const blocks = ROLE_BLOCKS.map((block) => {
    const inBlock = weekdays.filter(
      (item) =>
        hhmm(item.startTime) === block.start && hhmm(item.endTime) === block.end && isLongCourse(item.courseName),
    );
    const byWeek = new Map<string, Map<string, RoleCell[]>>();
    inBlock.forEach((item) => {
      const weekStart = mondayKey(item.classDate);
      const cells = byWeek.get(weekStart) ?? new Map<string, RoleCell[]>();
      const roomKey = roomColumn(item.classroom).key;
      const list = cells.get(roomKey) ?? [];
      const cell = { courseName: item.courseName, subjectName: item.subjectName, teacherName: teacherOf(item) };
      if (!list.some((entry) => entry.courseName === cell.courseName && entry.teacherName === cell.teacherName)) {
        list.push(cell);
      }
      cells.set(roomKey, list);
      byWeek.set(weekStart, cells);
    });
    return {
      label: block.label,
      start: block.start,
      rows: [...byWeek.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([weekStart, cells]) => ({ weekStart, cells })),
    };
  });

  outsideBlocks = weekdays.filter(
    (item) =>
      !isLongCourse(item.courseName) ||
      !ROLE_BLOCKS.some((block) => block.start === hhmm(item.startTime) && block.end === hhmm(item.endTime)),
  ).length;
  return { blocks, outsideBlocks };
}

export type GridEntry = {
  key: string;
  startTime: string;
  endTime: string;
  courseName: string;
  subjectName: string;
  teacherName: string;
  /** Días de la semana (0 = lunes) en que se repite la misma clase. */
  days: number[];
};

/** Horario por aula de una semana: junta en una sola tarjeta la clase que se repite varios días. */
export function buildRoomGrid(classes: RoleClass[], weekStart: string, days: number[]) {
  const byRoom = new Map<string, GridEntry[]>();
  classes
    .filter((item) => mondayKey(item.classDate) === weekStart && days.includes(dayIndex(item.classDate)))
    .forEach((item) => {
      const roomKey = roomColumn(item.classroom).key;
      const entries = byRoom.get(roomKey) ?? [];
      const teacher = teacherOf(item);
      const key = [hhmm(item.startTime), hhmm(item.endTime), item.courseName, teacher].join("|");
      const day = dayIndex(item.classDate);
      const existing = entries.find((entry) => entry.key === key);
      if (existing) {
        if (!existing.days.includes(day)) existing.days.push(day);
      } else {
        entries.push({
          key,
          startTime: hhmm(item.startTime),
          endTime: hhmm(item.endTime),
          courseName: item.courseName,
          subjectName: item.subjectName,
          teacherName: teacher,
          days: [day],
        });
      }
      byRoom.set(roomKey, entries);
    });
  byRoom.forEach((entries) => entries.forEach((entry) => entry.days.sort((a, b) => a - b)));
  return byRoom;
}

const DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"];

/** Etiqueta de días cuando la clase no ocurre todos los días mostrados. */
export function daysLabel(days: number[], shownDays: number[]) {
  if (days.length >= shownDays.length) return "";
  return days.map((day) => DAY_LETTERS[day]).join(" ");
}
