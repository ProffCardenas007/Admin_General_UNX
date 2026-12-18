"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { useRouter } from "next/navigation";
import { API_URL, authHeaders, getStoredRole, getStoredToken } from "../../../lib/api";
import CubicleDayGrid from "./CubicleDayGrid";
import { getDayOccupancy, type DayOccupancy } from "./dayOccupancy";
import { canReleaseReservation } from "./reservationPermissions";
import { selectTimeSlot } from "./timeSelection";

type Resource = {
  id: string;
  name: string;
  location: string | null;
  quantity: number;
  isActive: boolean;
};

type Reservation = {
  id: string;
  resourceId: string;
  resourceName: string;
  startAt: string;
  endAt: string;
  isMine: boolean;
  className?: string;
  notes?: string | null;
  reservedBy: string;
};

type PrintRequest = {
  id: string;
  quantity: number;
  neededBy: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  requestedBy: string;
  createdAt: string;
};

const WEEK_DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const ACADEMIC_SITES = ["López Cotilla", "Américas", "Medicina"] as const;
const MAX_PRINT_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const PRINT_FILE_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg";
const DAY_OCCUPANCY_META: Record<
  DayOccupancy,
  { label: string; className: string; labelClassName: string; dotClassName: string }
> = {
  free: {
    label: "Libre",
    className: "border-emerald-200/80 bg-emerald-50/70 hover:border-emerald-300",
    labelClassName: "text-emerald-700",
    dotClassName: "bg-emerald-400",
  },
  partial: {
    label: "Medio lleno",
    className: "border-amber-200/80 bg-amber-50/70 hover:border-amber-300",
    labelClassName: "text-amber-700",
    dotClassName: "bg-amber-400",
  },
  full: {
    label: "Todo lleno",
    className: "border-rose-200/80 bg-rose-50/70 hover:border-rose-300",
    labelClassName: "text-rose-700",
    dotClassName: "bg-rose-400",
  },
};
const monthFormatter = new Intl.DateTimeFormat("es-MX", {
  month: "long",
  year: "numeric",
});
const dateFormatter = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
});
const dateTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function subscribeToStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function emptySnapshot() {
  return "";
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function buildMonthGrid(month: Date) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = addDays(firstDay, -startOffset);
  return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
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

function reservationOverlaps(
  reservation: Reservation,
  startAt: Date,
  endAt: Date,
) {
  return new Date(reservation.startAt) < endAt && new Date(reservation.endAt) > startAt;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AcademicReservationsPage({
  initialPrintModalOpen = false,
}: {
  initialPrintModalOpen?: boolean;
}) {
  const router = useRouter();
  const role = useSyncExternalStore(
    subscribeToStorage,
    getStoredRole,
    emptySnapshot,
  );
  const canManage = role === "manager" || role === "administrative";
  const canReserve = role === "manager" || role === "lead" || role === "worker";
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const monthKey = `${month.getFullYear()}-${`${month.getMonth() + 1}`.padStart(2, "0")}`;
  const gridDays = useMemo(() => buildMonthGrid(month), [month]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [printRequests, setPrintRequests] = useState<PrintRequest[]>([]);
  const [loadedMonth, setLoadedMonth] = useState("");
  const [selectedResourceId, setSelectedResourceId] = useState("");
  const [selectedSite, setSelectedSite] = useState<string>(ACADEMIC_SITES[0]);
  const [resourceLocation, setResourceLocation] = useState<string>(ACADEMIC_SITES[0]);
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [scheduleVisible, setScheduleVisible] = useState(false);
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(initialPrintModalOpen);
  const [notes, setNotes] = useState("");
  const [printFile, setPrintFile] = useState<File | null>(null);
  const [printQuantity, setPrintQuantity] = useState("1");
  const [printNeededBy, setPrintNeededBy] = useState("");
  const [resourceName, setResourceName] = useState("");
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [siteDrafts, setSiteDrafts] = useState<Record<string, string>>({});
  const [deletingResourceId, setDeletingResourceId] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingReservation, setSavingReservation] = useState(false);
  const [submittingPrintRequest, setSubmittingPrintRequest] = useState(false);
  const [processingPrintRequestId, setProcessingPrintRequestId] = useState("");

  const loadData = useCallback(async (isCurrent: () => boolean = () => true) => {
    if (!getStoredToken()) {
      return;
    }

    const from = new Date(gridDays[0]);
    from.setHours(0, 0, 0, 0);
    const to = addDays(gridDays[gridDays.length - 1], 1);
    to.setHours(0, 0, 0, 0);
    const resourceUrl = canManage
      ? `${API_URL}/academic/resources/manage`
      : `${API_URL}/academic/resources`;

    try {
      const printRequestsPromise = canManage
        ? axios.get<PrintRequest[]>(`${API_URL}/academic/print-requests/manage`, {
            headers: authHeaders(),
          })
        : Promise.resolve({ data: [] as PrintRequest[] });
      const [resourceResponse, reservationResponse, printRequestResponse] = await Promise.all([
        axios.get<Resource[]>(resourceUrl, { headers: authHeaders() }),
        axios.get<Reservation[]>(`${API_URL}/academic/reservations`, {
          headers: authHeaders(),
          params: { from: from.toISOString(), to: to.toISOString() },
        }),
        printRequestsPromise,
      ]);
      if (!isCurrent()) {
        return;
      }
      const nextResources = resourceResponse.data;
      setResources(nextResources);
      setReservations(reservationResponse.data);
      setPrintRequests(printRequestResponse.data);
      setLoadedMonth(monthKey);
      setLoadingError("");
    } catch (error) {
      if (isCurrent()) {
        setLoadingError(getErrorMessage(error, "No se pudo cargar el calendario de material."));
      }
    }
  }, [canManage, gridDays, monthKey]);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/");
      return;
    }
    let active = true;
    void loadData(() => active);
    return () => {
      active = false;
    };
  }, [loadData, router]);

  const activeResources = resources.filter((resource) => resource.isActive);
  const site = selectedSite;
  const siteResources = activeResources.filter((resource) => (resource.location ?? "") === site);
  const selectedResource =
    siteResources.find((resource) => resource.id === selectedResourceId) ?? siteResources[0];
  const selectedResourceReservations = reservations.filter(
    (reservation) => reservation.resourceId === selectedResource?.id,
  );
  const startAt = new Date(`${selectedDate}T${startTime}:00`);
  const endAt = new Date(`${selectedDate}T${endTime}:00`);
  const hasValidSlot =
    Number.isFinite(startAt.getTime()) &&
    Number.isFinite(endAt.getTime()) &&
    endAt > startAt &&
    startAt > new Date();
  const overlappingCount = hasValidSlot
    ? selectedResourceReservations.filter((reservation) =>
        reservationOverlaps(reservation, startAt, endAt),
      ).length
    : 0;
  const availableUnits = selectedResource
    ? Math.max(0, selectedResource.quantity - overlappingCount)
    : 0;
  const isLoading = loadedMonth !== monthKey && !loadingError;

  const selectedDayBookings = reservations
    .filter((reservation) => reservation.resourceId === selectedResource?.id)
    .filter((reservation) =>
      reservationOverlaps(
        reservation,
        parseDateKey(selectedDate),
        addDays(parseDateKey(selectedDate), 1),
      ),
    );
  const releasableReservationIds = reservations
    .filter((reservation) => canReleaseReservation(reservation, canManage))
    .map((reservation) => reservation.id);

  const dayReservations = (day: Date) => {
    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = addDays(dayStart, 1);
    return selectedResourceReservations.filter((reservation) =>
      reservationOverlaps(reservation, dayStart, dayEnd),
    );
  };

  const changeMonth = (amount: number) => {
    setLoadingError("");
    setScheduleVisible(false);
    setStartTime("");
    setEndTime("");
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const selectDate = (date: Date) => {
    const nextDate = toDateKey(date);
    setSelectedDate(nextDate);
    if (date.getMonth() !== month.getMonth() || date.getFullYear() !== month.getFullYear()) {
      setLoadingError("");
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    }
  };

  const chooseCalendarDate = (date: Date) => {
    selectDate(date);
    setScheduleVisible(true);
    setStartTime("");
    setEndTime("");
    setReservationModalOpen(false);
    setActionError("");
  };

  const pickTimeSlot = (resourceId: string, slotStart: string, slotEnd: string) => {
    if (!canReserve) {
      setActionError("El personal administrativo puede consultar, pero no apartar material.");
      return;
    }

    const nextSelection = selectTimeSlot(
      { startTime, endTime },
      slotStart,
      slotEnd,
    );
    setSelectedResourceId(resourceId);
    setStartTime(nextSelection.startTime);
    setEndTime(nextSelection.endTime);
    setActionError("");

    if (!nextSelection.complete) {
      return;
    }

    const rangeStart = new Date(`${selectedDate}T${nextSelection.startTime}:00`);
    const rangeEnd = new Date(`${selectedDate}T${nextSelection.endTime}:00`);
    const overlaps = selectedResourceReservations.some((reservation) =>
      reservationOverlaps(reservation, rangeStart, rangeEnd),
    );
    if (overlaps) {
      setStartTime("");
      setEndTime("");
      setActionError("Ese rango incluye un horario ocupado. Selecciona otro.");
      return;
    }

    setReservationModalOpen(true);
  };

  const createReservation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError("");
    setNotice("");

    if (!canReserve) {
      setActionError("El personal administrativo puede consultar, pero no apartar material.");
      return;
    }

    if (!selectedResource || !hasValidSlot || availableUnits < 1) {
      setActionError("Ese horario no está disponible. Selecciona otro.");
      return;
    }

    setSavingReservation(true);
    try {
      await axios.post(
        `${API_URL}/academic/reservations`,
        {
          resourceId: selectedResource.id,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          notes: notes.trim() || undefined,
        },
        { headers: authHeaders() },
      );
      setNotice("La reserva quedó confirmada.");
      setNotes("");
      setStartTime("");
      setEndTime("");
      setScheduleVisible(false);
      setReservationModalOpen(false);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo apartar el material."));
      await loadData();
    } finally {
      setSavingReservation(false);
    }
  };

  const releaseReservation = async (reservation: Reservation) => {
    if (!canReleaseReservation(reservation, canManage)) {
      return;
    }
    if (!window.confirm(`¿Liberar el material apartado por ${reservation.reservedBy}?`)) {
      return;
    }
    setActionError("");
    setNotice("");
    try {
      await axios.delete(`${API_URL}/academic/reservations/${reservation.id}`, {
        headers: authHeaders(),
      });
      setNotice("El material quedó liberado.");
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo liberar el material."));
    }
  };

  const submitPrintRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError("");
    setNotice("");

    if (!printFile) {
      setActionError("Selecciona el archivo que necesitas imprimir.");
      return;
    }
    if (printFile.size > MAX_PRINT_FILE_SIZE_BYTES) {
      setActionError("El archivo no puede superar 10 MB.");
      return;
    }

    const quantity = Number(printQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
      setActionError("La cantidad debe estar entre 1 y 500.");
      return;
    }
    if (!printNeededBy || printNeededBy < toDateKey(new Date())) {
      setActionError("Selecciona una fecha de entrega válida.");
      return;
    }

    const formData = new FormData();
    formData.append("file", printFile);
    formData.append("quantity", String(quantity));
    formData.append("neededBy", printNeededBy);

    setSubmittingPrintRequest(true);
    try {
      await axios.post(`${API_URL}/academic/print-requests`, formData, {
        headers: authHeaders(),
      });
      closePrintRequestModal();
      setNotice("La solicitud de impresión quedó enviada.");
      if (canManage) {
        await loadData();
      }
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo enviar la solicitud de impresión."));
    } finally {
      setSubmittingPrintRequest(false);
    }
  };

  function closePrintRequestModal() {
    setPrintModalOpen(false);
    setPrintFile(null);
    setPrintQuantity("1");
    setPrintNeededBy("");
    setActionError("");
    if (initialPrintModalOpen) {
      router.replace("/academic/reservations");
    }
  }

  const downloadPrintRequest = async (request: PrintRequest) => {
    setActionError("");
    setProcessingPrintRequestId(request.id);
    try {
      const response = await axios.get<ArrayBuffer>(
        `${API_URL}/academic/print-requests/${request.id}/file`,
        {
          headers: authHeaders(),
          responseType: "arraybuffer",
        },
      );
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: request.mimeType }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = request.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo descargar el archivo."));
    } finally {
      setProcessingPrintRequestId("");
    }
  };

  const completePrintRequest = async (request: PrintRequest) => {
    if (!window.confirm(`¿Confirmar que "${request.fileName}" ya se imprimió? El archivo se eliminará.`)) {
      return;
    }

    setActionError("");
    setNotice("");
    setProcessingPrintRequestId(request.id);
    try {
      await axios.delete(`${API_URL}/academic/print-requests/${request.id}`, {
        headers: authHeaders(),
      });
      setPrintRequests((current) => current.filter((item) => item.id !== request.id));
      setNotice("La solicitud se marcó como impresa y el archivo fue eliminado.");
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo completar la solicitud."));
    } finally {
      setProcessingPrintRequestId("");
    }
  };

  const addResource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError("");
    setNotice("");
    try {
      await axios.post(
        `${API_URL}/academic/resources`,
        {
          name: resourceName.trim(),
          location: resourceLocation,
          quantity: 1,
        },
        { headers: authHeaders() },
      );
      setResourceName("");
      setNotice("El recurso se agregó al catálogo.");
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo agregar el recurso."));
    }
  };

  const saveResourceSite = async (resource: Resource) => {
    const location = siteDrafts[resource.id];
    if (!location) {
      return;
    }
    setActionError("");
    setNotice("");
    try {
      await axios.patch(
        `${API_URL}/academic/resources/${resource.id}`,
        { location },
        { headers: authHeaders() },
      );
      setSiteDrafts((current) => {
        const next = { ...current };
        delete next[resource.id];
        return next;
      });
      setNotice(`Se actualizó la sede de ${resource.name}.`);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo actualizar la sede."));
    }
  };

  const saveResourceName = async (resource: Resource) => {
    const name = nameDrafts[resource.id]?.trim();
    if (!name) {
      return;
    }
    setActionError("");
    setNotice("");
    try {
      await axios.patch(
        `${API_URL}/academic/resources/${resource.id}`,
        { name },
        { headers: authHeaders() },
      );
      setNameDrafts((current) => {
        const next = { ...current };
        delete next[resource.id];
        return next;
      });
      setNotice("Se actualizó el nombre del recurso.");
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo actualizar el nombre."));
    }
  };

  const deleteResource = async (resource: Resource) => {
    if (!window.confirm(`¿Eliminar "${resource.name}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    setActionError("");
    setNotice("");
    setDeletingResourceId(resource.id);
    try {
      await axios.delete(`${API_URL}/academic/resources/${resource.id}`, {
        headers: authHeaders(),
      });
      setNotice(`Se eliminó ${resource.name}.`);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo eliminar el recurso."));
    } finally {
      setDeletingResourceId("");
    }
  };

  const toggleResource = async (resource: Resource) => {
    setActionError("");
    setNotice("");
    try {
      await axios.patch(
        `${API_URL}/academic/resources/${resource.id}`,
        { isActive: !resource.isActive },
        { headers: authHeaders() },
      );
      setNotice(resource.isActive ? "El recurso se ocultó del catálogo." : "El recurso está activo.");
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error, "No se pudo actualizar el recurso."));
    }
  };

  const resourcesBySite = ACADEMIC_SITES.map((siteName) => {
    const siteInventory = resources.filter((resource) => resource.location === siteName);
    return {
      siteName,
      resources: siteInventory,
    };
  });
  const unassignedResources = resources.filter(
    (resource) => !ACADEMIC_SITES.some((siteName) => siteName === resource.location),
  );

  const renderResourceRow = (resource: Resource) => {
    const name = nameDrafts[resource.id] ?? resource.name;
    const resourceSite = siteDrafts[resource.id] ?? resource.location ?? ACADEMIC_SITES[0];
    return (
      <div key={resource.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
        <label className="min-w-48 flex-1 text-xs">
          Nombre
          <input
            className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm font-semibold"
            value={name}
            maxLength={120}
            onChange={(event) =>
              setNameDrafts((current) => ({
                ...current,
                [resource.id]: event.target.value,
              }))
            }
          />
        </label>
        {name.trim() !== resource.name ? (
          <button
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-sm"
            onClick={() => void saveResourceName(resource)}
            disabled={!name.trim()}
          >
            Guardar nombre
          </button>
        ) : null}
        <span className={`text-xs font-semibold ${resource.isActive ? "text-emerald-700" : "text-[var(--ink-muted)]"}`}>
          {resource.isActive ? "Activo" : "Oculto"}
        </span>
        <label className="flex items-center gap-2 text-xs">
          Sede
          <select
            className="rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm"
            value={resourceSite}
            onChange={(event) =>
              setSiteDrafts((current) => ({
                ...current,
                [resource.id]: event.target.value,
              }))
            }
          >
            {ACADEMIC_SITES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        {resourceSite !== resource.location ? (
          <button
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-sm"
            onClick={() => void saveResourceSite(resource)}
          >
            Guardar sede
          </button>
        ) : null}
        <button
          type="button"
          className="ui-btn ui-btn-secondary ui-btn-sm"
          onClick={() => void toggleResource(resource)}
        >
          {resource.isActive ? "Ocultar" : "Activar"}
        </button>
        <button
          type="button"
          className="ui-btn ui-btn-danger ui-btn-sm"
          onClick={() => void deleteResource(resource)}
          disabled={deletingResourceId === resource.id}
        >
          {deletingResourceId === resource.id ? "Eliminando..." : "Eliminar"}
        </button>
      </div>
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 md:px-8 md:py-10">
      <section className="glass-panel fade-up p-6 md:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-muted)]">
              Académico
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Préstamo de material</h1>
            <p className="mt-2 max-w-3xl text-sm text-[var(--ink-muted)]">
              Aparta cubículos por sede, pantallas por piso, cabinas o licencias de Kahoot. Las reservas se
              confirman al momento si hay lugar.
            </p>
          </div>
        </div>

        {loadingError ? (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
            {loadingError}
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
            {actionError}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </p>
        ) : null}
      </section>

      <section className="glass-panel p-5 md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex w-full max-w-xl flex-col gap-3 sm:flex-row">
            <label className="w-full text-sm font-semibold">
              Sede
              <select
                className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                value={site}
                onChange={(event) => {
                  setSelectedSite(event.target.value);
                  setSelectedResourceId("");
                  setStartTime("");
                  setEndTime("");
                  setScheduleVisible(false);
                  setReservationModalOpen(false);
                }}
              >
                {ACADEMIC_SITES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-full text-sm font-semibold">
              Material disponible
              <select
                className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                value={selectedResource?.id ?? ""}
                onChange={(event) => {
                  setSelectedResourceId(event.target.value);
                  setStartTime("");
                  setEndTime("");
                  setScheduleVisible(false);
                  setReservationModalOpen(false);
                }}
                disabled={siteResources.length === 0}
              >
                {siteResources.length === 0 ? <option value="">No hay material disponible</option> : null}
                {siteResources.map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {resource.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => changeMonth(-1)}>
              Mes anterior
            </button>
            <h2 className="min-w-36 text-center text-lg font-semibold capitalize">
              {monthFormatter.format(month)}
            </h2>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => changeMonth(1)}>
              Mes siguiente
            </button>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
            <div className="min-w-[840px]">
              <div className="mb-4 flex flex-wrap justify-end gap-4 text-xs font-medium">
                {(Object.keys(DAY_OCCUPANCY_META) as DayOccupancy[]).map((status) => (
                  <span key={status} className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
                    <span className={`h-2.5 w-2.5 rounded-full ${DAY_OCCUPANCY_META[status].dotClassName}`} />
                    {DAY_OCCUPANCY_META[status].label}
                  </span>
                ))}
              </div>
              <div className="mb-2 grid grid-cols-7 gap-2">
                {WEEK_DAYS.map((day) => (
                  <div key={day} className="px-2 text-center text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    {day}
                  </div>
                ))}
              </div>
              {isLoading ? (
                <div className="grid grid-cols-7 gap-2" aria-busy="true">
                  {Array.from({ length: 14 }, (_, index) => (
                    <div key={index} className="ui-skeleton h-28 rounded-xl" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-2">
                  {gridDays.map((day) => {
                    const key = toDateKey(day);
                    const dayBookings = dayReservations(day);
                    const occupancy = getDayOccupancy(key, dayBookings);
                    const occupancyMeta = DAY_OCCUPANCY_META[occupancy];
                    const inMonth = day.getMonth() === month.getMonth();
                    const selected = scheduleVisible && key === selectedDate;
                    const isPastDate = key < toDateKey(new Date());
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => chooseCalendarDate(day)}
                        disabled={isPastDate || !selectedResource}
                        className={`min-h-20 rounded-xl border p-3 text-left ${occupancyMeta.className} ${
                          selected ? "ring-2 ring-[var(--accent)] ring-offset-1" : ""
                        } ${inMonth ? "" : "opacity-60"} ${
                          isPastDate ? "cursor-not-allowed opacity-40" : ""
                        }`}
                        aria-pressed={selected}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">{day.getDate()}</span>
                          <span className={`text-[10px] font-semibold ${occupancyMeta.labelClassName}`}>
                            {occupancyMeta.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Selecciona un día para consultar los horarios del material.
        </p>
      </section>

      {printModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="print-request-title"
            className="glass-panel max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl md:p-6"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Solicitud de impresión
              </p>
              <h2 id="print-request-title" className="mt-1 text-xl font-semibold">
                Mandar archivo a imprimir
              </h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                El archivo estará disponible para Administración hasta que se marque como impreso.
              </p>
            </div>

            {actionError ? (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
                {actionError}
              </p>
            ) : null}

            <form className="mt-5 grid gap-4" onSubmit={(event) => void submitPrintRequest(event)}>
              <label className="text-sm font-semibold">
                Archivo
                <input
                  type="file"
                  accept={PRINT_FILE_ACCEPT}
                  className="mt-1 block w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                  onChange={(event) => setPrintFile(event.target.files?.[0] ?? null)}
                  required
                />
                <span className="mt-1 block text-xs font-normal text-[var(--ink-muted)]">
                  PDF, Word, PowerPoint, Excel, PNG o JPG. Máximo 10 MB.
                </span>
              </label>
              <label className="text-sm font-semibold">
                Cantidad de copias
                <input
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                  value={printQuantity}
                  onChange={(event) => setPrintQuantity(event.target.value)}
                  required
                />
              </label>
              <label className="text-sm font-semibold">
                Fecha en que se necesitan
                <input
                  type="date"
                  min={toDateKey(new Date())}
                  className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                  value={printNeededBy}
                  onChange={(event) => setPrintNeededBy(event.target.value)}
                  required
                />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={closePrintRequestModal}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="ui-btn ui-btn-primary"
                  disabled={submittingPrintRequest || !printFile || !printNeededBy}
                >
                  {submittingPrintRequest ? "Enviando..." : "Enviar solicitud"}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {scheduleVisible && selectedResource ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-modal-title"
            className="glass-panel max-h-[90vh] w-full max-w-5xl overflow-y-auto p-5 shadow-2xl md:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Selección de horario
                </p>
                <h2 id="schedule-modal-title" className="mt-1 text-xl font-semibold capitalize">
                  Horarios del {dateFormatter.format(parseDateKey(selectedDate))}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Selecciona el primer horario y después el último para marcar el rango.
                </p>
              </div>
              <button
                type="button"
                className="ui-btn ui-btn-secondary ui-btn-sm"
                aria-label="Cerrar horarios"
                onClick={() => {
                  setScheduleVisible(false);
                  setStartTime("");
                  setEndTime("");
                  setActionError("");
                }}
              >
                Cerrar
              </button>
            </div>

            {actionError ? (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
                {actionError}
              </p>
            ) : null}
            {!canReserve ? (
              <p className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800">
                El personal administrativo puede consultar y gestionar los apartados, pero no crear reservas.
              </p>
            ) : null}

            <CubicleDayGrid
              date={selectedDate}
              resources={[selectedResource]}
              reservations={reservations}
              selection={{ resourceId: selectedResource.id, startTime, endTime }}
              canReserve={canReserve}
              releasableReservationIds={releasableReservationIds}
              onPick={pickTimeSlot}
              onRelease={(reservation) => {
                const fullReservation = reservations.find((item) => item.id === reservation.id);
                if (fullReservation) {
                  void releaseReservation(fullReservation);
                }
              }}
            />

            <div className="mt-4">
              <h3 className="text-sm font-semibold">Apartados del día elegido</h3>
              {selectedDayBookings.length === 0 ? (
                <p className="mt-1 text-sm text-[var(--ink-muted)]">No hay apartados.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-white">
                  {selectedDayBookings.map((reservation) => (
                    <li key={reservation.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                      <span className="font-semibold">
                        {timeFormatter.format(new Date(reservation.startAt))}–
                        {timeFormatter.format(new Date(reservation.endAt))}
                      </span>
                      <span className="flex-1">
                        {reservation.resourceName}
                        {reservation.className ? ` · ${reservation.className}` : ""}
                        {reservation.reservedBy ? ` · ${reservation.reservedBy}` : ""}
                      </span>
                      {canReleaseReservation(reservation, canManage) ? (
                        <button
                          type="button"
                          className="ui-btn ui-btn-secondary ui-btn-sm"
                          onClick={() => void releaseReservation(reservation)}
                        >
                          Liberar
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {reservationModalOpen ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="reservation-confirmation-title"
        className="glass-panel max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl md:p-6"
      >
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Confirmación
          </p>
          <h2 id="reservation-confirmation-title" className="mt-1 text-xl font-semibold">
            Confirmar reserva
          </h2>
          <div className="mt-3 rounded-xl bg-[var(--background)] px-4 py-3 text-sm">
            <p className="font-semibold">{selectedResource?.name}</p>
            <p className="mt-1 capitalize text-[var(--ink-muted)]">
              {dateFormatter.format(parseDateKey(selectedDate))} · {startTime}–{endTime}
            </p>
          </div>
        </div>
        <form className="grid gap-4" onSubmit={(event) => void createReservation(event)}>
          <label className="text-sm font-semibold">
            Notas para la entrega (opcional)
            <textarea
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Indica cualquier detalle que ayude a preparar el material."
            />
          </label>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              onClick={() => {
                setReservationModalOpen(false);
                setStartTime("");
                setEndTime("");
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="ui-btn ui-btn-primary"
              disabled={
                savingReservation ||
                !selectedResource ||
                !hasValidSlot ||
                availableUnits < 1
              }
            >
              {savingReservation ? "Confirmando..." : "Confirmar reserva"}
            </button>
          </div>
        </form>
      </section>
      </div>
      ) : null}

      {canManage ? (
        <section className="glass-panel p-5 md:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Administración
            </p>
            <h2 className="mt-1 text-xl font-semibold">Administración de material</h2>
          </div>

          <section className="mt-5 overflow-hidden rounded-xl border border-[var(--line)] bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--background)]/70 px-4 py-3">
              <div>
                <h3 className="font-semibold">Pendientes por imprimir</h3>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Descarga el archivo y márcalo como impreso para eliminarlo.
                </p>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold">
                {printRequests.length} pendiente{printRequests.length === 1 ? "" : "s"}
              </span>
            </header>
            {printRequests.length === 0 ? (
              <p className="px-4 py-5 text-sm text-[var(--ink-muted)]">
                No hay solicitudes de impresión pendientes.
              </p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {printRequests.map((request) => (
                  <article key={request.id} className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold" title={request.fileName}>
                        {request.fileName}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">
                        {request.requestedBy} · {request.quantity} {request.quantity === 1 ? "copia" : "copias"} ·{" "}
                        {formatFileSize(request.fileSize)} · {dateTimeFormatter.format(new Date(request.createdAt))}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-amber-700">
                        Se necesita:{" "}
                        {request.neededBy
                          ? dateFormatter.format(parseDateKey(request.neededBy))
                          : "fecha no registrada"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="ui-btn ui-btn-secondary ui-btn-sm"
                        onClick={() => void downloadPrintRequest(request)}
                        disabled={processingPrintRequestId === request.id}
                      >
                        Descargar
                      </button>
                      <button
                        type="button"
                        className="ui-btn ui-btn-primary ui-btn-sm"
                        onClick={() => void completePrintRequest(request)}
                        disabled={processingPrintRequestId === request.id}
                      >
                        Impreso ✓
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <div className="mt-6">
            <h3 className="font-semibold">Catálogo e inventario</h3>
          </div>
          <form className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]" onSubmit={(event) => void addResource(event)}>
            <label className="text-sm font-semibold">
              Nuevo recurso
              <input
                className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                value={resourceName}
                onChange={(event) => setResourceName(event.target.value)}
                maxLength={120}
                required
              />
            </label>
            <label className="text-sm font-semibold">
              Sede
              <select
                className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-normal"
                value={resourceLocation}
                onChange={(event) => setResourceLocation(event.target.value)}
                required
              >
                {ACADEMIC_SITES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="ui-btn ui-btn-primary self-end">
              Agregar
            </button>
          </form>
          <div className="mt-5 grid gap-4 xl:grid-cols-3">
            {resourcesBySite.map(({ siteName, resources: siteInventory }) => (
              <section key={siteName} className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
                <header className="border-b border-[var(--line)] bg-[var(--background)]/70 px-4 py-3">
                  <h3 className="font-semibold">{siteName}</h3>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {siteInventory.length} {siteInventory.length === 1 ? "recurso" : "recursos"}
                  </p>
                </header>
                <div className="divide-y divide-[var(--line)]">
                  {siteInventory.length > 0 ? (
                    siteInventory.map(renderResourceRow)
                  ) : (
                    <p className="px-4 py-5 text-sm text-[var(--ink-muted)]">
                      No hay material registrado en esta sede.
                    </p>
                  )}
                </div>
              </section>
            ))}
          </div>
          {unassignedResources.length > 0 ? (
            <section className="mt-4 overflow-hidden rounded-xl border border-amber-200 bg-white">
              <header className="border-b border-amber-200 bg-amber-50 px-4 py-3">
                <h3 className="font-semibold text-amber-900">Pendientes de asignar</h3>
                <p className="mt-0.5 text-xs text-amber-800">
                  Selecciona una sede para que estos materiales estén disponibles.
                </p>
              </header>
              <div className="divide-y divide-[var(--line)]">
                {unassignedResources.map(renderResourceRow)}
              </div>
            </section>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
