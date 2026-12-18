"use client";

import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import axios from "axios";
import { useRouter } from "next/navigation";
import { API_URL, authHeaders, getStoredRole, getStoredToken } from "../../lib/api";
import WeekSchedule, { type AssignedClassRow } from "./WeekSchedule";
import TeachingProfile, { type Teaching } from "./TeachingProfile";
import CalendarSelect from "./CalendarSelect";
import { currentCalendar, previousCalendar } from "../../lib/calendar";
import { sortByLabel } from "../../lib/sort";
import {
  AVAILABILITY_STATUS_FLOW,
  canEditAvailability,
  rotateAvailabilityStatus,
  type AvailabilityDisplayStatus,
  type AvailabilityMap,
  type AvailabilityStatus,
} from "../../lib/availability";

const WEEK_DAYS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
] as const;

type IncidenceRow = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
};
type ScheduleUser = {
  id: string;
  fullName: string;
  role: "manager" | "lead" | "worker" | "administrative";
  isActive: boolean;
};
type ClassSection = "availability" | "incidences" | "assigned";
const STATUS_META: Record<AvailabilityDisplayStatus, { label: string; symbol: string; className: string }> = {
  unset: {
    label: "Sin disponibilidad guardada",
    symbol: "",
    className: "border-slate-400/40 bg-slate-500/25 text-slate-300",
  },
  full: {
    label: "Disponibilidad completa",
    symbol: "✓",
    className:
      "border-emerald-300/60 bg-emerald-400/25 text-emerald-100 shadow-[inset_0_0_0_1px_rgba(74,222,128,0.35)]",
  },
  confirm: {
    label: "Disponibilidad posible con confirmación",
    symbol: "?",
    className:
      "border-amber-300/60 bg-amber-300/25 text-amber-100 shadow-[inset_0_0_0_1px_rgba(252,211,77,0.32)]",
  },
  busy: {
    label: "No disponible",
    symbol: "-",
    className:
      "border-rose-300/60 bg-rose-400/25 text-rose-100 shadow-[inset_0_0_0_1px_rgba(251,113,133,0.35)]",
  },
};

function normalizeAvailability(raw: unknown) {
  if (!raw || typeof raw !== "object") {
    return {} as AvailabilityMap;
  }

  const entries = Object.entries(raw as Record<string, unknown>);
  const normalized: AvailabilityMap = {};

  entries.forEach(([key, value]) => {
    if (typeof value === "string" && AVAILABILITY_STATUS_FLOW.includes(value as AvailabilityStatus)) {
      normalized[key] = value as AvailabilityStatus;
    }
  });

  return normalized;
}

function normalizeIncidences(raw: unknown) {
  if (!Array.isArray(raw)) {
    return [] as IncidenceRow[];
  }

  return raw
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const row = item as {
        id?: unknown;
        date?: unknown;
        startTime?: unknown;
        endTime?: unknown;
        reason?: unknown;
      };

      if (
        typeof row.date !== "string" ||
        typeof row.startTime !== "string" ||
        typeof row.endTime !== "string"
      ) {
        return null;
      }

      return {
        id: typeof row.id === "string" && row.id ? row.id : `${row.date}-${row.startTime}-${row.endTime}`,
        date: row.date,
        startTime: row.startTime,
        endTime: row.endTime,
        reason: typeof row.reason === "string" ? row.reason.trim() : "",
      };
    })
    .filter((item): item is IncidenceRow => item !== null);
}

function normalizeSavedPayload(raw: unknown) {
  if (!raw || typeof raw !== "object") {
    return {
      availability: {} as AvailabilityMap,
      incidences: [] as IncidenceRow[],
      updatedAt: "",
    };
  }

  const asRecord = raw as Record<string, unknown>;

  if ("availability" in asRecord || "incidences" in asRecord || "updatedAt" in asRecord) {
    return {
      availability: normalizeAvailability(asRecord.availability),
      incidences: normalizeIncidences(asRecord.incidences),
      updatedAt: typeof asRecord.updatedAt === "string" ? asRecord.updatedAt : "",
    };
  }

  return {
    availability: normalizeAvailability(raw),
    incidences: [] as IncidenceRow[],
    updatedAt: "",
  };
}

