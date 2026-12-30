import { useTheme } from "../context/ThemeContext.jsx";

// Short names, because the list is as wide as its longest one.
const THEMES = { dark: "Dark", light: "Light", sunset: "Sunset", contrast: "Contrast" };

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="relative w-fit shrink-0">
      <select
        aria-label="Theme"
        value={theme}
        onChange={(event) => setTheme(event.target.value)}
        className="h-10 cursor-pointer appearance-none rounded-md border border-edge bg-surface-raised pr-7 pl-2.5 text-sm text-content hover:border-content-muted"
      >
        {Object.entries(THEMES).map(([name, label]) => (
          <option key={name} value={name} className="bg-surface-raised text-content">
            {label}
          </option>
        ))}
      </select>
      {/* Drawn here, because phones do not all show an arrow of their own. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="pointer-events-none absolute inset-y-0 right-2 my-auto size-4 text-content"
      >
        <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>
  );
}
