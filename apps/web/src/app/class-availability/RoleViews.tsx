"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { API_URL, authHeaders } from "../../lib/api";
import { classScheduleColor } from "../class-schedule/classScheduleColors";
import {
  SCHEDULE_GRID_END_MINUTES,
  SCHEDULE_GRID_SLOT_MINUTES,
  SCHEDULE_GRID_START_MINUTES,
  addDays,
  dateFromKey,
  layoutScheduleEvents,
  scheduleGridSlots,
  scheduleTimeToMinutes,
} from "../class-schedule/scheduleWeekUtils";
import {
  SEDES,
  SEDE_TITLES,
  buildRolGeneral,
  buildRoomGrid,
  calendarRooms,
  classesInCalendar,
  daysLabel,
  roomColumn,
  teacherOf,
  weekStartsOf,
  type GridEntry,
  type RoleClass,
  type RoomColumn,
} from "./roleViewUtils";

type RoleTab = "general" | "weekdays" | "weekend";

const TABS: Array<{ id: RoleTab; label: string }> = [
  { id: "general", label: "Rol General" },
  { id: "weekdays", label: "Lunes a Viernes" },
  { id: "weekend", label: "Fin de Semana" },
];

const B = "border-black/55 ";
// Un mismo naranja para quienes dan Matemáticas y un mismo verde para Español.
const MATH_COLORS = [B + "bg-orange-300"];
const SPANISH_COLORS = [B + "bg-green-300"];
const OTHER_COLORS = [B + "bg-slate-300"];

function subjectGroup(subjectName: string) {
  const text = subjectName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (text.startsWith("espa")) return SPANISH_COLORS;
  if (text.startsWith("mat")) return MATH_COLORS;
  return OTHER_COLORS;
}

