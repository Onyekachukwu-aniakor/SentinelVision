const TITLES = {
  intrusion: "Intrusion",
  loitering: "Loitering",
  crowding: "Too many people",
};
const STATES = { waiting: "Waiting to be saved", refused: "Could not be saved" };

const buttonStyle = "cursor-pointer text-sm text-content-muted underline hover:text-content";

// `onDismiss` only hides an alert that is not saved. Saved ones are deleted from the account.
export default function IncidentCard({ incident, onDismiss, onDelete, onDeletePhoto }) {
  const { id, type, zoneName, cameraName, severity, trackId, occurredAt } = incident;
  const { snapshotUrl, state, live } = incident;
  return (
    // Only new alerts are announced to screen readers, not the ones loaded from the account.
    <div
      role={live ? "alert" : undefined}
      className={`rounded-lg border bg-surface-raised p-3 ${live ? "border-danger" : "border-edge"}`}
    >
      <p className="font-semibold wrap-break-word">
        {TITLES[type]}
        {zoneName ? ` in ${zoneName}` : ""}
      </p>
      <p className="text-sm text-content-muted first-letter:uppercase">
        {/* A crowd is not about one person. */}
        {type !== "crowding" && `Person #${trackId}, `}
        {severity} severity,{" "}
        <time dateTime={occurredAt}>{new Date(occurredAt).toLocaleString()}</time>
        {cameraName && `, ${cameraName}`}
      </p>
      {snapshotUrl && (
        <a href={snapshotUrl} target="_blank" rel="noreferrer">
          <img
            src={snapshotUrl}
            alt="The moment of the alert"
            loading="lazy"
            className="mt-2 aspect-video w-full rounded object-contain"
          />
        </a>
      )}
      <div className="mt-2 flex gap-4">
        {STATES[state] && <span className="text-sm text-content-muted">{STATES[state]}</span>}
        {snapshotUrl && onDeletePhoto && (
          <button type="button" className={buttonStyle} onClick={onDeletePhoto}>
            Delete photo
          </button>
        )}
        {id ? (
          <button type="button" className={buttonStyle} onClick={onDelete}>
            Delete
          </button>
        ) : (
          state !== "waiting" && (
            <button type="button" className={buttonStyle} onClick={onDismiss}>
              Dismiss
            </button>
          )
        )}
      </div>
    </div>
  );
}
