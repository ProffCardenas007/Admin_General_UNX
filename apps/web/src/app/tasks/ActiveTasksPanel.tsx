"use client";

import { useEffect, useState } from "react";
import {
  authorizedHoursFor,
  formatActiveDuration,
  formatClock,
  isTimerStale,
  summarizeActiveTasks,
  timerProgress,
  totalTimerSeconds,
} from "./timer";
import type { AvailableTaskGroup } from "./taskLogic";
import type { TaskRow } from "./types";

const academyStyles: Record<
  AvailableTaskGroup["academy"],
  {
    activeTab: string;
    inactiveTab: string;
    panel: string;
    count: string;
    card: string;
    status: string;
  }
> = {
  mathematics: {
    activeTab: "border-blue-600 bg-blue-600 text-white shadow-sm",
    inactiveTab: "border-blue-200 bg-blue-50 text-blue-800 hover:border-blue-300 hover:bg-blue-100",
    panel: "border-blue-200 bg-blue-50/40",
    count: "border-blue-200 bg-blue-100 text-blue-800",
    card: "border-blue-200 bg-white",
    status: "text-blue-700",
  },
  spanish: {
    activeTab: "border-amber-600 bg-amber-600 text-white shadow-sm",
    inactiveTab: "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300 hover:bg-amber-100",
    panel: "border-amber-200 bg-amber-50/40",
    count: "border-amber-200 bg-amber-100 text-amber-800",
    card: "border-amber-200 bg-white",
    status: "text-amber-700",
  },
  other: {
    activeTab: "border-violet-600 bg-violet-600 text-white shadow-sm",
    inactiveTab: "border-violet-200 bg-violet-50 text-violet-800 hover:border-violet-300 hover:bg-violet-100",
    panel: "border-violet-200 bg-violet-50/40",
    count: "border-violet-200 bg-violet-100 text-violet-800",
    card: "border-violet-200 bg-white",
    status: "text-violet-700",
  },
};

/**
 * "Mis tareas en curso": the person's tasks that are running or paused, each with
 * the time already saved, how much of the authorized hours it has used and the
 * buttons to start, pause or finish it.
 */
