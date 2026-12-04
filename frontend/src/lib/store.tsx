import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, apiHealth, local, type Health } from "./api";

type Theme = "light" | "dark";
interface AppCtx {
  edit: boolean;
  setEdit: (v: boolean) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  toast: (msg: string) => void;
  toasts: { id: number; msg: string }[];
  online: boolean;
  health: Health;
}
const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [edit, setEdit] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => {
    try { return (localStorage.getItem("itsc:theme") as Theme) || "light"; } catch { return "light"; }
  });
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [health, setHealth] = useState<Health>({ ok: false, db: false, tickets: false, store: "none" });
  useEffect(() => { void apiHealth().then(setHealth); }, []);
  const online = health.ok;
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try { localStorage.setItem("itsc:theme", theme); } catch { /* ignore */ }
  }, [theme]);
  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);
  const value = useMemo(() => ({ edit, setEdit, theme, setTheme, toast, toasts, online, health }), [edit, theme, toast, toasts, online, health]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}

/**
 * A named collection of rows. Loads from the API (SQL Server) when it is up,
 * else from the browser, else from the sample seed. Writes go to whichever is live.
 */
export function useCollection<T extends { id: string }>(key: string, seed: () => T[]) {
  const seedRef = useRef(seed);
  const [rows, setRows] = useState<T[]>(() => local.get<T>(key) ?? seedRef.current());
  const [source, setSource] = useState<"sample" | "local" | "sql" | "live">(() => (local.get<T>(key) ? "local" : "sample"));
  const live = useRef(false);
  /** true once the first load attempt (server or not) is finished. */
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!(await apiHealth()).ok) { if (alive) setReady(true); return; }
      try {
        const r = await api.list<T>(key);
        if (!alive) return;
        live.current = true;
        if (r.length) { setRows(r); setSource("sql"); }
        else if (key === "tickets" && (await apiHealth()).tickets) { setRows(r); setSource("live"); }
      } catch { /* keep local */ }
      if (alive) setReady(true);
    })();
    return () => { alive = false; };
  }, [key]);

  const commit = useCallback((next: T[]) => {
    setRows(next);
    if (!live.current) { local.set(key, next); setSource("local"); }
  }, [key]);

  const upsert = useCallback((row: T) => {
    setRows((cur) => {
      const i = cur.findIndex((r) => r.id === row.id);
      const next = i < 0 ? [row, ...cur] : cur.map((r) => (r.id === row.id ? row : r));
      if (live.current) void api.upsert(key, row).catch(() => {});
      else { local.set(key, next); setSource("local"); }
      return next;
    });
  }, [key]);

  const remove = useCallback((id: string) => {
    setRows((cur) => {
      const next = cur.filter((r) => r.id !== id);
      if (live.current) void api.remove(key, id).catch(() => {});
      else { local.set(key, next); setSource("local"); }
      return next;
    });
  }, [key]);

  const importRows = useCallback((incoming: T[], mode: "append" | "replace") => {
    setRows((cur) => {
      const next = mode === "replace" ? incoming : [...incoming, ...cur.filter((r) => !incoming.some((x) => x.id === r.id))];
      if (live.current) void api.bulk(key, incoming, mode).catch(() => {});
      else { local.set(key, next); setSource("local"); }
      return next;
    });
  }, [key]);

  const reset = useCallback(() => { local.clear(key); setRows(seedRef.current()); setSource("sample"); }, [key]);

  /** Re-read from the server (used by live tabs after a background sync). */
  const refresh = useCallback(async () => {
    if (!live.current) return false;
    try { const r = await api.list<T>(key); setRows(r); return true; } catch { return false; }
  }, [key]);

  return { rows, upsert, remove, importRows, reset, commit, source, refresh, ready };
}

/** A single editable value (targets, notes) kept with the data. */
export function useSetting<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(`itsc:set:${key}`); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  const set = useCallback((x: T) => { setV(x); try { localStorage.setItem(`itsc:set:${key}`, JSON.stringify(x)); } catch { /* ignore */ } }, [key]);
  return [v, set] as const;
}
