import { useEffect, useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";

// Shown until the user confirms their email, because no alerts are emailed before that.
export default function EmailNotice() {
  const { user, refresh } = useAuth();
  const [message, setMessage] = useState(null);
  const waiting = Boolean(user && !user.emailVerified);

  // The link opens in another tab, so look again when the user comes back to this one.
  useEffect(() => {
    if (!waiting) return;
    const check = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [waiting, refresh]);

  if (!waiting) return null;

  async function resend() {
    setMessage("Sending…");
    try {
      await api.post("/auth/confirm-email/resend");
      setMessage("Sent. Check your spam folder too.");
    } catch (error) {
      setMessage(error.response?.data?.message ?? "Could not reach the server. Try again.");
    }
  }

  return (
    <p role="status" className="rounded-lg border border-edge bg-surface-raised px-4 py-3">
      To get alerts by email, open the link we sent to{" "}
      <span className="wrap-break-word">{user.email}</span>.{" "}
      <button type="button" onClick={resend} className="cursor-pointer text-accent underline">
        Send it again
      </button>
      {message && ` ${message}`}
    </p>
  );
}
