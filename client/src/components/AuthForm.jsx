import { useState } from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";

const FIELDS = {
  name: { label: "Name", autoComplete: "name", maxLength: 80 },
  email: { label: "Email", type: "email", autoComplete: "email", maxLength: 254 },
  password: { label: "Password", type: "password", autoComplete: "current-password" },
  newPassword: {
    label: "Password (at least 8 characters)",
    type: "password",
    autoComplete: "new-password",
    minLength: 8,
  },
};

// `fields` maps each value the server expects to one of the FIELDS above.
export default function AuthForm({ title, fields, onSubmit, children }) {
  const { user } = useAuth();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  if (user) return <Navigate to="/monitor" replace />;

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError(null);
    setSending(true);
    try {
      await onSubmit(values);
    } catch (failure) {
      setError(
        failure.response?.data?.message ??
          "Could not reach the server. Check your connection and try again.",
      );
      setSending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <Link to="/" className="text-sm text-content-muted hover:text-content">
          SentinelVision
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {Object.entries(fields).map(([name, field]) => {
          const { label, ...input } = FIELDS[field];
          return (
            <label key={name}>
              {label}
              <input
                required
                name={name}
                {...input}
                className="mt-1 block w-full rounded-md border border-edge bg-surface-raised px-3 py-2"
              />
            </label>
          );
        })}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={sending}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {sending ? "Please wait…" : title}
        </button>
      </form>
      <p className="text-content-muted">{children}</p>
    </main>
  );
}
