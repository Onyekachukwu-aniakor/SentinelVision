import { useTheme } from "../context/ThemeContext.jsx";

const THEMES = { dark: "Dark", light: "Light", sunset: "Sunset", contrast: "High contrast" };

// On phones it is a round button with an icon, and the name of the theme is hidden.
export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="relative w-fit shrink-0">
      <select
        aria-label="Theme"
        value={theme}
        onChange={(event) => setTheme(event.target.value)}
        className="cursor-pointer border border-edge bg-surface-raised text-sm text-content max-sm:size-11 max-sm:appearance-none max-sm:rounded-full max-sm:text-transparent sm:rounded-md sm:px-2 sm:py-1"
      >
        {Object.entries(THEMES).map(([name, label]) => (
          <option key={name} value={name} className="bg-surface-raised text-content">
            {label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="pointer-events-none absolute inset-0 m-auto size-5 text-content sm:hidden"
      >
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor" />
      </svg>
    </div>
  );
}
