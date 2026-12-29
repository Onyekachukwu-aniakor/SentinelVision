const TITLES = { intrusion: "Intrusion", loitering: "Loitering" };

export default function IncidentCard({ incident, onDismiss }) {
  const { type, zoneName, severity, trackId, occurredAt } = incident;
  return (
    <div role="alert" className="rounded-lg border border-danger bg-surface-raised p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-semibold wrap-break-word">
          {TITLES[type]} in {zoneName}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="cursor-pointer text-sm text-content-muted hover:text-content"
        >
          Dismiss
        </button>
      </div>
      <p className="text-sm text-content-muted">
        Person #{trackId}, {severity} severity,{" "}
        <time dateTime={occurredAt}>{new Date(occurredAt).toLocaleTimeString()}</time>
      </p>
    </div>
  );
}
