import { useState } from "react";

const FIELDS = {
  name: { label: "Name", autoComplete: "name", maxLength: 80 },
  email: { label: "Email", type: "email", autoComplete: "email", maxLength: 254 },
  password: { label: "Password", type: "password", autoComplete: "current-password" },
  currentPassword: {
    label: "Current password",
    type: "password",
    autoComplete: "current-password",
  },
  newPassword: {
    label: "New password (at least 8 characters)",
    type: "password",
    autoComplete: "new-password",
    minLength: 8,
  },
  firstPassword: {
    label: "Password (at least 8 characters)",
    type: "password",
    autoComplete: "new-password",
    minLength: 8,
  },
};

const BUTTONS = {
  accent: "bg-accent text-on-accent hover:opacity-90",
  danger: "border border-danger text-danger hover:bg-surface-raised",
};

// `fields` maps each value the server expects to one of the FIELDS above.
// `done` is shown after a success, for forms that stay on the page.
export default function AccountForm({ button, look = "accent", fields = {}, done, onSubmit }) {
  const [state, setState] = useState({ sending: false, error: null, done: false });

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setState({ sending: true, error: null, done: false });
    try {
      await onSubmit(Object.fromEntries(new FormData(form)));
      form.reset();
      setState({ sending: false, error: null, done: true });
    } catch (failure) {
      const error =
        failure.response?.data?.message ??
        "Could not reach the server. Check your connection and try again.";
      setState({ sending: false, error, done: false });
    }
  }

  return (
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
      {state.error && (
        <p role="alert" className="text-danger">
          {state.error}
        </p>
      )}
      {done && state.done && <p role="status">{done}</p>}
      <button
        type="submit"
        disabled={state.sending}
        className={`cursor-pointer rounded-md px-4 py-2 font-medium disabled:cursor-default disabled:opacity-60 ${BUTTONS[look]}`}
      >
        {state.sending ? "Please wait…" : button}
      </button>
    </form>
  );
}
