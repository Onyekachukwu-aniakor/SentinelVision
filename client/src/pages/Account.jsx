import { Link, Navigate } from "react-router";
import api from "../api/axios.js";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";
import EmailNotice from "../components/EmailNotice.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Account() {
  const { user, status, reload, deleteAccount } = useAuth();
  if (status === "loading") return <p className="p-8 text-content-muted">Loading…</p>;
  if (status === "error") {
    return (
      <AccountPage title="Your account">
        <p role="alert">Your account could not be loaded. Check your internet connection.</p>
        <button type="button" onClick={reload} className="cursor-pointer text-accent underline">
          Try again
        </button>
      </AccountPage>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  return (
    <AccountPage title="Your account">
      <p className="wrap-break-word">
        {user.name}
        <br />
        <span className="text-content-muted">
          {user.email}
          {user.emailVerified && " (confirmed)"}
        </span>
      </p>
      <EmailNotice />

      <section aria-labelledby="password-title" className="flex flex-col gap-4">
        <h2 id="password-title" className="font-semibold">
          Change password
        </h2>
        <AccountForm
          button="Change password"
          fields={{ currentPassword: "currentPassword", password: "newPassword" }}
          onSubmit={(values) => api.put("/auth/me/password", values)}
          done="Your password is changed. Other browsers are signed out."
        />
      </section>

      <section aria-labelledby="delete-title" className="flex flex-col gap-4">
        <h2 id="delete-title" className="font-semibold">
          Delete account
        </h2>
        <p className="text-content-muted">
          This permanently deletes your account, zones, alerts and photos. It cannot be undone.
        </p>
        <AccountForm
          button="Delete my account"
          look="danger"
          fields={{ currentPassword: "currentPassword" }}
          onSubmit={deleteAccount}
        />
      </section>

      <Link to="/monitor" className="text-accent underline">
        Back to the monitor
      </Link>
    </AccountPage>
  );
}
