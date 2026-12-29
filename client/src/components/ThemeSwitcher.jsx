import { useTheme } from "../context/ThemeContext.jsx";

const THEMES = { dark: "Dark", light: "Light", sunset: "Sunset", contrast: "High contrast" };

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <label className="flex items-center gap-2 text-sm text-content-muted">
      Theme
      <select
        value={theme}
        onChange={(event) => setTheme(event.target.value)}
        className="rounded-md border border-edge bg-surface-raised px-2 py-1 text-content"
      >
        {Object.entries(THEMES).map(([name, label]) => (
          <option key={name} value={name}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
