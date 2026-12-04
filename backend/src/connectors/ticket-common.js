/* Shared ticket mapping: an IT Manager / ServiceDesk Plus ticket → the scorecard's ticket shape. */
const env = (k, d = "") => (process.env[k] ?? d).trim();
export const CLOSED_STATUS = /resolv|clos|cancel|complet|reject|done/i;

/* India time "YYYY-MM-DDTHH:mm" so dates and periods line up with what people see */
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: env("TZ_DISPLAY", "Asia/Kolkata"), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const local = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const PRI = (p) => (/urgent|critical|p1/i.test(p) ? "Urgent" : /high|p2/i.test(p) ? "High" : /medium|normal|p3/i.test(p) ? "Medium" : /low|p4/i.test(p) ? "Low" : p ? p : "Not set");

/** t: { id, displayId, subject, status, open, priority, category, subcategory, item, group, site, requester, requesterDept, technician, createdAt, dueAt, closedAt, url, appName? } (ISO dates) */
export function toScorecard(t) {
  const created = t.createdAt ? new Date(t.createdAt) : null;
  const closed = !t.open && t.closedAt ? new Date(t.closedAt) : null;
  return {
    id: String(t.displayId || t.id),
    sdpId: String(t.id),
    subject: t.subject ?? "",
    technician: t.technician || "Unassigned",
    requester: t.requester ?? "",
    department: t.requesterDept ?? "",
    category: t.category || "Not categorised",
    subcategory: t.subcategory ?? "",
    item: t.item ?? "",
    group: t.group || "No group",
    site: t.site ?? "",
    application: t.appName || "Untagged",
    priority: PRI(t.priority ?? ""),
    status: /cancel|reject/i.test(t.status ?? "") ? "Cancelled" : !t.open ? "Closed" : /hold|wait|pending/i.test(t.status ?? "") ? "On Hold" : "Open",
    sdpStatus: t.status ?? "",
    channel: "",
    createdAt: local(t.createdAt),
    dueBy: local(t.dueAt),
    closedAt: closed ? local(t.closedAt) : "",
    firstResponseHrs: 0,
    resolutionHrs: created && closed && !/cancel|reject/i.test(t.status ?? "") ? Math.max(0, +((closed - created) / 36e5).toFixed(1)) : 0,
    url: t.url ?? "",
  };
}
