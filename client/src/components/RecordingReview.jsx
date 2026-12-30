import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { dropPending } from "../utils/pendingRecording.js";
import { saveRecording } from "../utils/saveRecording.js";

// Plays a recording that was just made, and asks whether to save or delete it. Until it is
// saved, it exists only in this tab.
export default function RecordingReview({ recording, signedIn, onSaved }) {
  const [percent, setPercent] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const saving = percent !== null;

  useEffect(() => {
    // The browser asks before the tab is closed.
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  async function save() {
    if (!signedIn) return navigate("/login", { state: { from: "/monitor" } });
    setError(null);
    setPercent(0);
    try {
      await saveRecording(recording, setPercent);
      dropPending();
      onSaved();
    } catch (failure) {
      setPercent(null);
      // Signed out in another tab, or the login ran out.
      setError(
        failure.response?.status === 401
          ? "You are signed out. Sign in again in another tab, then press Save."
          : (failure.response?.data?.message ??
              "The recording could not be saved. Check your connection and try again."),
      );
    }
  }

  return (
    <section
      aria-labelledby="review-title"
      className="flex flex-col gap-4 rounded-lg border border-accent bg-surface-raised p-5"
    >
      <h2 id="review-title" className="text-lg font-semibold">
        Keep this recording?
      </h2>
      <video
        src={recording.url}
        controls
        muted
        playsInline
        aria-label="Your recording"
        className="max-h-96 w-full max-w-2xl rounded bg-black"
      />
      <p className="max-w-2xl text-content-muted">
        It is only on this device so far. Save uploads it to your account for 30 days. Only you can
        open it here, but the owner of this site can also see saved recordings.
        {!signedIn &&
          " You need an account to save. The recording waits here while you sign in, and the camera stops."}
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}{" "}
          <Link to="/recordings" target="_blank" className="underline">
            Open your recordings
          </Link>
        </p>
      )}
      {saving && (
        <label>
          {percent < 100 ? `Uploading… ${percent}%` : "Almost done…"}
          <progress value={percent} max="100" className="mt-1 block w-full max-w-2xl accent-accent" />
        </label>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          Save
        </button>
        <button
          type="button"
          onClick={dropPending}
          disabled={saving}
          className="cursor-pointer rounded-md border border-danger px-4 py-2 font-medium text-danger hover:bg-surface disabled:cursor-default disabled:opacity-60"
        >
          Delete
        </button>
      </div>
    </section>
  );
}
