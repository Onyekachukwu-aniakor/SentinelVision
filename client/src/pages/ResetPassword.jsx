import { useState } from "react";
import { Link, useLocation } from "react-router";
import api from "../api/axios.js";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function ResetPassword() {
  const token = useLocation().hash.slice(1);
  const { reload } = useAuth();
  const [done, setDone] = useState(false);

  async function submit(values) {
    await api.post("/auth/reset-password", { token, ...values });
    setDone(true);
    // The reset signed out every browser, including this one.
    reload();
  }

  return (
    <AccountPage title="Choose a new password">
      {done ? (
        <p role="status">
          Your password is changed, and you are signed out everywhere.{" "}
          <Link to="/login" className="text-accent underline">
            Sign in
          </Link>
        </p>
      ) : (
        <>
          <AccountForm
            button="Change password"
            fields={{ password: "newPassword" }}
            onSubmit={submit}
          />
          <Link to="/forgot-password" className="text-accent underline">
            Ask for a new link
          </Link>
        </>
      )}
    </AccountPage>
  );
}
