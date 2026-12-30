import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";
import { PAGES } from "../utils/pages.js";

const linkStyle =
  "block border-l-4 border-transparent px-4 py-3 hover:bg-surface aria-[current=page]:border-accent aria-[current=page]:font-semibold";

// The main pages behind a menu icon, for screens too narrow to show them in the navbar.
export default function NavMenu({ keepOpen = false }) {
  const { user, status } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = ({ target }) => {
      if (!menuRef.current.contains(target)) setOpen(false);
    };
    const onKeyDown = ({ key }) => {
      if (key !== "Escape") return;
      setOpen(false);
      buttonRef.current.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const link = (path, label, className = "") => (
    <li key={path} className={className}>
      <NavLink
        to={path}
        target={keepOpen && path !== "/monitor" ? "_blank" : undefined}
        onClick={() => setOpen(false)}
        className={linkStyle}
      >
        {label}
      </NavLink>
    </li>
  );

  return (
    <div ref={menuRef} className="relative shrink-0 lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="grid size-10 cursor-pointer place-items-center rounded-md border border-edge bg-surface-raised hover:border-content-muted"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5">
          <path
            d={open ? "M4 4l12 12M16 4L4 16" : "M3 5h14M3 10h14M3 15h14"}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open && (
        <nav
          aria-label="Menu"
          className="absolute top-full right-0 z-20 mt-2 w-56 overflow-hidden rounded-lg border border-edge bg-surface-raised py-1 shadow-lg"
        >
          <ul>
            {Object.entries(PAGES).map(([path, label]) => link(path, label))}
            {/* The smallest phones have no room for it in the navbar. */}
            {status === "ready" &&
              link(
                user ? "/account" : "/login",
                user ? "Account" : "Sign in",
                "min-[360px]:hidden",
              )}
          </ul>
        </nav>
      )}
    </div>
  );
}
