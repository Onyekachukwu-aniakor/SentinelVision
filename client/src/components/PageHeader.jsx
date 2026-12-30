import { Link, NavLink } from "react-router";
import AccountMenu from "./AccountMenu.jsx";
import ThemeSwitcher from "./ThemeSwitcher.jsx";

const PAGES = {
  "/demo": "Demo",
  "/monitor": "Monitor",
  "/recordings": "Recordings",
  "/incidents": "History",
  "/analytics": "Analytics",
  "/assistant": "Assistant",
};

// The top of the main pages. `keepOpen` opens the other pages in a new tab, because leaving the
// monitor stops the camera. `children` go beside the title.
export default function PageHeader({ title, keepOpen = false, children }) {
  return (
    <header className="flex flex-col gap-5">
      <title>{`${title} · SentinelVision`}</title>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-edge pb-4">
        <Link to="/" className="font-semibold max-lg:mr-auto">
          SentinelVision
        </Link>
        <nav
          aria-label="Main"
          className="flex flex-wrap gap-x-5 gap-y-2 max-lg:order-last max-lg:w-full lg:mr-auto"
        >
          {Object.entries(PAGES).map(([path, label]) => (
            <NavLink
              key={path}
              to={path}
              target={keepOpen && path !== "/monitor" ? "_blank" : undefined}
              className="border-b-2 border-transparent text-content-muted hover:text-content aria-[current=page]:border-accent aria-[current=page]:text-content"
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <AccountMenu keepOpen={keepOpen} />
        <ThemeSwitcher />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children}
      </div>
    </header>
  );
}
