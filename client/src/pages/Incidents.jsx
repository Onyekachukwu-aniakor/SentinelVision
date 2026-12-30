import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import api from "../api/axios.js";
import ErrorState from "../components/ErrorState.jsx";
import IncidentCard from "../components/IncidentCard.jsx";
import PageHeader from "../components/PageHeader.jsx";
import SelectField from "../components/SelectField.jsx";
import { useCameraOptions } from "../hooks/useCameraOptions.js";

const PAGE_SIZE = 24;
const TYPES = {
  "": "All types",
  intrusion: "Intrusion",
  loitering: "Loitering",
  crowding: "Too many people",
};
const SEVERITIES = { "": "All severities", low: "Low", medium: "Medium", high: "High" };

// Midnight at the start of a day such as 2026-12-29, where the user is.
function startOf(day, daysLater = 0) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date + daysLater).toISOString();
}

// `last` is the last incident of the page before.
async function fetchPage(filters, last) {
  const { data } = await api.get("/incidents", {
    params: {
      limit: PAGE_SIZE,
      cameraId: filters.camera || undefined,
      type: filters.type || undefined,
      severity: filters.severity || undefined,
      from: filters.from ? startOf(filters.from) : undefined,
      to: filters.to ? startOf(filters.to, 1) : undefined,
      before: last?.occurredAt,
      beforeId: last?.id,
    },
  });
  return { ...data, last: data.incidents.at(-1) };
}

export default function Incidents() {
  const cameras = useCameraOptions();
  // In the address, so that a filtered list can be bookmarked and survives a refresh.
  const [params, setParams] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, incidents: [] });
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const search = params.toString();
  const key = `${attempt} ${search}`;
  const loading = result.key !== key;
  const { incidents, hasMore, failed } = result;

  useEffect(() => {
    let cancelled = false;
    fetchPage(Object.fromEntries(new URLSearchParams(search)))
      .then((page) => !cancelled && setResult({ key, ...page }))
      .catch(() => !cancelled && setResult({ key, incidents: [], failed: true }));
    return () => {
      cancelled = true;
    };
  }, [key, search]);

  function filter(name, value) {
    setError(null);
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  async function loadMore() {
    setError(null);
    setLoadingMore(true);
    try {
      const page = await fetchPage(Object.fromEntries(params), result.last);
      // Dropped when the filters have changed in the meantime.
      setResult((current) =>
        current.key === key
          ? { key, ...page, incidents: [...current.incidents, ...page.incidents] }
          : current,
      );
    } catch {
      setError("More alerts could not be loaded. Check your connection and try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  // `change` turns the list into the one after the deletion.
  async function remove(path, change) {
    setError(null);
    try {
      await api.delete(path);
      setResult((current) => ({ ...current, incidents: change(current.incidents) }));
    } catch {
      setError("That could not be deleted. Check your connection and try again.");
    }
  }

  const deleteIncident = ({ id }) =>
    remove(`/incidents/${id}`, (list) => list.filter((item) => item.id !== id));
  const deletePhoto = ({ id }) =>
    remove(`/incidents/${id}/snapshot`, (list) =>
      list.map((item) => (item.id === id ? { ...item, snapshotUrl: null } : item)),
    );

  const select = (name) => ({
    value: params.get(name) ?? "",
    onChange: (value) => filter(name, value),
  });
  const dateField = (name, label, limits) => (
    <label className="text-sm text-content-muted">
      {label}
      <input
        type="date"
        value={params.get(name) ?? ""}
        onChange={(event) => filter(name, event.target.value)}
        {...limits}
        className="mt-1 block rounded-md border border-edge bg-surface-raised px-3 py-2 text-base text-content"
      />
    </label>
  );

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6">
      <PageHeader title="History" />

      <div className="flex flex-wrap items-end gap-3">
        {dateField("from", "From", { max: params.get("to") ?? undefined })}
        {dateField("to", "To", { min: params.get("from") ?? undefined })}
        <SelectField label="Camera" options={cameras} {...select("camera")} />
        <SelectField label="Type" options={TYPES} {...select("type")} />
        <SelectField label="Severity" options={SEVERITIES} {...select("severity")} />
        {search && (
          <button
            type="button"
            onClick={() => setParams({}, { replace: true })}
            className="cursor-pointer py-2 text-accent underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {failed && !loading && (
        <ErrorState
          title="Your alerts could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {loading && !incidents.length && <p className="text-content-muted">Loading…</p>}
      {!loading && !failed && !incidents.length && !hasMore && (
        <p className="rounded-lg border border-dashed border-edge px-6 py-12 text-center text-content-muted">
          {search
            ? "No alerts match these filters."
            : "No alerts yet. They appear here when the monitor sees someone in one of your zones."}
        </p>
      )}

      <div
        aria-busy={loading}
        className={`grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 ${loading ? "opacity-50" : ""}`}
      >
        {incidents.map((incident) => (
          <IncidentCard
            key={incident.id}
            incident={incident}
            onDelete={() => deleteIncident(incident)}
            onDeletePhoto={() => deletePhoto(incident)}
          />
        ))}
      </div>

      {hasMore && !loading && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="cursor-pointer self-center rounded-md border border-edge px-5 py-2 font-medium hover:border-content-muted disabled:cursor-default disabled:opacity-60"
        >
          {loadingMore ? "Loading…" : "Show older alerts"}
        </button>
      )}
    </main>
  );
}
