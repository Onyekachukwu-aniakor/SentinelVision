import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";

export default function SignOutButton({ className = "" }) {
  const { signOut } = useAuth();
  const [failed, setFailed] = useState(false);

  function leave() {
    setFailed(false);
    signOut().catch(() => setFailed(true));
  }

  return (
    <span className={`relative ${className}`}>
      <button type="button" onClick={leave} className="cursor-pointer hover:underline">
        Sign out
      </button>
      {failed && (
        <span
          role="alert"
          className="absolute top-full right-0 z-10 mt-2 w-max max-w-60 rounded-md border border-danger bg-surface-raised px-3 py-2 text-sm text-content"
        >
          Could not reach the server. Try again.
        </span>
      )}
    </span>
  );
}
