import { createContext, useContext, useMemo, useState } from "react";
import { save } from "../utils/storage.js";

const ThemeContext = createContext({ theme: "dark", setTheme: () => {} });

// The script in index.html has already set the saved theme, before anything was painted.
export function ThemeProvider({ children }) {
  const [theme, setState] = useState(() => document.documentElement.dataset.theme ?? "dark");

  const value = useMemo(
    () => ({
      theme,
      setTheme(next) {
        document.documentElement.dataset.theme = next;
        save("theme", next);
        setState(next);
      },
    }),
    [theme],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext);
