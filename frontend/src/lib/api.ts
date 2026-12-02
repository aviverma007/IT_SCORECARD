/**
 * Data access. Every tab reads a "collection" (tickets, projects, assets ...).
 * When the Express API is reachable the collection lives in SQL Server;
 * otherwise (static preview, API down) it falls back to the browser so the
 * UI still works end to end.
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";

let online: boolean | null = null;
export async function apiOnline(): Promise<boolean> {
  if (online !== null) return online;
  try {
    const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2500) });
    online = r.ok && (await r.json())?.ok === true;
  } catch {
    online = false;
  }
  return online;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = import.meta.env.VITE_API_KEY as string | undefined;
  if (key) headers["x-api-key"] = key;
  const user = import.meta.env.VITE_USER as string | undefined;
  if (user) headers["x-user"] = user;
  const r = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!r.ok) throw new Error(`${init?.method ?? "GET"} ${path} → ${r.status}`);
  return r.json() as Promise<T>;
}

export const api = {
  list: <T>(key: string) => call<T[]>(`/data/${key}`),
  upsert: <T extends { id: string }>(key: string, row: T) => call<T>(`/data/${key}/${encodeURIComponent(row.id)}`, { method: "PUT", body: JSON.stringify(row) }),
  remove: (key: string, id: string) => call<{ ok: true }>(`/data/${key}/${encodeURIComponent(id)}`, { method: "DELETE" }),
  bulk: <T>(key: string, rows: T[], mode: "append" | "replace") => call<{ count: number }>(`/data/${key}/bulk`, { method: "POST", body: JSON.stringify({ rows, mode }) }),
  sync: (source: "zoho" | "zalr-budget" | "zalr-vendors" | "assets") => call<{ count: number }>(`/sync/${source}`, { method: "POST" }),
};

export const local = {
  get<T>(key: string): T[] | null {
    try { const s = window.localStorage.getItem(`itsc:${key}`); return s ? (JSON.parse(s) as T[]) : null; } catch { return null; }
  },
  set<T>(key: string, rows: T[]) {
    try { window.localStorage.setItem(`itsc:${key}`, JSON.stringify(rows)); } catch { /* storage blocked: keep in memory */ }
  },
  clear(key: string) {
    try { window.localStorage.removeItem(`itsc:${key}`); } catch { /* ignore */ }
  },
};
