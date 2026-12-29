import { useEffect, useState } from "react";
import { Link } from "react-router";
import api from "../api/axios.js";
import AccountMenu from "../components/AccountMenu.jsx";
import ThemeSwitcher from "../components/ThemeSwitcher.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const STATUS = {
  checking: { text: "Checking the API…", dot: "bg-content-muted" },
  connected: { text: "API and database connected", dot: "bg-success" },
  degraded: { text: "API reached, but the database is unavailable", dot: "bg-danger" },
  offline: { text: "Could not reach the API", dot: "bg-danger" },
};

export default function Home() {
  const { user } = useAuth();
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    const controller = new AbortController();

    api
      .get("/health", { signal: controller.signal })
      // Check the body too: a misrouted /api can return index.html with a 200.
      .then(({ data }) => setStatus(data?.status === "ok" ? "connected" : "offline"))
      .catch((error) => {
        if (controller.signal.aborted) return;
        setStatus(error.response?.data?.status === "degraded" ? "degraded" : "offline");
      });

    return () => controller.abort();
  }, []);

  const { text, dot } = STATUS[status];

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <title>SentinelVision</title>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">SentinelVision</h1>
      <p className="text-lg text-content-muted">
        Real-time incident detection and monitoring that runs in your browser. The demo needs no
        account or camera.
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link
          to="/monitor"
          className="rounded-md bg-accent px-5 py-2.5 font-medium text-on-accent hover:opacity-90"
        >
          Open the monitor
        </Link>
        <Link
          to="/demo"
          className="rounded-md border border-edge px-5 py-2.5 font-medium hover:border-content-muted"
        >
          Try the demo
        </Link>
        {user && (
          <>
            <Link to="/incidents" className="text-accent underline">
              History
            </Link>
            <Link to="/analytics" className="text-accent underline">
              Analytics
            </Link>
          </>
        )}
      </div>
      <AccountMenu />
      <p
        role="status"
        className="flex w-fit items-center gap-3 rounded-lg border border-edge bg-surface-raised px-4 py-3"
      >
        <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />
        {text}
      </p>
      <ThemeSwitcher />
    </main>
  );
}
