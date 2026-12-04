/**
 * Data access. Every tab reads a "collection" (tickets, projects, assets ...).
 * When the Express API is reachable the collection lives in SQL Server;
 * otherwise (static preview, API down) it falls back to the browser so the
 * UI still works end to end.
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";

export interface Health { ok: boolean; db: boolean; tickets: boolean; store: "sql" | "file" | "sql-down" | "none" }
let health: Promise<Health> | null = null;
export function apiHealth(): Promise<Health> {
  health ??= (async () => {
    try {
      const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(3000) });
      const j = r.ok ? await r.json() : null;
      return { ok: j?.ok === true, db: !!j?.db, tickets: !!j?.tickets, store: j?.store ?? (j?.db ? "sql" : "none") };
    } catch {
      return { ok: false, db: false, tickets: false, store: "none" };
    }
  })();
  return health;
}
export async function apiOnline(): Promise<boolean> {
  return (await apiHealth()).ok;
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
  sync: (source: "tickets" | "zalr-budget" | "zalr-vendors" | "assets") => call<{ count: number }>(`/sync/${source}`, { method: "POST" }),
  ticketStatus: () => call<TicketFeedStatus>("/tickets/status"),
  zalrStatus: () => call<ZalrStatus>("/zalr/status"),
  zalrSync: () => call<{ ok: boolean; changed?: boolean; error?: string }>("/sync/zalr-live", { method: "POST" }),
  zalrFromSap: () => call<{ ok: boolean; message: string }>("/zalr/sap-refresh", { method: "POST" }),
};

export interface ZalrStatus {
  enabled: boolean; live: boolean; everyMinutes: number; count: number; txns: number; asOn: string | null; loadId: number | string | null;
  lastOk: string | null; lastCheck: string | null; error: string; syncing: boolean;
  stats: { rows: number; summaryRows: number; poLines: number; postings: number; heads: string[] } | null;
}

export interface TicketFeedStatus {
  source: string; configured: boolean; everyMinutes?: number; count: number; total?: number; lastOk: string | null; lastFull?: string | null; lastRun: string | null; error: string;
  helpdesk: { lastOk: string | null; total: number; error: string } | null;
  syncing?: { page: number; tickets: number; total: number; full: boolean; seconds: number } | null;
}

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
