import { useEffect, useState } from "react";
import { Link } from "react-router";
import api from "../api/axios.js";
import ErrorState from "../components/ErrorState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import RecordingPlayer from "../components/RecordingPlayer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { formatSeconds } from "../utils/formatSeconds.js";

const buttonStyle =
  "cursor-pointer rounded-md border px-3 py-2 text-sm font-medium disabled:cursor-default disabled:opacity-50";

const nameOf = ({ createdAt }) =>
  new Date(createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function Recordings() {
  const { user } = useAuth();
  // Null until they are loaded.
  const [recordings, setRecordings] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState(null);
  const open = recordings?.find(({ id }) => id === openId);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/recordings")
      .then(({ data }) => !cancelled && setRecordings(data.recordings))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retry() {
    setFailed(false);
    setAttempt((n) => n + 1);
  }

  async function remove(recording) {
    if (!window.confirm(`Delete the recording from ${nameOf(recording)}? This cannot be undone.`)) {
      return;
    }
    setError(null);
    setDeletingId(recording.id);
    try {
      await api.delete(`/recordings/${recording.id}`);
      setRecordings((current) => current.filter(({ id }) => id !== recording.id));
    } catch {
      setError("The recording could not be deleted. Check your connection and try again.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6">
      <PageHeader title="Recordings" />
      <p className="max-w-3xl text-content-muted">
        Watch a recording to detect people in it again and try different zones. Alerts from a
        recording are not saved. You can keep 5 recordings, and each is deleted after 30 days.
      </p>
      {failed && (
        <ErrorState
          title="Your recordings could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={retry}
        />
      )}
      {!recordings && !failed && <p className="text-content-muted">Loading…</p>}
      {open && (
        <RecordingPlayer
          key={open.id}
          user={user}
          recording={open}
          name={nameOf(open)}
          onClose={() => setOpenId(null)}
        />
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {recordings?.length === 0 && (
        <p>
          No recordings yet. To make one,{" "}
          <Link to="/monitor" className="text-accent underline">
            open the monitor
          </Link>
          , start the camera and press Record.
        </p>
      )}
      {recordings?.length > 0 && (
        <ul aria-label="Saved recordings" className="flex flex-col gap-3">
          {recordings.map((recording) => (
            <li
              key={recording.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-edge px-4 py-3"
            >
              <span className="mr-auto">
                {nameOf(recording)}{" "}
                <span className="text-content-muted tabular-nums">
                  ({formatSeconds(recording.durationSeconds)})
                </span>
              </span>
              <button
                type="button"
                onClick={() => setOpenId(recording.id)}
                disabled={recording.id === openId}
                className={`${buttonStyle} border-edge hover:border-content-muted`}
              >
                {recording.id === openId ? "Watching" : "Watch"}
              </button>
              <button
                type="button"
                onClick={() => remove(recording)}
                disabled={recording.id === deletingId}
                className={`${buttonStyle} border-danger text-danger hover:bg-surface-raised`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
