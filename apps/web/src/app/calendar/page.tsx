"use client";

import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  API_URL,
  authHeaders,
  getStoredRole,
  getStoredToken,
  getStoredUserId,
} from "../../lib/api";
import { sortByLabel } from "../../lib/sort";

type TaskStatus = "todo" | "doing" | "paused" | "blocked" | "done";

type TaskRow = {
  id: string;
  code: string;
  title: string;
  assigneeId?: string;
  status: TaskStatus;
  dueDate?: string;
  completionOutcome?: "completed" | "not_completed" | null;
};

type UserRow = {
  id: string;
  fullName: string;
  role: "manager" | "lead" | "worker";
};

const ALL_VISIBLE_USERS = "__all_visible_users__";
const UNASSIGNED = "__unassigned__";

const monthFormatter = new Intl.DateTimeFormat("es-MX", {
  month: "long",
  year: "numeric",
});

const fullDateFormatter = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const shortWeekdayFormatter = new Intl.DateTimeFormat("es-MX", {
  weekday: "short",
});

const statusLabels: Record<TaskStatus, string> = {
  todo: "Por hacer",
  doing: "En curso",
  paused: "Pausada",
  blocked: "Bloqueada",
  done: "Finalizada",
};

const statusStyles: Record<
  TaskStatus,
  { dot: string; chip: string; text: string }
> = {
  todo: {
    dot: "bg-slate-400",
    chip: "border-slate-200 bg-slate-100",
    text: "text-slate-700",
  },
  doing: {
    dot: "bg-sky-500",
    chip: "border-sky-200 bg-sky-100",
    text: "text-sky-800",
  },
  paused: {
    dot: "bg-amber-500",
    chip: "border-amber-200 bg-amber-100",
    text: "text-amber-800",
  },
  blocked: {
    dot: "bg-red-500",
    chip: "border-red-200 bg-red-100",
    text: "text-red-800",
  },
  done: {
    dot: "bg-emerald-500",
    chip: "border-emerald-200 bg-emerald-100",
    text: "text-emerald-800",
  },
};

const toDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
};

const addDays = (date: Date, amount: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
};

const startOfMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1);

const addMonths = (date: Date, amount: number) =>
  new Date(date.getFullYear(), date.getMonth() + amount, 1);

const buildMonthGrid = (month: Date) => {
  const monthStart = startOfMonth(month);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const firstDay = addDays(monthStart, -((monthStart.getDay() + 6) % 7));
  const lastDay = addDays(monthEnd, 6 - ((monthEnd.getDay() + 6) % 7));
  const days: Date[] = [];

  for (let cursor = firstDay; cursor <= lastDay; cursor = addDays(cursor, 1)) {
    days.push(new Date(cursor));
  }
  return days;
};

const taskStatusLabel = (task: TaskRow) =>
  task.status === "done" && task.completionOutcome === "not_completed"
    ? "No completada"
    : statusLabels[task.status];

