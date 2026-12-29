import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import api from "../api/axios.js";
import BarChart from "../components/BarChart.jsx";
import ErrorState from "../components/ErrorState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import SelectField from "../components/SelectField.jsx";
import { useCameraOptions } from "../hooks/useCameraOptions.js";

const PERIODS = { 7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days" };
const LABELS_EVERY = { 7: 1, 30: 5, 90: 15 };
// Each type keeps its colour, whichever others are shown.
const TYPES = [
  { type: "intrusion", name: "Intrusion", fill: "bg-series-1" },
  { type: "loitering", name: "Loitering", fill: "bg-series-2" },
  { type: "no_helmet", name: "No helmet", fill: "bg-series-3" },
];

// The server sends days as 2026-12-29. Noon keeps the date the same in every time zone.
const dayName = (day, options) => new Date(`${day}T12:00`).toLocaleDateString(undefined, options);
const hourName = (hour) =>
  new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function compare(total, previous, days) {
  if (total === previous) return `Same as the ${days} days before`;
  const difference = Math.abs(total - previous);
  return `${difference} ${total > previous ? "more" : "fewer"} than the ${days} days before`;
}

function Figure({ label, value, note }) {
  return (
    <div className="min-w-0 rounded-lg border border-edge bg-surface-raised p-5">
      <p className="text-sm text-content-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold wrap-break-word">{value}</p>
      {note && <p className="mt-1 text-sm wrap-break-word text-content-muted">{note}</p>}
    </div>
  );
}

function BusiestZones({ zones }) {
  return (
    <section className="min-w-0 rounded-lg border border-edge bg-surface-raised p-5">
      <h2 className="font-semibold">Zones with the most alerts</h2>
      {zones.length === 0 && (
        <p className="mt-3 text-content-muted">The zones of these alerts were deleted.</p>
      )}
      <ul className="mt-4 flex flex-col gap-4">
        {zones.map(({ id, name, cameraName, count }) => (
          <li key={id}>
            <p className="wrap-break-word">
              {name} <span className="text-sm text-content-muted">{cameraName}</span>
            </p>
            <div className="mt-1 flex items-center gap-2">
              <div
                aria-hidden="true"
                style={{ width: `${(count / zones[0].count) * 80}%` }}
                className="h-3 min-w-1 rounded-r bg-series-1"
              />
              <span className="tabular-nums">{count}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Summary({ summary }) {
  const { total, previousTotal, days, hours, severities, zones } = summary;
  const busiestHour = hours.indexOf(Math.max(...hours));
  // Nothing raises "no helmet" yet, so it only appears once there is one to show.
  const types = TYPES.filter(
    ({ type }) => type !== "no_helmet" || days.some((day) => day.no_helmet > 0),
  );

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Alerts" value={total} note={compare(total, previousTotal, days.length)} />
        <Figure label="High severity" value={severities.high} note={`Out of ${total}`} />
        <Figure
          label="Busiest zone"
          value={zones[0]?.name ?? "None"}
          note={zones[0] && `${zones[0].cameraName}, alerts: ${zones[0].count}`}
        />
        <Figure
          label="Busiest hour"
          value={total ? `From ${hourName(busiestHour)}` : "None"}
          note={total > 0 && `Alerts: ${hours[busiestHour]}`}
        />
      </div>

      {total === 0 ? (
        <p className="rounded-lg border border-dashed border-edge px-6 py-12 text-center text-content-muted">
          No alerts in this period.
        </p>
      ) : (
        <>
          <BarChart
            title="Alerts per day"
            heading="Day"
            series={types}
            every={LABELS_EVERY[days.length]}
            columns={days.map((day) => ({
              label: dayName(day.day, { day: "numeric", month: "short" }),
              name: dayName(day.day, { weekday: "short", day: "numeric", month: "long" }),
              values: types.map(({ type }) => day[type]),
            }))}
          />
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <BarChart
              title="Alerts by time of day"
              heading="Hour"
              series={[{ name: "Alerts", fill: "bg-series-1" }]}
              every={6}
              columns={hours.map((count, hour) => ({
                label: hourName(hour),
                name: `From ${hourName(hour)}`,
                values: [count],
              }))}
            />
            <BusiestZones zones={zones} />
          </div>
        </>
      )}
    </>
  );
}

export default function Analytics() {
  const cameras = useCameraOptions();
  const [params, setParams] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, summary: null });

  const days = params.get("days") in PERIODS ? params.get("days") : "30";
  const cameraId = params.get("camera") ?? "";
  const key = `${attempt} ${days} ${cameraId}`;
  const loading = result.key !== key;
  const { summary, failed } = result;

  useEffect(() => {
    let cancelled = false;
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    api
      .get("/incidents/summary", { params: { days, timeZone, cameraId: cameraId || undefined } })
      .then(({ data }) => !cancelled && setResult({ key, summary: data }))
      .catch(() => !cancelled && setResult({ key, summary: null, failed: true }));
    return () => {
      cancelled = true;
    };
  }, [key, days, cameraId]);

  const filter = (name) => (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-8">
      <PageHeader title="Analytics" />
      <div className="flex flex-wrap gap-3">
        <SelectField label="Period" value={days} options={PERIODS} onChange={filter("days")} />
        <SelectField
          label="Camera"
          value={cameraId}
          options={cameras}
          onChange={filter("camera")}
        />
      </div>
      {failed && !loading && (
        <ErrorState
          title="Your analytics could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {loading && !summary && <p className="text-content-muted">Loading…</p>}
      {summary && (
        <div aria-busy={loading} className={`flex flex-col gap-5 ${loading ? "opacity-50" : ""}`}>
          <Summary summary={summary} />
        </div>
      )}
    </main>
  );
}
