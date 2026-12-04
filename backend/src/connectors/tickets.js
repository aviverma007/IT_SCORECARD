/* Ticket feed for the SLA tab. Source, in order:
   1. ServiceDesk Plus directly (SDP_* in backend/.env) – incremental every SDP_SYNC_MINUTES, full every ~6 h
   2. IT Manager (IT_MANAGER_*) – if SDP keys aren't set; if both are set, IT Manager only adds application tags
   The last good copy is kept in data/tickets-cache.json so restarts and outages never empty the tab. */
import fs from "node:fs";
import path from "node:path";
import { fetchSdpTickets, sdpConfigured } from "./servicedesk.js";
import { fetchItManager, itManagerConfigured } from "./itmanager.js";
import { toScorecard } from "./ticket-common.js";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const CACHE = path.resolve(import.meta.dirname, "../../data/tickets-cache.json");
const KEEP = 25000;

export const ticketsConfigured = () => sdpConfigured() || itManagerConfigured();
export const ticketSource = () => (sdpConfigured() ? `ServiceDesk Plus${itManagerConfigured() ? " · app tags from IT Manager" : ""}` : itManagerConfigured() ? "ServiceDesk Plus via IT Manager" : "not connected");
export const state = { tickets: [], lastOk: null, lastFull: null, lastRun: null, error: "", total: 0, helpdesk: null, progress: null };

try {
  const c = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  Object.assign(state, { tickets: c.tickets ?? [], lastOk: c.lastOk ?? null, lastFull: c.lastFull ?? null, total: c.total ?? 0, helpdesk: c.helpdesk ?? null });
} catch { /* first run */ }

const save = () => {
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify({ tickets: state.tickets, lastOk: state.lastOk, lastFull: state.lastFull, total: state.total, helpdesk: state.helpdesk }));
};

async function fromServiceDesk(full) {
  const prev = new Map(state.tickets.map((t) => [t.sdpId, t]));
  const known = new Map([...prev].map(([id, t]) => [id, t]));
  const started = Date.now();
  const { tickets, total } = await fetchSdpTickets({
    pages: full ? undefined : 3, known,
    onProgress: (p) => {
      state.progress = { ...p, full, seconds: Math.round((Date.now() - started) / 1000) };
      if (full && p.page % 20 === 0) console.log(`[tickets] full sync… ${p.tickets.toLocaleString("en-IN")} tickets so far (back to ${p.oldest.slice(0, 10)}), ${state.progress.seconds}s`);
    },
  });
  let tags = null;
  if (itManagerConfigured()) {
    try {
      const { rows, helpdesk } = await fetchItManager();
      tags = new Map(rows.map((r) => [String(r.id), r.appName || ""]));
      state.helpdesk = helpdesk;
    } catch (e) { console.warn(`[tickets] IT Manager tags skipped: ${e.message}`); }
  }
  const merged = full ? new Map() : new Map(prev);
  for (const raw of tickets) {
    const t = toScorecard({ ...raw, appName: tags?.get(raw.id) ?? prev.get(raw.id)?.application?.replace(/^Untagged$/, "") ?? "" });
    merged.set(t.sdpId, t);
  }
  if (tags) for (const t of merged.values()) { const a = tags.get(t.sdpId); if (a !== undefined) t.application = a || "Untagged"; }
  state.tickets = [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, KEEP);
  state.total = total || state.total;
  if (full) state.lastFull = new Date().toISOString();
  return { fetched: tickets.length };
}

async function fromItManager() {
  const { rows, helpdesk } = await fetchItManager();
  state.tickets = rows.map((r) => toScorecard(r));
  state.helpdesk = helpdesk;
  state.total = rows.length;
  state.lastFull = new Date().toISOString();
  return { fetched: rows.length };
}

let running = null;
export function syncTickets({ full } = {}) {
  if (!ticketsConfigured()) return Promise.reject(new Error("Tickets not connected: add SDP_* (or IT_MANAGER_*) to backend/.env and restart"));
  if (running) return running;
  // full walk on first run, when asked, or every ~6 h; otherwise just the newest 300 tickets
  const doFull = full ?? (!state.tickets.length || !state.lastFull || Date.now() - new Date(state.lastFull).getTime() > 6 * 36e5);
  if (doFull) console.log("[tickets] full sync started (first run takes 1–3 min)…");
  running = (async () => {
    state.lastRun = new Date().toISOString();
    try {
      const r = sdpConfigured() ? await fromServiceDesk(doFull) : await fromItManager();
      state.lastOk = new Date().toISOString();
      state.error = "";
      state.progress = null;
      save();
      return { ...r, count: state.tickets.length, full: doFull };
    } catch (e) {
      state.error = String(e.message ?? e);
      state.progress = null;
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}

export const syncMinutes = () => Math.max(2, Number(env("SDP_SYNC_MINUTES", env("TICKETS_SYNC_MINUTES", "10"))) || 10);
export function scheduleTickets() {
  if (!ticketsConfigured()) return;
  const minutes = syncMinutes();
  const tick = () => syncTickets().then((r) => console.log(`[tickets] ${r.full ? "full" : "quick"} sync: ${r.fetched} fetched, ${r.count} kept`)).catch((e) => console.error(`[tickets] ${e.message}`));
  setTimeout(tick, 3000);
  setInterval(tick, minutes * 60e3).unref();
  console.log(`[tickets] ${ticketSource()} · every ${minutes} min (full sync every ~6 h)`);
}