export default function CalendarPage() {
  const router = useRouter();
  const [role, setRole] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentMonth, setCurrentMonth] = useState(() =>
    startOfMonth(new Date()),
  );
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [selectedAssigneeId, setSelectedAssigneeId] = useState("");
  const [showDoneTasks, setShowDoneTasks] = useState(false);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/");
      return;
    }

    const savedRole = getStoredRole();
    const savedUserId = getStoredUserId();
    if (savedRole === "administrative") {
      router.replace("/academic/reservations");
      return;
    }

    setRole(savedRole);
    setCurrentUserId(savedUserId);

    const loadCalendar = async () => {
      try {
        const headers = authHeaders();
        const usersRequest = axios.get<UserRow[]>(`${API_URL}/users`, {
          headers,
        });
        let loadedTasks: TaskRow[];

        if (savedRole === "lead") {
          const [myTasks, assignedTasks] = await Promise.all([
            axios.get<TaskRow[]>(`${API_URL}/tasks`, {
              headers,
              params: { scope: "my" },
            }),
            axios.get<TaskRow[]>(`${API_URL}/tasks`, {
              headers,
              params: { scope: "assigned" },
            }),
          ]);
          loadedTasks = [
            ...new Map(
              [...myTasks.data, ...assignedTasks.data].map((task) => [
                task.id,
                task,
              ]),
            ).values(),
          ];
        } else if (savedRole === "worker") {
          const response = await axios.get<TaskRow[]>(`${API_URL}/tasks`, {
            headers,
            params: { scope: "my" },
          });
          loadedTasks = response.data;
        } else {
          const response = await axios.get<TaskRow[]>(`${API_URL}/tasks`, {
            headers,
          });
          loadedTasks = response.data;
        }

        const usersResponse = await usersRequest;
        setUsers(usersResponse.data);
        setTasks(loadedTasks);
        setSelectedAssigneeId(
          savedRole === "manager" || savedRole === "lead"
            ? ALL_VISIBLE_USERS
            : savedUserId,
        );
        setError("");
      } catch {
        setError("No se pudo cargar el calendario de entregas.");
      } finally {
        setLoading(false);
      }
    };

    void loadCalendar();
  }, [router]);

  const canFilterAssignees = role === "manager" || role === "lead";
  const userOptions = useMemo(() => {
    if (role === "manager") {
      return users.filter((user) => user.role !== "manager");
    }
    if (role === "lead") {
      return users.filter(
        (user) => user.role === "worker" && user.id !== currentUserId,
      );
    }
    return [];
  }, [currentUserId, role, users]);

  const usersById = useMemo(
    () => Object.fromEntries(users.map((user) => [user.id, user])),
    [users],
  );

  const visibleTasks = useMemo(
    () =>
      tasks
        .filter((task) => Boolean(task.dueDate))
        .filter((task) => showDoneTasks || task.status !== "done")
        .filter((task) => {
          if (!canFilterAssignees) {
            return task.assigneeId === currentUserId;
          }
          if (selectedAssigneeId === ALL_VISIBLE_USERS) {
            return true;
          }
          if (selectedAssigneeId === UNASSIGNED) {
            return !task.assigneeId;
          }
          return task.assigneeId === selectedAssigneeId;
        })
        .sort(
          (first, second) =>
            (first.dueDate ?? "").localeCompare(second.dueDate ?? "") ||
            first.code.localeCompare(second.code),
        ),
    [
      canFilterAssignees,
      currentUserId,
      selectedAssigneeId,
      showDoneTasks,
      tasks,
    ],
  );

  const tasksByDate = useMemo(
    () =>
      visibleTasks.reduce<Record<string, TaskRow[]>>((grouped, task) => {
        const dateKey = task.dueDate!.slice(0, 10);
        grouped[dateKey] ??= [];
        grouped[dateKey].push(task);
        return grouped;
      }, {}),
    [visibleTasks],
  );

  const monthDays = useMemo(
    () => buildMonthGrid(currentMonth),
    [currentMonth],
  );
  const selectedTasks = tasksByDate[selectedDate] ?? [];
  const selectedDateLabel = fullDateFormatter.format(
    parseLocalDate(selectedDate),
  );
  const todayKey = toDateKey(new Date());

  const moveMonth = (amount: number) => {
    const nextMonth = addMonths(currentMonth, amount);
    setCurrentMonth(nextMonth);
    setSelectedDate(toDateKey(nextMonth));
  };

  const goToday = () => {
    const today = new Date();
    setCurrentMonth(startOfMonth(today));
    setSelectedDate(toDateKey(today));
  };

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 md:px-8 md:py-10">
      <section className="glass-panel fade-up p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              Tareas
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              Calendario de entregas
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
              Consulta únicamente la fecha compromiso de las tareas.
            </p>
          </div>
          <Link href="/tasks" className="ui-btn ui-btn-secondary">
            Volver a tareas
          </Link>
        </div>

        <div className="mt-5 flex flex-wrap items-end gap-3">
          {canFilterAssignees ? (
            <label className="min-w-[240px] flex-1 text-xs text-[var(--ink-muted)] md:max-w-sm">
              Responsable
              <select
                value={selectedAssigneeId}
                onChange={(event) => setSelectedAssigneeId(event.target.value)}
                className="ui-control mt-1"
              >
                <option value={ALL_VISIBLE_USERS}>Todos los responsables</option>
                <option value={UNASSIGNED}>Sin responsable</option>
                <option value={currentUserId}>Mis tareas</option>
                {sortByLabel(userOptions, (user) => user.fullName).map(
                  (user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName}
                    </option>
                  ),
                )}
              </select>
            </label>
          ) : null}

          <label className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm">
            <input
              type="checkbox"
              checked={showDoneTasks}
              onChange={(event) => setShowDoneTasks(event.target.checked)}
            />
            Mostrar finalizadas
          </label>

          <div className="flex flex-wrap gap-2 md:ml-auto">
            <button
              type="button"
              onClick={() => moveMonth(-1)}
              className="ui-btn ui-btn-secondary ui-btn-sm"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={goToday}
              className="ui-btn ui-btn-secondary ui-btn-sm"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => moveMonth(1)}
              className="ui-btn ui-btn-secondary ui-btn-sm"
            >
              Siguiente
            </button>
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
        <article className="kpi-card overflow-hidden p-0">
          <div className="border-b border-[var(--line)] px-5 py-4">
            <h2 className="text-xl font-semibold capitalize">
              {monthFormatter.format(currentMonth)}
            </h2>
          </div>

          {loading ? (
            <div className="p-5">
              <div className="ui-skeleton h-80 w-full" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="grid min-w-[780px] grid-cols-7 gap-px bg-[var(--line)]">
                {monthDays.slice(0, 7).map((day) => (
                  <div
                    key={`weekday-${toDateKey(day)}`}
                    className="bg-[var(--background)] px-3 py-2 text-center text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]"
                  >
                    {shortWeekdayFormatter.format(day).replace(".", "")}
                  </div>
                ))}

                {monthDays.map((day) => {
                  const dateKey = toDateKey(day);
                  const dayTasks = tasksByDate[dateKey] ?? [];
                  const isSelected = selectedDate === dateKey;
                  const isToday = todayKey === dateKey;
                  const isCurrentMonth =
                    day.getMonth() === currentMonth.getMonth();
                  const shownTasks = dayTasks.slice(0, 3);

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => setSelectedDate(dateKey)}
                      className={`min-h-[132px] bg-white p-3 text-left transition hover:bg-[var(--background)] ${
                        isSelected
                          ? "ring-2 ring-inset ring-[var(--accent)]"
                          : ""
                      } ${isCurrentMonth ? "" : "opacity-50"}`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                            isToday
                              ? "bg-[var(--accent)] text-white"
                              : "text-[var(--foreground)]"
                          }`}
                        >
                          {day.getDate()}
                        </span>
                        {dayTasks.length > 0 ? (
                          <span className="text-xs text-[var(--ink-muted)]">
                            {dayTasks.length}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2 space-y-1">
                        {shownTasks.map((task) => {
                          const style = statusStyles[task.status];
                          return (
                            <div
                              key={task.id}
                              className={`rounded-lg border px-2 py-1 text-xs ${style.chip} ${style.text}`}
                            >
                              <p className="truncate font-semibold">
                                {task.code} · {task.title}
                              </p>
                            </div>
                          );
                        })}
                        {dayTasks.length > shownTasks.length ? (
                          <p className="px-1 text-xs font-semibold text-[var(--ink-muted)]">
                            +{dayTasks.length - shownTasks.length} más
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </article>

        <aside className="kpi-card p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Entregas del día
          </p>
          <h2 className="mt-1 text-xl font-semibold capitalize">
            {selectedDateLabel}
          </h2>

          {loading ? (
            <div className="mt-4 ui-skeleton h-24 w-full" />
          ) : selectedTasks.length === 0 ? (
            <p className="ui-empty mt-4 px-4 py-3 text-sm">
              No hay tareas con entrega programada.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {selectedTasks.map((task) => {
                const assignee = task.assigneeId
                  ? usersById[task.assigneeId]
                  : undefined;
                const style = statusStyles[task.status];
                return (
                  <article
                    key={task.id}
                    className="rounded-2xl border border-[var(--line)] bg-white p-4"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`}
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-[var(--ink-muted)]">
                          {task.code}
                        </p>
                        <h3 className="mt-1 font-semibold">{task.title}</h3>
                        <p className="mt-2 text-xs text-[var(--ink-muted)]">
                          {taskStatusLabel(task)} ·{" "}
                          {assignee?.fullName ?? "Sin responsable"}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}
