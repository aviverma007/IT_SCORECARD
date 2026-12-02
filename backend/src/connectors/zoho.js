/* Zoho Desk → tickets. OAuth "self client" refresh token with scope Desk.tickets.READ,Desk.basic.READ. */
import { getJson } from "./http.js";

const env = process.env;
const SLA = { Urgent: +(env.SLA_HOURS_URGENT ?? 4), High: +(env.SLA_HOURS_HIGH ?? 8), Medium: +(env.SLA_HOURS_MEDIUM ?? 24), Low: +(env.SLA_HOURS_LOW ?? 48) };
const LOOKBACK_DAYS = +(env.ZOHO_LOOKBACK_DAYS ?? 180);

let token = { value: "", exp: 0 };
async function accessToken() {
  if (token.value && Date.now() < token.exp - 60000) return token.value;
  const q = new URLSearchParams({ refresh_token: env.ZOHO_REFRESH_TOKEN, client_id: env.ZOHO_CLIENT_ID, client_secret: env.ZOHO_CLIENT_SECRET, grant_type: "refresh_token" });
  const r = await getJson(`${env.ZOHO_ACCOUNTS_URL}/oauth/v2/token?${q}`, { method: "POST" });
  if (!r?.access_token) throw new Error(`Zoho token error: ${JSON.stringify(r)}`);
  token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
  return token.value;
}

const local = (iso) => { if (!iso) return ""; const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const prio = (p) => (/urgent/i.test(p) ? "Urgent" : /high/i.test(p) ? "High" : /low/i.test(p) ? "Low" : "Medium");
const status = (t) => (t.statusType === "Closed" || /closed|resolved/i.test(t.status) ? "Closed" : /hold/i.test(t.status) || t.statusType === "On Hold" ? "On Hold" : "Open");
const name = (p) => [p?.firstName, p?.lastName].filter(Boolean).join(" ") || p?.name || "";

export function mapTicket(t) {
  const pr = prio(t.priority ?? "");
  const created = t.createdTime ? new Date(t.createdTime) : new Date();
  const due = t.dueDate ? new Date(t.dueDate) : new Date(created.getTime() + SLA[pr] * 3600000);
  const st = status(t);
  const closed = st === "Closed" && t.closedTime ? new Date(t.closedTime) : null;
  return {
    id: `ZD-${t.ticketNumber}`, subject: t.subject ?? "", technician: name(t.assignee) || "Unassigned", requester: name(t.contact),
    department: t.department?.name ?? "", category: t.category ?? t.classification ?? "Uncategorised", priority: pr, status: st, channel: t.channel ?? "",
    createdAt: local(created), dueBy: local(due), closedAt: closed ? local(closed) : "",
    firstResponseHrs: t.firstResponseTime ? +(t.firstResponseTime / 3600000).toFixed(1) : 0,
    resolutionHrs: closed ? +((closed - created) / 3600000).toFixed(1) : 0, zohoId: t.id,
  };
}

export async function fetchTickets() {
  if (!env.ZOHO_REFRESH_TOKEN || !env.ZOHO_ORG_ID) throw new Error("Zoho Desk is not configured (ZOHO_* in .env)");
  const cutoff = Date.now() - LOOKBACK_DAYS * 86400000;
  const out = [];
  for (let from = 0; from < 20000; from += 100) {
    const q = new URLSearchParams({ from: String(from), limit: "100", sortBy: "-createdTime", include: "contacts,assignee,departments" });
    if (env.ZOHO_DEPARTMENT_ID) q.set("departmentId", env.ZOHO_DEPARTMENT_ID);
    const r = await getJson(`${env.ZOHO_DESK_URL}/api/v1/tickets?${q}`, { headers: { Authorization: `Zoho-oauthtoken ${await accessToken()}`, orgId: env.ZOHO_ORG_ID } });
    const page = r?.data ?? [];
    for (const t of page) if (new Date(t.createdTime).getTime() >= cutoff) out.push(mapTicket(t));
    if (page.length < 100 || new Date(page.at(-1).createdTime).getTime() < cutoff) break;
  }
  return out;
}
