import { useState } from "react";
import { Link, useLocation } from "react-router";
import api from "../api/axios.js";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function ConfirmEmail() {
  const token = useLocation().hash.slice(1);
  const { refresh } = useAuth();
  const [done, setDone] = useState(false);

  async function submit() {
    await api.post("/auth/confirm-email", { token });
    setDone(true);
    refresh();
  }

  return (
    <AccountPage title="Confirm your email">
      {done ? (
        <p role="status">
          Your email is confirmed. High-severity alerts will be sent to it.{" "}
          <Link to="/monitor" className="text-accent underline">
            Open the monitor
          </Link>
        </p>
      ) : (
        <>
          {/* A button, because mail scanners open links by themselves. */}
          <p className="text-content-muted">
            Only confirm if you created a SentinelVision account with this address.
          </p>
          <AccountForm button="Confirm my email" onSubmit={submit} />
        </>
      )}
    </AccountPage>
  );
}
