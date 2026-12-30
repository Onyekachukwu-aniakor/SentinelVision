import { Link, NavLink } from "react-router";
import AccountMenu from "./AccountMenu.jsx";
import NavMenu from "./NavMenu.jsx";
import ThemeSwitcher from "./ThemeSwitcher.jsx";
import { PAGES } from "../utils/pages.js";

// The top of the main pages. `keepOpen` opens the other pages in a new tab, because leaving the
// monitor stops the camera. `children` go beside the title.
export default function PageHeader({ title, keepOpen = false, children }) {
  return (
    <header className="flex flex-col gap-5">
      <title>{`${title} · SentinelVision`}</title>
      <div className="flex items-center gap-x-2 border-b border-edge pb-4 sm:gap-x-5">
        <Link to="/" className="mr-auto text-lg font-semibold sm:text-xl lg:mr-0">
          SentinelVision
        </Link>
        <nav
          aria-label="Main"
          className="mr-auto hidden gap-x-5 lg:flex"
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
        <NavMenu keepOpen={keepOpen} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children}
      </div>
    </header>
  );
}
