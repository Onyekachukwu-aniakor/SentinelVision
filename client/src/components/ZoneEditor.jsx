const TYPES = {
  restricted: { label: "Restricted", rule: "nobody should be here", thresholdSeconds: 3 },
  monitored: { label: "Monitored", rule: "nobody should stay long", thresholdSeconds: 60 },
  crowd: { label: "Crowd limit", rule: "not too many people", thresholdSeconds: 10 },
};
const MAX_PEOPLE = 5;
const WHOLE_VIEW = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

const fieldStyle = "mt-1 block w-full rounded-md border border-edge bg-surface px-3 py-2";
const buttonStyle =
  "cursor-pointer rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:border-content-muted disabled:cursor-default disabled:opacity-50";

function ZoneForm({ draft, saving, onChange, onSave, onCancel }) {
  const change = (values) => onChange({ ...draft, ...values });

  function submit(event) {
    event.preventDefault();
    onSave({
      ...draft,
      name: draft.name.trim(),
      thresholdSeconds: Number(draft.thresholdSeconds),
      maxPeople: draft.type === "crowd" ? Number(draft.maxPeople) : null,
    });
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
      <p className="text-sm text-content-muted">
        Click on the video to place at least 3 corners. A person is inside when the bottom centre of
        their box is in the zone.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonStyle}
          disabled={!draft.points.length}
          onClick={() => change({ points: draft.points.slice(0, -1) })}
        >
          Undo corner
        </button>
        <button
          type="button"
          className={buttonStyle}
          disabled={!draft.points.length}
          onClick={() => change({ points: [] })}
        >
          Clear
        </button>
        <button type="button" className={buttonStyle} onClick={() => change({ points: WHOLE_VIEW })}>
          Use whole view
        </button>
      </div>

      <label>
        Name
        <input
          required
          pattern=".*\S.*"
          maxLength={60}
          value={draft.name}
          onChange={(event) => change({ name: event.target.value })}
          className={fieldStyle}
        />
      </label>
      <label>
        Type
        <select
          value={draft.type}
          onChange={({ target }) =>
            change({
              type: target.value,
              thresholdSeconds: TYPES[target.value].thresholdSeconds,
              maxPeople: draft.maxPeople ?? MAX_PEOPLE,
            })
          }
          className={fieldStyle}
        >
          {Object.entries(TYPES).map(([type, { label, rule }]) => (
            <option key={type} value={type}>
              {label}: {rule}
            </option>
          ))}
        </select>
      </label>
      {draft.type === "crowd" && (
        <label>
          Most people allowed
          <input
            type="number"
            required
            min="1"
            max="50"
            step="1"
            value={draft.maxPeople}
            onChange={(event) => change({ maxPeople: event.target.value })}
            className={fieldStyle}
          />
        </label>
      )}
      <label>
        Alert after (seconds)
        <input
          type="number"
          required
          min="1"
          max="3600"
          step="1"
          value={draft.thresholdSeconds}
          onChange={(event) => change({ thresholdSeconds: event.target.value })}
          className={fieldStyle}
        />
      </label>
      <label>
        Severity
        <select
          value={draft.severity}
          onChange={(event) => change({ severity: event.target.value })}
          className={fieldStyle}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || draft.points.length < 3}
          className="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-on-accent disabled:cursor-default disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save zone"}
        </button>
        <button type="button" className={buttonStyle} disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The list of zones and the form for one zone. `draft` is the zone being drawn, or null.
export default function ZoneEditor({
  zones,
  draft,
  canDraw,
  saving,
  error,
  onDraftChange,
  onSave,
  onDelete,
}) {
  const addZone = () =>
    onDraftChange({
      id: crypto.randomUUID(),
      name: `Zone ${zones.length + 1}`,
      type: "restricted",
      points: [],
      thresholdSeconds: TYPES.restricted.thresholdSeconds,
      severity: "medium",
    });

  return (
    <section aria-labelledby="zones-title" className="rounded-lg border border-edge p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="zones-title" className="font-semibold">
          Zones
        </h2>
        {!draft && (
          <button type="button" className={buttonStyle} disabled={!canDraw} onClick={addZone}>
            Add zone
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      {draft ? (
        <ZoneForm
          draft={draft}
          saving={saving}
          onChange={onDraftChange}
          onSave={onSave}
          onCancel={() => onDraftChange(null)}
        />
      ) : zones.length ? (
        <ul className="mt-3 flex flex-col gap-3">
          {zones.map((zone) => (
            <li key={zone.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium wrap-break-word">{zone.name}</p>
                <p className="text-sm text-content-muted">
                  {TYPES[zone.type].label}
                  {zone.type === "crowd" && ` ${zone.maxPeople}`}, {zone.thresholdSeconds} s,{" "}
                  {zone.severity}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label={`Edit ${zone.name}`}
                  className={buttonStyle}
                  disabled={!canDraw}
                  onClick={() => onDraftChange(zone)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${zone.name}`}
                  className={buttonStyle}
                  onClick={() => onDelete(zone.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-content-muted">
          {canDraw
            ? "Add a zone to be alerted when someone enters it, stays too long, or it gets too crowded."
            : "Start the camera to draw a zone."}
        </p>
      )}
    </section>
  );
}