function getErrorMessage(error: unknown, fallback: string) {
  if (!axios.isAxiosError(error)) {
    return fallback;
  }
  const response = error.response?.data as { message?: string | string[] } | undefined;
  if (Array.isArray(response?.message)) {
    return response.message.join(". ");
  }
  return response?.message ?? fallback;
}

function formatTime(hour24: number, minute: number) {
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minuteText = minute.toString().padStart(2, "0");
  return `${hour12}:${minuteText} ${suffix}`;
}

function buildTimeSlots() {
  const slots: string[] = [];

  for (let hour = 7; hour <= 22; hour += 1) {
    slots.push(formatTime(hour, 0));
  }

  return slots;
}

export default function ClassSchedulePage() {
  const router = useRouter();
  const [availability, setAvailability] = useState<AvailabilityMap>({});
  const [incidences, setIncidences] = useState<IncidenceRow[]>([]);
  const [saveMessage, setSaveMessage] = useState("");
  const [calendar, setCalendar] = useState(() => currentCalendar());
  // Calendario ya cargado y si tenía algo guardado: evita guardar la cuadrícula de otro.
  const [loadedCalendar, setLoadedCalendar] = useState({ code: "", saved: false });
  const [savedCalendars, setSavedCalendars] = useState<string[]>([]);
  // null mientras no carga: así no se puede guardar vacío por encima de lo ya capturado.
  const [teaching, setTeaching] = useState<Teaching | null>(null);
  const [savingTeaching, setSavingTeaching] = useState(false);
  const [activeSection, setActiveSection] = useState<ClassSection>("assigned");
  const [incidenceDate, setIncidenceDate] = useState("");
  const [incidenceStartTime, setIncidenceStartTime] = useState("07:00");
  const [incidenceEndTime, setIncidenceEndTime] = useState("07:30");
  const [incidenceReason, setIncidenceReason] = useState("");
  const [incidenceError, setIncidenceError] = useState("");
  const [hasPendingAvailabilityChanges, setHasPendingAvailabilityChanges] = useState(false);
  const [currentRole, setCurrentRole] = useState("");
  const [assignedClasses, setAssignedClasses] = useState<AssignedClassRow[]>([]);
  const [scheduleUsers, setScheduleUsers] = useState<ScheduleUser[]>([]);
  const [selectedScheduleUserId, setSelectedScheduleUserId] = useState("all");
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [selectedClass, setSelectedClass] = useState<AssignedClassRow | null>(null);
  const [coverTeacherUserId, setCoverTeacherUserId] = useState("");
  const [coverageNote, setCoverageNote] = useState("");
  const [coverageError, setCoverageError] = useState("");
  const [coverageMessage, setCoverageMessage] = useState("");
  const [savingCoverage, setSavingCoverage] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/");
      return;
    }

    const role = getStoredRole();
    setCurrentRole(role);

    const loadData = async () => {
      try {
        const [assignedResponse, usersResponse] = await Promise.all([
          axios.get(
            role === "manager"
              ? `${API_URL}/class-planning/sessions`
              : `${API_URL}/class-planning/my-sessions`,
            {
              headers: authHeaders(),
            },
          ),
          role === "manager"
            ? axios.get(`${API_URL}/users`, { headers: authHeaders() })
            : Promise.resolve({ data: [] }),
        ]);

        const users = (usersResponse.data as ScheduleUser[])
          .filter((user) => user.isActive && user.role !== "administrative")
          .sort((left, right) => left.fullName.localeCompare(right.fullName));
        setScheduleUsers(users);
        if (role === "manager") {
          setSelectedScheduleUserId("all");
        }

        setAssignedClasses(assignedResponse.data as AssignedClassRow[]);
      } catch {
        setAssignedClasses([]);
        setScheduleUsers([]);
      }
    };

    void loadData();
  }, [router]);

  useEffect(() => {
    if (!getStoredToken()) return;
    let cancelled = false;
    axios
      .get(`${API_URL}/teacher-availability/me?calendar=${calendar}`, { headers: authHeaders() })
      .then((response) => {
        if (cancelled) return;
        const payload = normalizeSavedPayload(response.data as unknown);
        const extra = response.data as { teaching?: Teaching; savedCalendars?: string[] };
        setAvailability(payload.availability);
        setIncidences(payload.incidences);
        setTeaching(extra.teaching ?? null);
        setSavedCalendars(extra.savedCalendars ?? []);
        setLoadedCalendar({ code: calendar, saved: payload.updatedAt !== "" });
      })
      .catch(() => {
        if (!cancelled) setSaveMessage("No se pudo cargar la disponibilidad.");
      });
    return () => {
      cancelled = true;
    };
  }, [calendar]);

  useEffect(() => {
    if (currentRole !== "manager") return;

    const loadSelectedSchedule = async () => {
      setLoadingSchedule(true);
      try {
        const endpoint =
          selectedScheduleUserId === "all"
            ? `${API_URL}/class-planning/sessions`
            : `${API_URL}/class-planning/my-sessions?userId=${encodeURIComponent(selectedScheduleUserId)}`;
        const response = await axios.get(endpoint, {
            headers: authHeaders(),
        });
        setAssignedClasses(response.data as AssignedClassRow[]);
      } catch {
        setAssignedClasses([]);
      } finally {
        setLoadingSchedule(false);
      }
    };

    void loadSelectedSchedule();
  }, [currentRole, selectedScheduleUserId]);

  const timeSlots = useMemo(() => buildTimeSlots(), []);
  const canDeleteIncidences = currentRole === "manager";
  const availabilityLocked =
    loadedCalendar.code === calendar &&
    !canEditAvailability(currentRole, loadedCalendar.saved);

  const buildAvailabilitySnapshot = (source: AvailabilityMap) => {
    return normalizeAvailability(source);
  };

  const openCoverageEditor = (assignedClass: AssignedClassRow) => {
    setSelectedClass(assignedClass);
    setCoverTeacherUserId(assignedClass.coverTeacherUserId ?? "");
    setCoverageNote(assignedClass.coverageNote ?? "");
    setCoverageError("");
    setCoverageMessage("");
  };

  const saveCoverage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedClass || currentRole !== "manager") {
      return;
    }

    setSavingCoverage(true);
    setCoverageError("");
    try {
      const { data } = await axios.patch<
        AssignedClassRow & { coverTeacherAvailabilityWarning?: string }
      >(
        `${API_URL}/class-planning/sessions/${selectedClass.id}/coverage`,
        {
          coverTeacherUserId: coverTeacherUserId || undefined,
          coverageNote: coverageNote.trim() || undefined,
        },
        { headers: authHeaders() },
      );
      const endpoint =
        selectedScheduleUserId === "all"
          ? `${API_URL}/class-planning/sessions`
          : `${API_URL}/class-planning/my-sessions?userId=${encodeURIComponent(selectedScheduleUserId)}`;
      const response = await axios.get<AssignedClassRow[]>(endpoint, {
        headers: authHeaders(),
      });
      setAssignedClasses(response.data);
      setSelectedClass(null);
      setCoverageMessage(
        data.coverTeacherAvailabilityWarning ||
          (data.isCovered
            ? `La clase quedó asignada a ${data.coverTeacherName}.`
            : "La clase volvió a quedar asignada al profesor titular."),
      );
    } catch (error) {
      setCoverageError(getErrorMessage(error, "No se pudo guardar la cobertura de la clase."));
    } finally {
      setSavingCoverage(false);
    }
  };

  /** Las incidencias van por fecha, así que no dependen del calendario ni tocan la cuadrícula. */
  const persistIncidences = async (nextIncidences: IncidenceRow[], message: string) => {
    try {
      await axios.put(`${API_URL}/teacher-availability/me`, { incidences: nextIncidences }, { headers: authHeaders() });
      setSaveMessage(message);
    } catch {
      setSaveMessage("No se pudo guardar la incidencia.");
    }
  };

  const onTeachingChange = async (next: Teaching) => {
    const previous = teaching;
    setTeaching(next);
    setSavingTeaching(true);
    try {
      await axios.put(`${API_URL}/teacher-availability/me`, { teaching: next }, { headers: authHeaders() });
      setSaveMessage("Datos guardados.");
    } catch {
      setTeaching(previous);
      setSaveMessage("No se pudieron guardar los datos.");
    } finally {
      setSavingTeaching(false);
    }
  };

  const rotateStatus = (day: string, slot: string) => {
    if (availabilityLocked) return;
    const cellKey = `${day}-${slot}`;
    setAvailability((current) => rotateAvailabilityStatus(current, cellKey));
    setHasPendingAvailabilityChanges(true);
    setSaveMessage("Tienes cambios en disponibilidad sin guardar.");
  };

  const onSaveAvailability = async () => {
    if (loadedCalendar.code !== calendar || availabilityLocked) return;
    try {
      await axios.put(
        `${API_URL}/teacher-availability/me`,
        { calendar, availability: buildAvailabilitySnapshot(availability) },
        { headers: authHeaders() },
      );
      setLoadedCalendar({ code: calendar, saved: true });
      setSavedCalendars((current) => [...new Set([...current, calendar])]);
      setHasPendingAvailabilityChanges(false);
      setSaveMessage(`Disponibilidad ${calendar} guardada correctamente.`);
    } catch {
      setSaveMessage("No se pudo guardar la disponibilidad.");
    }
  };

  const onCalendarChange = (next: string) => {
    if (hasPendingAvailabilityChanges && !window.confirm("Tienes cambios sin guardar. ¿Cambiar de calendario y descartarlos?")) {
      return;
    }
    setHasPendingAvailabilityChanges(false);
    setSaveMessage("");
    setCalendar(next);
  };

  const onCopyPrevious = async () => {
    const source = previousCalendar(calendar);
    try {
      const response = await axios.get(`${API_URL}/teacher-availability/me?calendar=${source}`, { headers: authHeaders() });
      setAvailability(normalizeSavedPayload(response.data as unknown).availability);
      setHasPendingAvailabilityChanges(true);
      setSaveMessage(`Copiada de ${source}. Revisa y guarda los cambios.`);
    } catch {
      setSaveMessage(`No se pudo copiar ${source}.`);
    }
  };

  const onAddIncidence = async () => {
    if (!incidenceDate || !incidenceStartTime || !incidenceEndTime || incidenceReason.trim().length === 0) {
      setIncidenceError("Completa fecha, horario y motivo.");
      return;
    }

    if (incidenceStartTime >= incidenceEndTime) {
      setIncidenceError("La hora de fin debe ser mayor a la hora de inicio.");
      return;
    }

    const confirmed = window.confirm(
      `Confirmar incidencia\n\nFecha: ${incidenceDate}\nHorario: ${incidenceStartTime} - ${incidenceEndTime}\nMotivo: ${incidenceReason.trim()}`,
    );

    if (!confirmed) {
      return;
    }

    const newIncidence: IncidenceRow = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: incidenceDate,
      startTime: incidenceStartTime,
      endTime: incidenceEndTime,
      reason: incidenceReason.trim(),
    };

    setIncidences((current) => {
      const next = [...current, newIncidence];
      next.sort((a, b) => {
        const keyA = `${a.date}-${a.startTime}`;
        const keyB = `${b.date}-${b.startTime}`;
        return keyA.localeCompare(keyB);
      });
      return next;
    });

    const nextIncidences = [...incidences, newIncidence].sort((a, b) => {
      const keyA = `${a.date}-${a.startTime}`;
      const keyB = `${b.date}-${b.startTime}`;
      return keyA.localeCompare(keyB);
    });

    setIncidenceError("");
    setIncidenceReason("");
    await persistIncidences(nextIncidences, "Incidencia guardada automáticamente.");
  };

  const onRemoveIncidence = async (incidenceId: string) => {
    if (!canDeleteIncidences) {
      setSaveMessage("Solo gerencia puede borrar incidencias guardadas.");
      return;
    }

    const nextIncidences = incidences.filter((item) => item.id !== incidenceId);
    setIncidences(nextIncidences);
    await persistIncidences(nextIncidences, "Incidencia eliminada y guardada automáticamente.");
  };

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-4 px-4 py-6 md:px-6">
      <header className="glass-panel fade-up p-5 md:p-6">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--ink-muted)]">
          Agenda semanal
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
          Clases
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Administra tu disponibilidad semanal, incidencias puntuales y clases asignadas.
        </p>
      </header>

      <section className="glass-panel fade-up overflow-hidden p-0" style={{ animationDelay: "90ms" }}>
        <div className="border-b border-white/10 px-4 py-3 md:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSection("availability")}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  activeSection === "availability"
                    ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                    : "border-white/15 bg-white/5 text-[var(--ink-soft)] hover:border-white/30"
                }`}
              >
                Disponibilidad
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("incidences")}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  activeSection === "incidences"
                    ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                    : "border-white/15 bg-white/5 text-[var(--ink-soft)] hover:border-white/30"
                }`}
              >
                Incidencias
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("assigned")}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  activeSection === "assigned"
                    ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                    : "border-white/15 bg-white/5 text-[var(--ink-soft)] hover:border-white/30"
                }`}
              >
                Mi horario
              </button>
            </div>

            <div className="flex items-center gap-2">
              {activeSection === "availability" ? (
                <button
                  type="button"
                  onClick={onSaveAvailability}
                  disabled={
                    availabilityLocked ||
                    loadedCalendar.code !== calendar ||
                    !hasPendingAvailabilityChanges
                  }
                  className="ui-btn ui-btn-primary h-8 px-3 text-xs"
                >
                  {availabilityLocked ? "Disponibilidad guardada" : "Guardar disponibilidad"}
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-2 min-h-5 text-xs text-[var(--ink-soft)]">
            {saveMessage ? saveMessage : hasPendingAvailabilityChanges ? "Tienes cambios en disponibilidad sin guardar." : ""}
          </div>
        </div>

        {activeSection === "availability" ? (
          <>
            <div className="flex flex-wrap items-end gap-3 border-b border-white/10 px-4 py-3 md:px-5">
              <CalendarSelect value={calendar} saved={savedCalendars} onChange={onCalendarChange} />
              {availabilityLocked ? (
                <p className="text-xs font-semibold text-[var(--accent)]">
                  Disponibilidad guardada. Solo Gerencia puede modificarla.
                </p>
              ) : loadedCalendar.code === calendar && !loadedCalendar.saved ? (
                <>
                  <p className="text-xs font-semibold text-amber-700">Aún no has guardado tu disponibilidad de {calendar}.</p>
                  {savedCalendars.includes(previousCalendar(calendar)) ? (
                    <button type="button" onClick={onCopyPrevious} className="ui-btn ui-btn-secondary ui-btn-sm">
                      Copiar de {previousCalendar(calendar)}
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
            {teaching ? (
              <div className="border-b border-white/10 px-4 py-3 md:px-5">
                <TeachingProfile value={teaching} onChange={onTeachingChange} disabled={savingTeaching} />
              </div>
            ) : null}
            <div className="border-b border-white/10 px-4 py-3 md:px-5">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-soft)]">
                {(["unset", ...AVAILABILITY_STATUS_FLOW] as AvailabilityDisplayStatus[]).map((status) => (
                  <span key={status} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-md border text-[11px] font-semibold ${STATUS_META[status].className}`}
                      aria-hidden="true"
                    >
                      {STATUS_META[status].symbol}
                    </span>
                    {STATUS_META[status].label}
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-auto">
              <div className="min-w-[490px]">
                <div
                  className="grid bg-[color:var(--panel-bg)]"
                  style={{ gridTemplateColumns: "70px repeat(7, minmax(60px, 1fr))" }}
                >
                  <div className="sticky left-0 top-0 z-30 rounded-lg border border-white/15 bg-[var(--surface-strong)] px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-soft)]">
                    Hora
                  </div>

                  {WEEK_DAYS.map((day) => (
                    <div
                      key={day}
                      className="sticky top-0 z-20 rounded-lg border border-white/15 bg-[var(--surface-strong)] px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-soft)]"
                    >
                      {day}
                    </div>
                  ))}

                  {timeSlots.map((slot) => (
                    <Fragment key={slot}>
                      <div
                        key={`${slot}-time`}
                        className="sticky left-0 z-10 rounded-lg border border-white/10 bg-[var(--surface)] px-2 py-1.5 text-[10px] font-medium text-[var(--accent)]"
                      >
                        {slot}
                      </div>

                      {WEEK_DAYS.map((day) => {
                        const cellKey = `${day}-${slot}`;
                        const status: AvailabilityDisplayStatus = availability[cellKey] ?? "unset";
                        const statusMeta = STATUS_META[status];

                        return (
                          <button
                            key={cellKey}
                            type="button"
                            onClick={() => rotateStatus(day, slot)}
                            disabled={availabilityLocked}
                            aria-label={`${day} ${slot}: ${statusMeta.label}`}
                            title={`${day} ${slot} - ${statusMeta.label}`}
                            className="group h-6 border border-white/10 bg-white/[0.02] p-0 text-left transition hover:border-white/30 hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-80"
                          >
                            <span
                              className={`flex h-full w-full items-center justify-center border text-[10px] font-semibold transition ${statusMeta.className}`}
                            >
                              {statusMeta.symbol}
                            </span>
                          </button>
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : null}

        {activeSection === "incidences" ? (
          <div className="px-4 py-3 md:px-5">
            <div className="rounded-xl border border-white/12 bg-white/[0.03] p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Registrar incidencia
              </p>

              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
                  Fecha
                  <input
                    type="date"
                    value={incidenceDate}
                    onChange={(event) => setIncidenceDate(event.target.value)}
                    className="ui-control"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
                  Hora inicio
                  <input
                    type="time"
                    step={1800}
                    value={incidenceStartTime}
                    onChange={(event) => setIncidenceStartTime(event.target.value)}
                    className="ui-control"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
                  Hora fin
                  <input
                    type="time"
                    step={1800}
                    value={incidenceEndTime}
                    onChange={(event) => setIncidenceEndTime(event.target.value)}
                    className="ui-control"
                  />
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
                  Motivo
                  <input
                    type="text"
                    value={incidenceReason}
                    onChange={(event) => setIncidenceReason(event.target.value)}
                    placeholder="Ejemplo: Cita médica"
                    className="ui-control"
                  />
                </label>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onAddIncidence} className="ui-btn ui-btn-primary h-8 px-3 text-xs">
                  Agregar incidencia
                </button>
                {incidenceError ? (
                  <span className="text-xs text-[var(--danger)]">{incidenceError}</span>
                ) : null}
              </div>

              <div className="mt-3 space-y-1.5">
                {incidences.length === 0 ? (
                  <p className="text-xs text-[var(--ink-soft)]">
                    No hay incidencias registradas.
                  </p>
                ) : (
                  incidences.map((incidence) => (
                    <div
                      key={incidence.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2 text-xs"
                    >
                      <span className="text-[var(--foreground)]">
                        {incidence.date} · {incidence.startTime} - {incidence.endTime}
                        {incidence.reason ? ` · Motivo: ${incidence.reason}` : ""}
                      </span>
                      {canDeleteIncidences ? (
                        <button
                          type="button"
                          onClick={() => onRemoveIncidence(incidence.id)}
                          className="rounded-md border border-rose-300/40 bg-rose-300/10 px-2 py-0.5 text-[11px] font-medium text-rose-700"
                        >
                          Quitar
                        </button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}

        {activeSection === "assigned" ? (
          <div className="px-4 py-3 md:px-5">
            {coverageMessage ? (
              <p role="status" className="mb-3 rounded-lg border border-emerald-300/30 bg-emerald-300/10 px-3 py-2 text-xs text-emerald-700">
                {coverageMessage}
              </p>
            ) : null}
            <WeekSchedule
              title="Mi horario"
              classes={assignedClasses}
              incidences={currentRole === "manager" ? [] : incidences}
              loading={loadingSchedule}
              emptyText="Aún no tienes clases programadas."
              showTeacher={currentRole === "manager"}
              onClassClick={currentRole === "manager" ? openCoverageEditor : undefined}
              combinedSchedule={currentRole === "manager" && selectedScheduleUserId === "all"}
              controls={
                currentRole === "manager" ? (
                  <label className="flex min-w-[230px] flex-col gap-1 text-xs text-[var(--ink-soft)]">
                    Persona
                    <select
                      value={selectedScheduleUserId}
                      onChange={(event) => setSelectedScheduleUserId(event.target.value)}
                      className="ui-control"
                    >
                      <option value="all">Todos los horarios</option>
                      {sortByLabel(scheduleUsers, (user) => user.fullName).map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null
              }
            />
          </div>
        ) : null}
      </section>

      {selectedClass && currentRole === "manager" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="coverage-editor-title"
            className="glass-panel max-h-[90vh] w-full max-w-lg overflow-y-auto p-5 shadow-2xl md:p-6"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Cambio de profesor
            </p>
            <h2 id="coverage-editor-title" className="mt-1 text-xl font-semibold">
              Asignar cobertura de clase
            </h2>
            <div className="mt-3 rounded-xl bg-[var(--background)] px-4 py-3 text-sm">
              <p className="font-semibold">{selectedClass.courseName}</p>
              <p className="mt-1 text-[var(--ink-muted)]">
                {selectedClass.subjectName} · {selectedClass.classDate} ·{" "}
                {selectedClass.startTime.slice(0, 5)}–{selectedClass.endTime.slice(0, 5)}
              </p>
              <p className="mt-1 text-[var(--ink-muted)]">
                Profesor titular: {selectedClass.teacherName}
              </p>
            </div>

            {coverageError ? (
              <p role="alert" className="mt-3 rounded-lg border border-rose-300/30 bg-rose-300/10 px-3 py-2 text-xs text-rose-700">
                {coverageError}
              </p>
            ) : null}

            <form className="mt-4 grid gap-4" onSubmit={(event) => void saveCoverage(event)}>
              <label className="text-sm font-semibold">
                Persona que cubrirá
                <select
                  className="ui-control mt-1 w-full"
                  value={coverTeacherUserId}
                  onChange={(event) => setCoverTeacherUserId(event.target.value)}
                >
                  <option value="">Profesor titular (sin cambio)</option>
                  {sortByLabel(
                    scheduleUsers.filter((user) => user.id !== selectedClass.teacherUserId),
                    (user) => user.fullName,
                  ).map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Motivo o incidencia
                <textarea
                  className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                  rows={3}
                  maxLength={260}
                  value={coverageNote}
                  onChange={(event) => setCoverageNote(event.target.value)}
                  placeholder="Ej. incapacidad, permiso o cambio extraordinario."
                />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={() => setSelectedClass(null)}
                  disabled={savingCoverage}
                >
                  Cancelar
                </button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={savingCoverage}>
                  {savingCoverage ? "Guardando..." : "Guardar cambio"}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </div>
  );
}
