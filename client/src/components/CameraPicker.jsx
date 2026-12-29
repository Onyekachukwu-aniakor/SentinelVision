import { useState } from "react";

const selectStyle = "max-w-60 rounded-md border border-edge bg-surface-raised px-3 py-2";
const buttonStyle =
  "cursor-pointer rounded-md border border-edge px-3 py-2 text-sm font-medium hover:border-content-muted disabled:cursor-default disabled:opacity-50";

// Chooses between the user's saved cameras, each with its own zones, and between the video
// devices connected to this computer. Visitors have no saved cameras, so `canSave` is false.
export default function CameraPicker({
  cameras,
  cameraId,
  canSave,
  devices,
  deviceId,
  disabled,
  onSelect,
  onSave,
  onDelete,
  onSelectDevice,
}) {
  // The camera being named: { id, name } to rename, { name } to add.
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const selected = cameras.find((camera) => camera.id === cameraId);

  async function run(action, message) {
    setError(null);
    setBusy(true);
    try {
      await action();
      setDraft(null);
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    run(
      () => onSave({ ...draft, name: draft.name.trim() }),
      "The camera could not be saved. Check your connection and try again.",
    );
  }

  function remove() {
    const question = `Delete ${selected.name}, its zones, and all of its alerts and photos? This cannot be undone.`;
    if (!window.confirm(question)) return;
    run(
      () => onDelete(selected.id),
      "The camera could not be deleted. Check your connection and try again.",
    );
  }

  if (draft) {
    return (
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label>
          Camera name
          <input
            required
            autoFocus
            pattern=".*\S.*"
            maxLength={60}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            className={`mt-1 block ${selectStyle}`}
          />
        </label>
        <button type="submit" className={buttonStyle} disabled={busy}>
          {busy ? "Saving…" : "Save camera"}
        </button>
        <button type="button" className={buttonStyle} onClick={() => setDraft(null)}>
          Cancel
        </button>
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      {selected && (
        <label>
          Camera
          <select
            value={cameraId}
            disabled={disabled || busy}
            onChange={(event) => onSelect(event.target.value)}
            className={`mt-1 block ${selectStyle}`}
          >
            {cameras.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {devices.length > 1 && (
        <label>
          Video from
          <select
            value={deviceId}
            disabled={disabled}
            onChange={(event) => onSelectDevice(event.target.value)}
            className={`mt-1 block ${selectStyle}`}
          >
            {devices.map((device, i) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Device ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      {canSave && (
        <button
          type="button"
          className={buttonStyle}
          disabled={disabled || busy}
          onClick={() => setDraft({ name: "" })}
        >
          Add camera
        </button>
      )}
      {selected && (
        <>
          <button
            type="button"
            className={buttonStyle}
            disabled={disabled || busy}
            onClick={() => setDraft({ id: selected.id, name: selected.name })}
          >
            Rename camera
          </button>
          <button
            type="button"
            className={buttonStyle}
            disabled={disabled || busy}
            onClick={remove}
          >
            Delete camera
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
