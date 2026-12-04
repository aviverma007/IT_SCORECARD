/* Tickets from IT Manager (which syncs ManageEngine ServiceDesk Plus every few minutes).
   The scorecard signs in to IT Manager with its own account and reads tickets.list,
   so both apps always show the same tickets and the same application tagging.

   backend/.env:
     IT_MANAGER_URL=http://localhost:4000
     IT_MANAGER_USER=scorecard        (role Editor or Admin: view-only users don't see untagged tickets)
     IT_MANAGER_PASSWORD=...
     TICKETS_SYNC_MINUTES=5
*/
import fs from "node:fs";
import path from "node:path";

const env = (k, d = "") => (process.env[k] ?? d).trim();
export const itManagerConfigured = () => !!(env("IT_MANAGER_URL") && env("IT_MANAGER_USER") && env("IT_MANAGER_PASSWORD"));

const CACHE = path.resolve(import.meta.dirname, "../../data/tickets-cache.json");
let token = "";
export const state = { tickets: [], lastOk: null, lastRun: null, error: "", helpdesk: null };

// keep the last good copy across restarts, so the tab is never empty while IT Manager is down
try {
  const c = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  Object.assign(state, { tickets: c.tickets ?? [], lastOk: c.lastOk ?? null, helpdesk: c.helpdesk ?? null });
} catch { /* first run */ }

async function rpc(method, body = {}, retry = true) {
  if (!token && method !== "login") await login();
  const r = await fetch(`${env("IT_MANAGER_URL").replace(/\/+$/, "")}/api/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (r.status === 401 && retry && method !== "login") { token = ""; return rpc(method, body, false); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`IT Manager ${method}: ${j?.error ?? `HTTP ${r.status}`}`);
  return j;
}
async function login() {
  const j = await rpc("login", { username: env("IT_MANAGER_USER"), password: env("IT_MANAGER_PASSWORD") }, false);
  token = j.token;
}

/* India time "YYYY-MM-DDTHH:mm" so dates and periods line up with what people see */
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: env("TZ_DISPLAY", "Asia/Kolkata"), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const local = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const PRI = (p) => (/urgent|critical|p1/i.test(p) ? "Urgent" : /high|p2/i.test(p) ? "High" : /medium|normal|p3/i.test(p) ? "Medium" : /low|p4/i.test(p) ? "Low" : p ? p : "Not set");

export function mapTicket(t) {
  const created = t.createdAt ? new Date(t.createdAt) : null;
  const closed = !t.open && t.closedAt ? new Date(t.closedAt) : null;
  return {
    id: String(t.displayId || t.id),
    sdpId: t.id,
    subject: t.subject ?? "",
    technician: t.technician || "Unassigned",
    requester: t.requester ?? "",
    department: t.requesterDept ?? "",
    category: t.category || "Not categorised",
    subcategory: t.subcategory ?? "",
    group: t.group ?? "",
    site: t.site ?? "",
    application: t.appName || "Untagged",
    priority: PRI(t.priority ?? ""),
    status: !t.open ? "Closed" : /hold|wait|pending/i.test(t.status) ? "On Hold" : "Open",
    sdpStatus: t.status ?? "",
    channel: "",
    createdAt: local(t.createdAt),
    dueBy: local(t.dueAt),
    closedAt: closed ? local(t.closedAt) : "",
    firstResponseHrs: 0,
    resolutionHrs: created && closed ? Math.max(0, +((closed - created) / 36e5).toFixed(1)) : 0,
    url: t.url ?? "",
  };
}

let running = null;
export function syncTickets() {
  if (!itManagerConfigured()) return Promise.reject(new Error("IT Manager link not set (IT_MANAGER_URL / USER / PASSWORD in backend/.env)"));
  if (running) return running;
  running = (async () => {
    state.lastRun = new Date().toISOString();
    try {
      const [rows, status] = await Promise.all([rpc("tickets.list"), rpc("tickets.status").catch(() => null)]);
      state.tickets = rows.map(mapTicket);
      state.lastOk = new Date().toISOString();
      state.error = "";
      state.helpdesk = status?.sync ?? null; // IT Manager's own ServiceDesk Plus sync info
      fs.mkdirSync(path.dirname(CACHE), { recursive: true });
      fs.writeFileSync(CACHE, JSON.stringify({ tickets: state.tickets, lastOk: state.lastOk, helpdesk: state.helpdesk }));
      return state.tickets.length;
    } catch (e) {
      state.error = String(e.message ?? e);
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}
