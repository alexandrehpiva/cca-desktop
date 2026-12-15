import { useCallback, useEffect, useLayoutEffect, useState } from "react";

export const ThemePreference = { System: "system", Light: "light", Dark: "dark" } as const;
export type ThemePreference = (typeof ThemePreference)[keyof typeof ThemePreference];

const STORAGE_KEY = "cca.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function isPreference(value: string | null): value is ThemePreference {
  return Object.values<string>(ThemePreference).includes(value ?? "");
}

function readStored(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isPreference(stored) ? stored : ThemePreference.System;
  } catch {
    return ThemePreference.System;
  }
}

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches;
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): "light" | "dark" {
  if (preference === ThemePreference.System) return systemDark ? "dark" : "light";
  return preference;
}

/** Tema da janela: "Sistema" acompanha o claro e o escuro do computador em tempo real; a escolha fica guardada. */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readStored);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const resolved = resolveTheme(preference, systemDark);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  const choose = useCallback((next: ThemePreference) => {
    setPreference(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sem armazenamento a escolha vale só nesta sessão.
    }
  }, []);

  return { preference, resolved, choose };
}
