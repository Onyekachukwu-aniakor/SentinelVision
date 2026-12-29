import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";

const linkStyle = "cursor-pointer text-accent underline";

export default function AccountMenu() {
  const { user, status, signOut } = useAuth();
  const [failed, setFailed] = useState(false);

  if (status !== "ready") return null;
  if (!user) {
    return (
      <p className="text-content-muted">
        <Link to="/login" className={linkStyle}>
          Sign in
        </Link>{" "}
        or{" "}
        <Link to="/register" className={linkStyle}>
          create an account
        </Link>
      </p>
    );
  }
  return (
    <p className="text-content-muted">
      Signed in as {user.name}{" "}
      <Link to="/account" className={linkStyle}>
        Account
      </Link>{" "}
      <button
        type="button"
        className={linkStyle}
        onClick={() => signOut().catch(() => setFailed(true))}
      >
        Sign out
      </button>
      {failed && <span role="alert"> Could not reach the server. Try again.</span>}
    </p>
  );
}