/** Color por profesor según la materia que más da. */
function teacherColors(classes: RoleClass[]) {
  const subjects = new Map<string, Map<string, number>>();
  classes.forEach((item) => {
    const name = teacherOf(item);
    const counts = subjects.get(name) ?? new Map<string, number>();
    counts.set(item.subjectName, (counts.get(item.subjectName) ?? 0) + 1);
    subjects.set(name, counts);
  });

  const used = new Map<readonly string[], number>();
  const colors = new Map<string, string>();
  [...subjects.keys()]
    .sort((left, right) => left.localeCompare(right, "es"))
    .forEach((name) => {
      const main = [...subjects.get(name)!.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
      const palette = subjectGroup(main);
      const index = used.get(palette) ?? 0;
      used.set(palette, index + 1);
      colors.set(name, palette[index % palette.length]);
    });
  return colors;
}

const FALLBACK_COLOR = OTHER_COLORS[0];

const WEEKDAYS = [0, 1, 2, 3, 4];
const ROL_ROW_HEIGHT = 24;

/** Tamaño del nombre rotado: baja de 10 a 8 px para que quepa en las semanas que dura el curso. */
function courseLabelSize(courseName: string, weeks: number) {
  const available = weeks * ROL_ROW_HEIGHT - 8;
  return Math.max(8, Math.min(10, available / (courseName.length * 0.6)));
}
const SLOT_HEIGHT = 28;
const GRID_HEIGHT = scheduleGridSlots().length * SLOT_HEIGHT;
const ROOM_MIN_WIDTH = 124;

const dayMonth = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

function weekRangeLabel(weekStart: string, lastDayOffset: number) {
  const monday = dateFromKey(weekStart);
  return `${dayMonth.format(monday)} - ${dayMonth.format(addDays(monday, lastDayOffset))}`;
}

/** Agrupa las aulas por sede, en el orden de SEDES, para el encabezado. */
function groupBySede(rooms: RoomColumn[]) {
  return SEDES.map((sede) => ({ sede, rooms: rooms.filter((room) => room.sede === sede) })).filter(
    (group) => group.rooms.length > 0,
  );
}

function SedeHeader({ groups }: { groups: ReturnType<typeof groupBySede> }) {
  return (
    <>
      {groups.map((group) => (
        <div
          key={group.sede}
          style={{ gridColumn: `span ${group.rooms.length}` }}
          className="border-b border-r border-white/25 bg-slate-800 px-2 py-1.5 text-center text-xs font-bold uppercase tracking-[0.06em] text-white"
        >
          {SEDE_TITLES[group.sede]}
        </div>
      ))}
    </>
  );
}

function RolGeneral({ classes, rooms, highlight }: {
  classes: RoleClass[];
  rooms: RoomColumn[];
  highlight: string;
}) {
  const { blocks, outsideBlocks } = useMemo(() => buildRolGeneral(classes), [classes]);
  const colors = useMemo(() => teacherColors(classes), [classes]);
  const groups = groupBySede(rooms);
  // Cada aula lleva dos columnas, como en el Excel: curso a la izquierda y profesor a la derecha.
  const template = `110px repeat(${rooms.length}, 34px minmax(124px, 1fr))`;
  const line = "border-b border-r border-white/25";

  const highlightedCells = highlight
    ? blocks.reduce(
        (total, block) =>
          total +
          block.rows.reduce(
            (rowTotal, row) =>
              rowTotal +
              [...row.cells.values()].filter((cells) => cells.some((cell) => cell.teacherName === highlight)).length,
            0,
          ),
        0,
      )
    : 0;

  return (
    <div className="space-y-5">
      {highlight ? (
        <p className="text-xs font-medium text-[var(--ink-soft)]">
          {highlight}: {highlightedCells} {highlightedCells === 1 ? "celda" : "celdas"} (aula por semana) en este calendario.
        </p>
      ) : null}
      {blocks.map((block) => {
        let columnStart = 2;
        return (
          <div key={block.start} className="overflow-auto rounded-lg border border-white/12">
            <div style={{ minWidth: 110 + rooms.length * 158 }}>
              <p className="bg-slate-900 px-3 py-1.5 text-sm font-bold text-white">{block.label}</p>
              {block.rows.length === 0 ? (
                <p className="px-3 py-3 text-xs text-[var(--ink-soft)]">Sin clases en este horario.</p>
              ) : (
                <div
                  className="grid border-l border-t border-white/25"
                  style={{ gridTemplateColumns: template, gridAutoRows: `minmax(${ROL_ROW_HEIGHT}px, auto)` }}
                >
                  <div
                    style={{ gridColumn: 1, gridRow: "1 / span 2" }}
                    className={`flex items-center ${line} bg-slate-800 px-2 py-1.5 text-xs font-bold uppercase tracking-[0.06em] text-white`}
                  >
                    Semana
                  </div>
                  {(columnStart = 2) && groups.map((group) => {
                    const start = columnStart;
                    columnStart += group.rooms.length * 2;
                    return (
                      <div
                        key={group.sede}
                        style={{ gridColumn: `${start} / span ${group.rooms.length * 2}`, gridRow: 1 }}
                        className={`${line} bg-slate-800 px-2 py-1.5 text-center text-xs font-bold uppercase tracking-[0.06em] text-white`}
                      >
                        {SEDE_TITLES[group.sede]}
                      </div>
                    );
                  })}
                  {rooms.map((room, roomIndex) => (
                    <div
                      key={room.key}
                      style={{ gridColumn: `${2 + roomIndex * 2} / span 2`, gridRow: 2 }}
                      className={`${line} bg-slate-600 px-2 py-1.5 text-center text-xs font-semibold text-white`}
                    >
                      {room.label}
                    </div>
                  ))}

                  {block.rows.map((row, rowIndex) => (
                    <div
                      key={row.weekStart}
                      style={{ gridColumn: 1, gridRow: rowIndex + 3 }}
                      className={`flex items-center ${line} bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-900`}
                    >
                      {weekRangeLabel(row.weekStart, 4)}
                    </div>
                  ))}

                  {rooms.map((room, roomIndex) => {
                    const courseColumn = 2 + roomIndex * 2;
                    const courseKeys = block.rows.map((row) =>
                      [...new Set((row.cells.get(room.key) ?? []).map((cell) => cell.courseName))].join(" / "),
                    );
                    return block.rows.map((row, rowIndex) => {
                      const cells = row.cells.get(room.key) ?? [];
                      const gridRow = rowIndex + 3;
                      const courseKey = courseKeys[rowIndex];
                      const startsRun = courseKey !== "" && courseKey !== courseKeys[rowIndex - 1];
                      let runLength = 1;
                      if (startsRun) {
                        while (courseKeys[rowIndex + runLength] === courseKey) runLength += 1;
                      }

                      return (
                        <Fragment key={`${room.key}-${row.weekStart}`}>
                          {courseKey === "" ? (
                            <div style={{ gridColumn: courseColumn, gridRow }} className={`min-h-[24px] ${line}`} />
                          ) : startsRun ? (
                            <div
                              title={`${courseKey} · ${cells[0].subjectName}`}
                              style={{ gridColumn: courseColumn, gridRow: `${gridRow} / span ${runLength}` }}
                              className={`relative ${line} border-black/55 ${
                                classScheduleColor(cells[0].courseName, cells[0].subjectName).className
                              }`}
                            >
                              {/* El nombre va dentro de un contenedor absoluto para no agrandar las filas. */}
                              <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                                <span
                                  className="overflow-hidden text-ellipsis whitespace-nowrap text-center font-semibold leading-none text-slate-900"
                                  style={{
                                    writingMode: "vertical-rl",
                                    transform: "rotate(180deg)",
                                    maxHeight: "100%",
                                    fontSize: courseLabelSize(courseKey, runLength),
                                  }}
                                >
                                  {courseKey}
                                </span>
                              </div>
                            </div>
                          ) : null}
                          <div style={{ gridColumn: courseColumn + 1, gridRow }} className={`flex flex-col ${line}`}>
                            {cells.map((cell) => {
                              const dimmed = highlight !== "" && cell.teacherName !== highlight;
                              const marked = highlight !== "" && cell.teacherName === highlight;
                              return (
                                <div
                                  key={`${cell.courseName}-${cell.teacherName}`}
                                  title={`${cell.courseName} · ${cell.subjectName} · ${cell.teacherName}`}
                                  className={`flex min-h-[24px] flex-1 items-center justify-center border-b border-b-black/30 px-1.5 py-0.5 text-center text-[10px] leading-tight text-slate-900 last:border-b-0 ${
                                    colors.get(cell.teacherName) ?? FALLBACK_COLOR
                                  } ${dimmed ? "opacity-30" : ""} ${marked ? "ring-2 ring-inset ring-black" : ""}`}
                                >
                                  {cell.teacherName}
                                </div>
                              );
                            })}
                          </div>
                        </Fragment>
                      );
                    });
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {outsideBlocks > 0 ? (
        <p className="text-[11px] text-[var(--ink-muted)]">
          Rol General solo muestra cursos largos. {outsideBlocks} clases de lunes a viernes (regularizaciones,
          asesorías, talleres u otros horarios) se ven en Lunes a Viernes.
        </p>
      ) : null}
    </div>
  );
}

function RoomCard({ entry, column, columnCount, shownDays, highlight }: {
  entry: GridEntry;
  column: number;
  columnCount: number;
  shownDays: number[];
  highlight: string;
}) {
  const start = scheduleTimeToMinutes(entry.startTime) ?? SCHEDULE_GRID_START_MINUTES;
  const end = scheduleTimeToMinutes(entry.endTime) ?? start + SCHEDULE_GRID_SLOT_MINUTES;
  const top = ((Math.max(start, SCHEDULE_GRID_START_MINUTES) - SCHEDULE_GRID_START_MINUTES) / SCHEDULE_GRID_SLOT_MINUTES) * SLOT_HEIGHT;
  const height = ((Math.min(end, SCHEDULE_GRID_END_MINUTES) - Math.max(start, SCHEDULE_GRID_START_MINUTES)) / SCHEDULE_GRID_SLOT_MINUTES) * SLOT_HEIGHT;
  const color = classScheduleColor(entry.courseName, entry.subjectName);
  const label = daysLabel(entry.days, shownDays);
  const dimmed = highlight !== "" && entry.teacherName !== highlight;
  const marked = highlight !== "" && entry.teacherName === highlight;

  return (
    <div
      title={`${entry.startTime} - ${entry.endTime} · ${entry.courseName} · ${entry.subjectName} · ${entry.teacherName}${label ? ` · ${label}` : ""}`}
      className={`absolute overflow-hidden border px-1.5 py-0.5 text-[10px] leading-tight text-slate-900 ${color.className} ${
        dimmed ? "opacity-30" : ""
      } ${marked ? "ring-2 ring-inset ring-black" : ""}`}
      style={{
        top,
        height: Math.max(height, SLOT_HEIGHT),
        left: `${(column / columnCount) * 100}%`,
        width: `${100 / columnCount}%`,
      }}
    >
      <p className="font-semibold">{entry.courseName}</p>
      <p>{entry.subjectName}</p>
      <p>{entry.teacherName}</p>
      {label ? <p className="font-semibold">{label}</p> : null}
    </div>
  );
}

function RoomGrid({ classes, rooms, weekStart, days, highlight }: {
  classes: RoleClass[];
  rooms: RoomColumn[];
  weekStart: string;
  days: number[];
  highlight: string;
}) {
  const byRoom = useMemo(() => buildRoomGrid(classes, weekStart, days), [classes, weekStart, days]);
  const slots = useMemo(() => scheduleGridSlots(), []);
  const groups = groupBySede(rooms);
  const template = `64px repeat(${rooms.length}, minmax(${ROOM_MIN_WIDTH}px, 1fr))`;
  const total = [...byRoom.values()].reduce((sum, entries) => sum + entries.length, 0);

  return (
    <div className="overflow-auto rounded-lg border border-white/12">
      <div style={{ minWidth: 64 + rooms.length * ROOM_MIN_WIDTH }}>
        <div className="sticky top-0 z-20 grid border-l border-t border-white/25 bg-[color:var(--panel-bg)]" style={{ gridTemplateColumns: template }}>
          <div className="border-b border-r border-white/25 bg-slate-800 px-2 py-1.5 text-xs font-bold uppercase tracking-[0.06em] text-white">
            Hora
          </div>
          <SedeHeader groups={groups} />
          <div className="border-b border-r border-white/25 bg-slate-700" />
          {rooms.map((room) => (
            <div
              key={room.key}
              className="border-b border-r border-white/25 bg-slate-600 px-2 py-1.5 text-center text-xs font-semibold text-white"
            >
              {room.label}
            </div>
          ))}
        </div>
        {total === 0 ? <p className="px-3 py-3 text-xs text-[var(--ink-soft)]">No hay clases programadas en esta semana.</p> : null}
        <div className="grid border-l border-white/25" style={{ gridTemplateColumns: template }}>
          <div className="border-r border-white/25">
            {slots.map((slot) => (
              <div
                key={slot}
                style={{ height: SLOT_HEIGHT }}
                className="border-t border-white/10 px-2 text-[10px] text-[var(--ink-soft)]"
              >
                {slot % 60 === 0 ? `${((Math.floor(slot / 60) + 11) % 12) + 1}:00 ${slot >= 720 ? "pm" : "am"}` : ""}
              </div>
            ))}
          </div>
          {rooms.map((room) => {
            const placements = layoutScheduleEvents(byRoom.get(room.key) ?? []);
            return (
              <div key={room.key} className="relative border-r border-white/25" style={{ height: GRID_HEIGHT }}>
                {slots.map((slot, index) => (
                  <div
                    key={slot}
                    className={`absolute inset-x-0 border-t ${slot % 60 === 0 ? "border-white/10" : "border-dashed border-white/5"}`}
                    style={{ top: index * SLOT_HEIGHT }}
                  />
                ))}
                {placements.map((placement) => (
                  <RoomCard
                    key={placement.item.key}
                    entry={placement.item}
                    column={placement.column}
                    columnCount={placement.columnCount}
                    shownDays={days}
                    highlight={highlight}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function RoleViews({ calendar, dataVersion }: { calendar: string; dataVersion: number }) {
  const [allClasses, setAllClasses] = useState<RoleClass[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [tab, setTab] = useState<RoleTab>("general");
  const [highlight, setHighlight] = useState("");
  const [chosenWeek, setChosenWeek] = useState("");
  const [weekendDay, setWeekendDay] = useState<5 | 6>(5);

  useEffect(() => {
    let cancelled = false;
    axios
      .get<RoleClass[]>(`${API_URL}/class-planning/sessions`, { headers: authHeaders() })
      .then((response) => {
        if (cancelled) return;
        setAllClasses(response.data);
        setLoadState("ready");
      })
      .catch(() => {
        if (!cancelled) setLoadState("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const classes = useMemo(() => classesInCalendar(allClasses, calendar), [allClasses, calendar]);
  const rooms = useMemo(() => calendarRooms(classes), [classes]);
  const teachers = useMemo(
    () => [...new Set(classes.map((item) => teacherOf(item)))].sort((left, right) => left.localeCompare(right, "es")),
    [classes],
  );
  const weekStarts = useMemo(() => weekStartsOf(classes), [classes]);
  const weekStart = weekStarts.includes(chosenWeek) ? chosenWeek : (weekStarts[0] ?? "");
  const weekIndex = weekStarts.indexOf(weekStart);
  const days = tab === "weekend" ? [weekendDay] : WEEKDAYS;

  if (loadState === "loading") return <p className="mt-3 text-sm text-[var(--ink-soft)]">Cargando rol...</p>;
  if (loadState === "failed") return <p className="mt-3 text-sm text-rose-700">No se pudo cargar el rol.</p>;
  if (classes.length === 0) {
    return <p className="mt-3 text-sm text-[var(--ink-soft)]">No hay clases programadas en el calendario {calendar}.</p>;
  }

  return (
    <div className="mt-3 rounded-lg border border-white/12 bg-white/[0.03] p-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vistas del rol">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                tab === item.id
                  ? "border-[var(--brand)] bg-[var(--brand)]/15 text-[var(--brand)]"
                  : "border-white/15 text-[var(--ink-soft)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex min-w-[190px] flex-col gap-1 text-xs text-[var(--ink-soft)]">
            Resaltar profesor
            <select value={highlight} onChange={(event) => setHighlight(event.target.value)} className="ui-control">
              <option value="">Ninguno</option>
              {teachers.map((teacher) => (
                <option key={teacher} value={teacher}>
                  {teacher}
                </option>
              ))}
            </select>
          </label>

          {tab !== "general" ? (
            <>
              {tab === "weekend" ? (
                <div className="flex h-9 items-center gap-1" role="group" aria-label="Día">
                  {([5, 6] as const).map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setWeekendDay(day)}
                      aria-pressed={weekendDay === day}
                      className={`ui-btn h-9 px-3 text-xs ${weekendDay === day ? "ui-btn-primary" : ""}`}
                    >
                      {day === 5 ? "Sábado" : "Domingo"}
                    </button>
                  ))}
                </div>
              ) : null}
              <label className="flex min-w-[210px] flex-col gap-1 text-xs text-[var(--ink-soft)]">
                Semana
                <select value={weekStart} onChange={(event) => setChosenWeek(event.target.value)} className="ui-control">
                  {weekStarts.map((start) => (
                    <option key={start} value={start}>
                      {weekRangeLabel(start, 6)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex h-9 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setChosenWeek(weekStarts[weekIndex - 1])}
                  disabled={weekIndex <= 0}
                  className="ui-btn h-9 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setChosenWeek(weekStarts[weekIndex + 1])}
                  disabled={weekIndex >= weekStarts.length - 1}
                  className="ui-btn h-9 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <p className="mt-3 text-[11px] text-[var(--ink-muted)]">
        López Cotilla · {rooms.filter((room) => roomColumn(room.label).sede !== "Otras").length} aulas y salas con
        clases en {calendar}.
      </p>

      <div className="mt-3">
        {tab === "general" ? (
          <RolGeneral classes={classes} rooms={rooms} highlight={highlight} />
        ) : (
          <RoomGrid classes={classes} rooms={rooms} weekStart={weekStart} days={days} highlight={highlight} />
        )}
      </div>
    </div>
  );
}
