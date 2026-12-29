import { Link } from "react-router";
import ThemeSwitcher from "./ThemeSwitcher.jsx";

// The frame shared by the pages for signing in and managing an account.
export default function AccountPage({ title, children }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <title>{`${title} · SentinelVision`}</title>
      <div>
        <Link to="/" className="text-sm text-content-muted hover:text-content">
          SentinelVision
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
      {children}
      <ThemeSwitcher />
    </main>
  );
}