export default function ActiveTasksPanel({
  tasks,
  availableTaskGroups,
  canClaim,
  projectLabel,
  savingTaskId,
  onClaim,
  onStart,
  onPause,
  onFinish,
  onRequestExtension,
}: {
  /** Already filtered to the signed-in person's running and paused tasks. */
  tasks: TaskRow[];
  /** Compatible pending tasks published without an assignee, grouped by academy. */
  availableTaskGroups: AvailableTaskGroup[];
  canClaim: boolean;
  projectLabel: (projectId: string) => string;
  savingTaskId: string;
  onClaim: (taskId: string) => void;
  onStart: (taskId: string) => void;
  onPause: (taskId: string) => void;
  onFinish: (taskId: string) => void;
  onRequestExtension: (task: TaskRow) => void;
}) {
  const hasRunning = tasks.some((task) => !!task.timerStartedAt);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [openAvailableProjects, setOpenAvailableProjects] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedAvailableAcademy, setSelectedAvailableAcademy] =
    useState<AvailableTaskGroup["academy"]>("mathematics");
  const availableCount = availableTaskGroups.reduce(
    (total, group) => total + group.total,
    0,
  );
  const selectedAvailableGroup =
    availableTaskGroups.find(
      (group) => group.academy === selectedAvailableAcademy,
    ) ?? availableTaskGroups[0];
  const toggleAvailableProject = (projectId: string) => {
    setOpenAvailableProjects((current) => {
      const next = new Set(current);
      if (next.has(projectId)) {
        next.delete(projectId);
      } else {
        next.add(projectId);
      }
      return next;
    });
  };

  // Tick every second only while a timer is actually running.
  useEffect(() => {
    if (!hasRunning) {
      return;
    }
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [hasRunning]);

  const summary = summarizeActiveTasks(tasks, nowMs);

  return (
    <>
      <section
        className="mt-5 overflow-hidden rounded-2xl border-2 border-emerald-300 bg-white p-4 shadow-[0_14px_35px_rgba(5,150,105,0.12)]"
        aria-label="Mis tareas en curso"
      >
      <div className="-mx-4 -mt-4 flex flex-col gap-4 border-b border-emerald-700 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-600 px-5 py-5 text-white md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/15 text-sm font-black shadow-inner">
            01
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-100">
              Seguimiento personal
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
              Mis tareas en curso
            </h2>
            <p className="mt-1 max-w-3xl text-sm font-medium text-emerald-50/90">
              El tiempo se guarda al pausar o finalizar. Al iniciar otra tarea, la que estaba corriendo se pausa
              sola.
            </p>
          </div>
        </div>
        {tasks.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full border border-white/50 bg-white px-3 py-1.5 text-emerald-800 shadow-sm">
              {summary.running} corriendo
            </span>
            <span className="rounded-full border border-white/50 bg-white px-3 py-1.5 text-amber-800 shadow-sm">
              {summary.paused} en pausa
            </span>
            <span className="rounded-full border border-white/40 bg-white/15 px-3 py-1.5 text-white">
              Tiempo registrado: {formatActiveDuration({ activeSeconds: summary.totalSeconds }, nowMs)}
            </span>
          </div>
        ) : null}
      </div>

      {tasks.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--ink-muted)]">
          No tienes tareas en curso ni en pausa. Inicia una desde la lista de abajo y aparecerá aquí con su
          tiempo.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => {
            const running = task.status === "doing";
            const progress = timerProgress(task, nowMs);
            const stale = running && isTimerStale(task, nowMs);
            const saving = savingTaskId === task.id;

            return (
              <article
                key={task.id}
                className={`flex flex-col rounded-2xl border p-4 ${
                  progress.over
                    ? "border-red-300 bg-red-50"
                    : running
                      ? "border-emerald-300 bg-emerald-50/40"
                      : "border-[var(--line)] bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-2 text-xs font-semibold ${
                      running ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        running ? "animate-pulse bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    {running ? "En curso" : "En pausa"}
                  </span>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">{task.code}</span>
                </div>

                <p className="mt-2 break-words text-sm font-semibold">{task.title}</p>
                <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]" title={projectLabel(task.projectId)}>
                  {projectLabel(task.projectId)}
                </p>

                <p
                  className={`mt-3 font-mono text-3xl font-bold ${
                    progress.over ? "text-red-700" : "text-[var(--foreground)]"
                  }`}
                  aria-label="Tiempo acumulado"
                >
                  {formatClock(totalTimerSeconds(task, nowMs))}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {running && task.timerStartedAt
                    ? `Corriendo desde las ${new Date(task.timerStartedAt).toLocaleTimeString("es-MX", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : "Tiempo guardado"}
                </p>

                {progress.limitSeconds > 0 ? (
                  <div className="mt-3">
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--background)]">
                      <div
                        className={`h-full rounded-full ${progress.over ? "bg-[var(--danger)]" : "bg-[var(--accent)]"}`}
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {formatActiveDuration(task, nowMs)} de {authorizedHoursFor(task).toFixed(1)} h autorizadas
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--ink-muted)]">Sin horas estimadas</p>
                )}

                {progress.over ? (
                  <button
                    type="button"
                    onClick={() => onRequestExtension(task)}
                    className="ui-btn ui-btn-secondary ui-btn-sm mt-3"
                  >
                    Superaste el tiempo · Solicitar más horas
                  </button>
                ) : null}

                {stale ? (
                  <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Lleva más de 10 horas corriendo. ¿Olvidaste pausarlo? Pausa para guardar el tiempo.
                  </p>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-2">
                  {running ? (
                    <button
                      type="button"
                      onClick={() => onPause(task.id)}
                      disabled={saving}
                      className="ui-btn ui-btn-secondary ui-btn-sm disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      Pausar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStart(task.id)}
                      disabled={saving}
                      className="ui-btn ui-btn-primary ui-btn-sm disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      Reanudar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onFinish(task.id)}
                    disabled={saving}
                    className="ui-btn ui-btn-secondary ui-btn-sm disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    Finalizar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      </section>

      <section
        className="mt-6 overflow-hidden rounded-2xl border-2 border-sky-300 bg-sky-50/30 p-4 shadow-[0_14px_35px_rgba(2,132,199,0.12)]"
        aria-label="Tareas disponibles para tomar"
      >
        <div className="-mx-4 -mt-4 flex flex-col gap-4 border-b border-sky-700 bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-600 px-5 py-5 text-white md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/15 text-sm font-black shadow-inner">
              02
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-100">
                Nuevas oportunidades
              </p>
              <h3 className="mt-1 text-2xl font-black tracking-tight text-white">
                Tareas disponibles para tomar
              </h3>
              <p className="mt-1 max-w-3xl text-sm font-medium text-sky-50/90">
                Actividades publicadas sin responsable. Al tomar una, quedará asignada a tu usuario.
              </p>
            </div>
          </div>
          <span className="w-fit rounded-full border border-white/50 bg-white px-3 py-1.5 text-xs font-black text-sky-800 shadow-sm">
            {availableCount} disponibles
          </span>
        </div>

        {availableCount === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--line)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--ink-muted)]">
            No hay tareas disponibles por el momento.
          </p>
        ) : (
          <div className="mt-4">
            <div
              className="flex gap-2 overflow-x-auto pb-2"
              role="tablist"
              aria-label="Academias con tareas disponibles"
            >
              {availableTaskGroups.map((group) => {
                const selected = group.academy === selectedAvailableGroup.academy;
                const styles = academyStyles[group.academy];
                return (
                  <button
                    key={group.academy}
                    type="button"
                    role="tab"
                    id={`available-academy-tab-${group.academy}`}
                    aria-selected={selected}
                    aria-controls={`available-academy-panel-${group.academy}`}
                    onClick={() => setSelectedAvailableAcademy(group.academy)}
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                      selected ? styles.activeTab : styles.inactiveTab
                    }`}
                  >
                    {group.label}
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        selected ? "bg-white/20 text-white" : styles.count
                      }`}
                    >
                      {group.total}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedAvailableGroup ? (
              <section
                id={`available-academy-panel-${selectedAvailableGroup.academy}`}
                role="tabpanel"
                aria-labelledby={`available-academy-tab-${selectedAvailableGroup.academy}`}
                className={`mt-2 rounded-2xl border p-3 md:p-4 ${
                  academyStyles[selectedAvailableGroup.academy].panel
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-semibold">{selectedAvailableGroup.label}</h4>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Selecciona un proyecto para consultar sus tareas disponibles.
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      academyStyles[selectedAvailableGroup.academy].count
                    }`}
                  >
                    {selectedAvailableGroup.total} disponibles
                  </span>
                </div>

                <div className="space-y-2">
                  {selectedAvailableGroup.projects.map((projectGroup) => {
                    const isOpen = openAvailableProjects.has(projectGroup.projectId);
                    const panelId = `available-project-${projectGroup.projectId}`;
                    return (
                      <div
                        key={projectGroup.projectId}
                        className="overflow-hidden rounded-xl border border-white/80 bg-white shadow-sm"
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggleAvailableProject(projectGroup.projectId)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">
                              {projectGroup.label}
                            </span>
                            <span className="text-xs text-[var(--ink-muted)]">
                              {projectGroup.tasks.length} tarea(s) disponible(s)
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold text-[var(--accent)]">
                            {isOpen ? "Ocultar −" : "Desplegar +"}
                          </span>
                        </button>
                        {isOpen ? (
                          <div id={panelId} className="grid gap-3 border-t border-[var(--line)] p-3 md:grid-cols-2 xl:grid-cols-3">
                            {projectGroup.tasks.map((task) => {
                              const saving = savingTaskId === task.id;
                              return (
                                <article
                                  key={task.id}
                                  className={`flex flex-col rounded-2xl border p-4 shadow-sm ${
                                    academyStyles[selectedAvailableGroup.academy].card
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`text-xs font-semibold ${
                                        academyStyles[selectedAvailableGroup.academy].status
                                      }`}
                                    >
                                      Disponible
                                    </span>
                                    <span className="font-mono text-xs text-[var(--ink-muted)]">{task.code}</span>
                                  </div>
                                  <p className="mt-2 break-words text-sm font-semibold">{task.title}</p>
                                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{projectLabel(task.projectId)}</p>
                                  {task.description ? (
                                    <p className="mt-3 line-clamp-3 text-sm text-[var(--ink-muted)]">{task.description}</p>
                                  ) : null}
                                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                                    <span className="rounded-full border border-[var(--line)] bg-white px-2 py-1">
                                      {Number(task.estimatedHours ?? 0).toFixed(1)} h estimadas
                                    </span>
                                    {task.dueDate ? (
                                      <span className="rounded-full border border-[var(--line)] bg-white px-2 py-1">
                                        Vence {task.dueDate.slice(0, 10)}
                                      </span>
                                    ) : null}
                                  </div>
                                  {canClaim ? (
                                    <button
                                      type="button"
                                      onClick={() => onClaim(task.id)}
                                      disabled={saving}
                                      className="ui-btn ui-btn-primary ui-btn-sm mt-4 disabled:cursor-not-allowed disabled:opacity-70"
                                    >
                                      {saving ? "Tomando..." : "Tomar tarea"}
                                    </button>
                                  ) : (
                                    <p className="mt-4 text-xs text-[var(--ink-muted)]">
                                      Disponible para líderes y colaboradores.
                                    </p>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </section>
    </>
  );
}
