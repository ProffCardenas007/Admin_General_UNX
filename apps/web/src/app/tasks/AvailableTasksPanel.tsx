"use client";

import { useState } from "react";
import type { AvailableTaskGroup } from "./taskLogic";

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

export default function AvailableTasksPanel({
  groups,
  canClaim,
  projectLabel,
  savingTaskId,
  onClaim,
}: {
  groups: AvailableTaskGroup[];
  canClaim: boolean;
  projectLabel: (projectId: string) => string;
  savingTaskId: string;
  onClaim: (taskId: string) => void;
}) {
  const [openProjects, setOpenProjects] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedAcademy, setSelectedAcademy] =
    useState<AvailableTaskGroup["academy"]>("mathematics");
  const availableCount = groups.reduce(
    (total, group) => total + group.total,
    0,
  );
  const selectedGroup =
    groups.find((group) => group.academy === selectedAcademy) ?? groups[0];

  const toggleProject = (projectId: string) => {
    setOpenProjects((current) => {
      const next = new Set(current);
      if (next.has(projectId)) {
        next.delete(projectId);
      } else {
        next.add(projectId);
      }
      return next;
    });
  };

  return (
    <section
      className="overflow-hidden rounded-2xl border-2 border-sky-300 bg-sky-50/30 p-4 shadow-[0_14px_35px_rgba(2,132,199,0.12)]"
      aria-label="Tareas disponibles para tomar"
    >
      <div className="-mx-4 -mt-4 flex flex-col gap-4 border-b border-sky-700 bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-600 px-5 py-5 text-white md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/15 text-sm font-black shadow-inner">
            03
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-100">
              Nuevas oportunidades
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
              Tareas disponibles para tomar
            </h2>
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
            {groups.map((group) => {
              const selected = group.academy === selectedGroup.academy;
              const styles = academyStyles[group.academy];
              return (
                <button
                  key={group.academy}
                  type="button"
                  role="tab"
                  id={`available-academy-tab-${group.academy}`}
                  aria-selected={selected}
                  aria-controls={`available-academy-panel-${group.academy}`}
                  onClick={() => setSelectedAcademy(group.academy)}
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

          {selectedGroup ? (
            <section
              id={`available-academy-panel-${selectedGroup.academy}`}
              role="tabpanel"
              aria-labelledby={`available-academy-tab-${selectedGroup.academy}`}
              className={`mt-2 rounded-2xl border p-3 md:p-4 ${
                academyStyles[selectedGroup.academy].panel
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{selectedGroup.label}</h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Selecciona un proyecto para consultar sus tareas disponibles.
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    academyStyles[selectedGroup.academy].count
                  }`}
                >
                  {selectedGroup.total} disponibles
                </span>
              </div>

              <div className="space-y-2">
                {selectedGroup.projects.map((projectGroup) => {
                  const isOpen = openProjects.has(projectGroup.projectId);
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
                        onClick={() => toggleProject(projectGroup.projectId)}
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
                        <div
                          id={panelId}
                          className="grid gap-3 border-t border-[var(--line)] p-3 md:grid-cols-2 xl:grid-cols-3"
                        >
                          {projectGroup.tasks.map((task) => {
                            const saving = savingTaskId === task.id;
                            return (
                              <article
                                key={task.id}
                                className={`flex flex-col rounded-2xl border p-4 shadow-sm ${
                                  academyStyles[selectedGroup.academy].card
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-xs font-semibold ${
                                      academyStyles[selectedGroup.academy].status
                                    }`}
                                  >
                                    Disponible
                                  </span>
                                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                                    {task.code}
                                  </span>
                                </div>
                                <p className="mt-2 break-words text-sm font-semibold">
                                  {task.title}
                                </p>
                                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                                  {projectLabel(task.projectId)}
                                </p>
                                {task.description ? (
                                  <p className="mt-3 line-clamp-3 text-sm text-[var(--ink-muted)]">
                                    {task.description}
                                  </p>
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
  );
}
