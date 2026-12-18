"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  addDays,
  dateFromKey,
  dateKey,
  layoutScheduleEvents,
  mondayKey,
  SCHEDULE_GRID_SLOT_MINUTES,
  SCHEDULE_GRID_START_MINUTES,
  scheduleGridSlots,
  scheduleWeekStarts,
} from "./scheduleWeekUtils";
import { classScheduleColor } from "./classScheduleColors";

const WEEK_DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;
const GRID_SLOT_HEIGHT = 28;
const GRID_SLOTS = scheduleGridSlots();

export type AssignedClassRow = {
  id: string;
  classDate: string;
  startTime: string;
  endTime: string;
  courseCode: string;
  courseName: string;
  subjectName: string;
  teacherUserId: string;
  teacherName: string;
  coverTeacherUserId?: string | null;
  coverTeacherName?: string;
  effectiveTeacherName?: string;
  isCovered?: boolean;
  coverageNote?: string | null;
  classroom?: string;
  notes?: string | null;
};

export type ScheduleIncidenceRow = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
  teacherName?: string;
};

function formatCalendarDate(value: Date) {
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" }).format(value);
}

function formatGridTime(minutes: number) {
  const hour24 = Math.floor(minutes / 60);
  const minuteText = String(minutes % 60).padStart(2, "0");
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minuteText} ${suffix}`;
}

function scheduleEventStyle(
  startMinutes: number,
  endMinutes: number,
  column: number,
  columnCount: number,
): CSSProperties {
  return {
    top: `${((startMinutes - SCHEDULE_GRID_START_MINUTES) / SCHEDULE_GRID_SLOT_MINUTES) * GRID_SLOT_HEIGHT + 1}px`,
    height: `${Math.max(
      ((endMinutes - startMinutes) / SCHEDULE_GRID_SLOT_MINUTES) *
        GRID_SLOT_HEIGHT -
        2,
      GRID_SLOT_HEIGHT - 2,
    )}px`,
    left: `${(column / columnCount) * 100}%`,
    width: `calc(${100 / columnCount}% - 2px)`,
  };
}

type Props = {
  title: string;
  classes: AssignedClassRow[];
  incidences?: ScheduleIncidenceRow[];
  loading: boolean;
  emptyText: string;
  /** Muestra el profesor en todas las clases (no solo en las suplencias). */
  showTeacher: boolean;
  /** Controles extra junto al selector de semana. */
  controls?: ReactNode;
  onClassClick?: (assignedClass: AssignedClassRow) => void;
  combinedSchedule?: boolean;
};

/** Horario por semana: lo usan "Clases" (profesor) y "Programación de clases del equipo". */
export default function WeekSchedule({
  title,
  classes,
  incidences = [],
  loading,
  emptyText,
  showTeacher,
  controls,
  onClassClick,
  combinedSchedule = false,
}: Props) {
  const currentWeekStart = mondayKey(dateKey(new Date()));
  const [chosenWeek, setChosenWeek] = useState(currentWeekStart);

  const availableWeekStarts = useMemo(
    () =>
      scheduleWeekStarts([
        ...classes.map((assignedClass) => assignedClass.classDate),
        ...incidences.map((incidence) => incidence.date),
      ]),
    [classes, incidences],
  );
  const selectedWeekStart = availableWeekStarts.includes(chosenWeek)
    ? chosenWeek
    : currentWeekStart;
  const selectedWeekDates = useMemo(() => {
    if (!selectedWeekStart) return [];
    const monday = dateFromKey(selectedWeekStart);
    return WEEK_DAYS.map((day, index) => ({
      day,
      date: addDays(monday, index),
      key: dateKey(addDays(monday, index)),
    }));
  }, [selectedWeekStart]);
  const classesByDate = useMemo(() => {
    const grouped = new Map<string, AssignedClassRow[]>();
    classes.forEach((assignedClass) => {
      const current = grouped.get(assignedClass.classDate) ?? [];
      current.push(assignedClass);
      grouped.set(assignedClass.classDate, current);
    });
    grouped.forEach((rows) => rows.sort((left, right) => left.startTime.localeCompare(right.startTime)));
    return grouped;
  }, [classes]);
  const incidencesByDate = useMemo(() => {
    const grouped = new Map<string, ScheduleIncidenceRow[]>();
    incidences.forEach((incidence) => {
      const current = grouped.get(incidence.date) ?? [];
      current.push(incidence);
      grouped.set(incidence.date, current);
    });
    grouped.forEach((rows) =>
      rows.sort((left, right) => left.startTime.localeCompare(right.startTime)),
    );
    return grouped;
  }, [incidences]);
  const selectedWeekIndex = availableWeekStarts.indexOf(selectedWeekStart);
  const selectedWeekClassCount = selectedWeekDates.reduce(
    (total, day) => total + (classesByDate.get(day.key)?.length ?? 0),
    0,
  );
  const selectedWeekIncidenceCount = selectedWeekDates.reduce(
    (total, day) => total + (incidencesByDate.get(day.key)?.length ?? 0),
    0,
  );
  const selectedWeekColorLegend = useMemo(() => {
    const colors = new Map<string, ReturnType<typeof classScheduleColor>>();
    selectedWeekDates.forEach((day) => {
      (classesByDate.get(day.key) ?? []).forEach((assignedClass) => {
        const color = classScheduleColor(assignedClass.courseName, assignedClass.subjectName);
        colors.set(color.key, color);
      });
    });
    return [...colors.values()].sort((left, right) => left.label.localeCompare(right.label, "es"));
  }, [classesByDate, selectedWeekDates]);

  return (
    <div className="rounded-lg border border-white/12 bg-white/[0.03] p-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">{title}</p>
          <p className="mt-1 text-xs text-[var(--ink-soft)]">
            {selectedWeekClassCount} clases · {selectedWeekIncidenceCount} incidencias en la semana seleccionada
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          {controls}
          <label className="flex min-w-[210px] flex-col gap-1 text-xs text-[var(--ink-soft)]">
            Semana
            <select
              value={selectedWeekStart}
              onChange={(event) => setChosenWeek(event.target.value)}
              className="ui-control"
              disabled={availableWeekStarts.length === 0}
            >
              {availableWeekStarts.map((weekStart) => {
                const monday = dateFromKey(weekStart);
                return (
                  <option key={weekStart} value={weekStart}>
                    {formatCalendarDate(monday)} - {formatCalendarDate(addDays(monday, 6))}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="flex h-9 items-center gap-1">
            <button
              type="button"
              onClick={() => setChosenWeek(availableWeekStarts[selectedWeekIndex - 1])}
              disabled={selectedWeekIndex <= 0}
              className="ui-btn h-9 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Semana anterior"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => setChosenWeek(availableWeekStarts[selectedWeekIndex + 1])}
              disabled={selectedWeekIndex < 0 || selectedWeekIndex >= availableWeekStarts.length - 1}
              className="ui-btn h-9 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Semana siguiente"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
      <div className="mt-4">
        {loading ? (
          <p className="text-sm text-[var(--ink-soft)]">Cargando horario...</p>
        ) : (
          <>
            {classes.length === 0 && incidences.length === 0 ? (
              <p className="mb-3 text-sm text-[var(--ink-soft)]">{emptyText}</p>
            ) : null}
            <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-soft)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-5 rounded-sm border border-emerald-200/50 bg-emerald-100/40" />
                Espacio disponible
              </span>
              <span>Cada hora está dividida en dos medias horas.</span>
              <span>Las clases e incidencias conservan su hora y duración reales.</span>
              {combinedSchedule ? (
                <span className="font-medium text-amber-700">
                  Selecciona una persona para identificar sus huecos individuales.
                </span>
              ) : null}
            </div>
            {selectedWeekColorLegend.length > 0 ? (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] text-[var(--ink-muted)]">
                <span className="font-semibold uppercase tracking-[0.08em]">Colores</span>
                {selectedWeekColorLegend.map((color) => (
                  <span key={color.key} className="inline-flex items-center gap-1">
                    <span className={`h-3 w-5 rounded-sm border ${color.className}`} aria-hidden="true" />
                    {color.label}
                  </span>
                ))}
              </div>
            ) : null}
            {selectedWeekIncidenceCount > 0 ? (
              <div className="mb-3 inline-flex items-center gap-1.5 text-[10px] font-semibold text-rose-800">
                <span className="h-3 w-5 rounded-sm border border-rose-800/70 bg-rose-400/90" aria-hidden="true" />
                Incidencia
              </div>
            ) : null}

            <div className="overflow-x-auto pb-2">
              <div
                className="grid min-w-[980px] gap-px overflow-hidden rounded-lg border border-black/25 bg-black/25"
                style={{ gridTemplateColumns: "70px repeat(7, minmax(125px, 1fr))" }}
              >
                <div className="sticky left-0 top-0 z-30 bg-[var(--card)] px-2 py-2 text-center text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Hora
                </div>
                {selectedWeekDates.map((day) => (
                  <div key={`${day.key}-heading`} className="sticky top-0 z-20 bg-[var(--card)] px-2 py-2 text-center">
                    <p className="text-[10px] font-semibold uppercase text-[var(--ink-muted)]">{day.day}</p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--foreground)]">{formatCalendarDate(day.date)}</p>
                  </div>
                ))}

                <div
                  className="sticky left-0 z-20 bg-[var(--card)]"
                  style={{ height: `${GRID_SLOTS.length * GRID_SLOT_HEIGHT}px` }}
                >
                  {GRID_SLOTS.filter((minutes) => minutes % 60 === 0).map((minutes) => (
                    <div
                      key={minutes}
                      className="absolute left-0 right-0 border-t border-black/25 px-2 pt-1 font-mono text-[10px] font-medium text-[var(--accent)]"
                      style={{
                        top: `${((minutes - SCHEDULE_GRID_START_MINUTES) / SCHEDULE_GRID_SLOT_MINUTES) * GRID_SLOT_HEIGHT}px`,
                        height: `${GRID_SLOT_HEIGHT * 2}px`,
                      }}
                    >
                      {formatGridTime(minutes)}
                    </div>
                  ))}
                </div>

                {selectedWeekDates.map((day) => {
                  const positionedItems = layoutScheduleEvents([
                    ...(classesByDate.get(day.key) ?? []).map((assignedClass) => ({
                      kind: "class" as const,
                      id: `class-${assignedClass.id}`,
                      startTime: assignedClass.startTime,
                      endTime: assignedClass.endTime,
                      assignedClass,
                    })),
                    ...(incidencesByDate.get(day.key) ?? []).map((incidence) => ({
                      kind: "incidence" as const,
                      id: `incidence-${incidence.id}`,
                      startTime: incidence.startTime,
                      endTime: incidence.endTime,
                      incidence,
                    })),
                  ]);
                  return (
                    <div
                      key={day.key}
                      className="relative bg-[var(--card)]"
                      style={{ height: `${GRID_SLOTS.length * GRID_SLOT_HEIGHT}px` }}
                    >
                      {GRID_SLOTS.map((minutes) => {
                        const slotEnd = minutes + SCHEDULE_GRID_SLOT_MINUTES;
                        const isFree = !positionedItems.some(
                          (event) => event.startMinutes < slotEnd && event.endMinutes > minutes,
                        );
                        return (
                          <div
                            key={minutes}
                            aria-label={`${day.day} ${formatGridTime(minutes)}: ${isFree ? "Disponible" : "Ocupado"}`}
                            className={`absolute left-0 right-0 border-t ${
                              minutes % 60 === 0
                                ? "border-black/25"
                                : "border-dashed border-black/10"
                            } ${
                              isFree ? "bg-emerald-100/20" : "bg-white/[0.01]"
                            }`}
                            style={{
                              top: `${((minutes - SCHEDULE_GRID_START_MINUTES) / SCHEDULE_GRID_SLOT_MINUTES) * GRID_SLOT_HEIGHT}px`,
                              height: `${GRID_SLOT_HEIGHT}px`,
                            }}
                          >
                          </div>
                        );
                      })}

                      {positionedItems.map(({ item, startMinutes, endMinutes, column, columnCount }) => {
                        const positionStyle = scheduleEventStyle(
                          startMinutes,
                          endMinutes,
                          column,
                          columnCount,
                        );

                        if (item.kind === "incidence") {
                          const incidence = item.incidence;
                          return (
                            <div
                              key={item.id}
                              data-incidence-id={incidence.id}
                              title={`${incidence.startTime.slice(0, 5)} - ${incidence.endTime.slice(0, 5)} · Incidencia · ${incidence.reason || "Sin motivo"}`}
                              className="absolute z-10 overflow-hidden rounded-md border border-rose-800/70 bg-rose-400/90 px-1.5 py-1 text-left text-[10px] shadow-sm"
                              style={positionStyle}
                            >
                              <p className="font-mono text-[9px] font-semibold text-rose-950">
                                {incidence.startTime.slice(0, 5)}–{incidence.endTime.slice(0, 5)}
                              </p>
                              <p className="font-semibold leading-tight text-rose-950">Incidencia</p>
                              <p className="break-words leading-tight text-rose-950">
                                {incidence.reason || "Sin motivo"}
                              </p>
                              {incidence.teacherName ? (
                                <p className="break-words leading-tight text-rose-900">
                                  {incidence.teacherName}
                                </p>
                              ) : null}
                            </div>
                          );
                        }

                        const assignedClass = item.assignedClass;
                        return (
                          <button
                            type="button"
                            key={item.id}
                            data-class-id={assignedClass.id}
                            disabled={!onClassClick}
                            onClick={() => onClassClick?.(assignedClass)}
                            title={`${assignedClass.startTime.slice(0, 5)} - ${assignedClass.endTime.slice(0, 5)} · ${assignedClass.courseName} · ${assignedClass.subjectName} · ${assignedClass.classroom || "Sin aula"}`}
                            className={`absolute z-10 overflow-hidden rounded-md border px-1.5 py-1 text-left text-[10px] shadow-sm ${classScheduleColor(assignedClass.courseName, assignedClass.subjectName).className} ${
                              onClassClick ? "cursor-pointer hover:z-20 hover:border-[var(--accent)]" : "cursor-default"
                            }`}
                            style={positionStyle}
                          >
                            <p className="font-mono text-[9px] font-semibold text-[var(--accent)]">
                              {assignedClass.startTime.slice(0, 5)}–{assignedClass.endTime.slice(0, 5)}
                            </p>
                            <p className="break-words font-semibold leading-tight text-[var(--foreground)]">
                              {assignedClass.courseName}
                            </p>
                            <p className="break-words leading-tight text-[var(--ink-soft)]">{assignedClass.subjectName}</p>
                            <p className="break-words leading-tight text-[var(--ink-muted)]">
                              {assignedClass.classroom || "Sin aula"}
                            </p>
                            {assignedClass.isCovered ? (
                              <>
                                <p className="break-words font-semibold leading-tight text-emerald-700">
                                  Cubre: {assignedClass.coverTeacherName || assignedClass.effectiveTeacherName}
                                </p>
                                <p className="break-words leading-tight text-[var(--ink-muted)]">
                                  Titular: {assignedClass.teacherName}
                                </p>
                                {assignedClass.coverageNote ? (
                                  <p className="break-words leading-tight text-[var(--ink-muted)]">
                                    {assignedClass.coverageNote}
                                  </p>
                                ) : null}
                              </>
                            ) : showTeacher ? (
                              <p className="break-words leading-tight text-[var(--ink-muted)]">{assignedClass.teacherName}</p>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
