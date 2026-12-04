import { TODAY, iso } from "@/lib/format";
import { seeded } from "@/lib/utils";
import { DEPARTMENTS, TECHNICIANS } from "./common";

/** ServiceDesk Plus priorities are mapped to these; anything else passes through (e.g. "Not set"). */
export type Priority = "Urgent" | "High" | "Medium" | "Low" | (string & {});
export type TicketStatus = "Open" | "On Hold" | "Closed" | "Cancelled";
export interface Ticket {
  id: string; subject: string; technician: string; requester: string; department: string; category: string; priority: Priority;
  status: TicketStatus; channel: string; createdAt: string; dueBy: string; closedAt: string; firstResponseHrs: number; resolutionHrs: number;
  /* from ServiceDesk Plus via IT Manager */
  application?: string; group?: string; site?: string; subcategory?: string; sdpStatus?: string; url?: string; sdpId?: string;
}
/** SLA resolution targets in hours, per priority (edit to match Zoho Desk SLA policy). */
export const SLA_HOURS: Record<"Urgent" | "High" | "Medium" | "Low", number> = { Urgent: 4, High: 8, Medium: 24, Low: 48 };

const CATS: Record<string, string[]> = {
  Hardware: ["Laptop not booting", "Keyboard keys not working", "Monitor flickering", "Laptop battery draining fast", "Docking station not detected"],
  Software: ["MS Office activation error", "AutoCAD licence expired", "Install Adobe Acrobat", "Teams crashing on start", "Need Power BI Desktop"],
  Network: ["Wi-Fi drops on 3rd floor", "VPN not connecting", "Slow internet at site office", "LAN port dead at desk", "Firewall blocking portal"],
  "Email / Outlook": ["Mailbox full", "Outlook not syncing", "Shared mailbox access", "Email bounce to client", "Distribution list update"],
  "SAP Access": ["SAP role for VA01", "SAP password reset", "FI posting authorisation", "SAP GUI install", "PR release strategy issue"],
  Printer: ["Printer offline", "Scanner to email not working", "Toner replacement", "Paper jam on 2nd floor printer"],
  "Access & Password": ["AD account locked", "New joinee account creation", "Folder access on file server", "MFA reset", "Exit – disable account"],
  "Business Apps": ["SmartDesk login issue", "Smart Leasing invoice error", "Sales Dashboard data mismatch", "Cheque Register report", "Salesforce lead not syncing"],
  CCTV: ["Camera offline at Gems site", "NVR storage full", "Footage request for 12th"],
};
const PEOPLE = ["Aman Gupta", "Ritika Sharma", "Karan Mehta", "Simran Kaur", "Rahul Bansal", "Priya Nair", "Saurabh Jain", "Ankita Verma", "Mohit Sethi", "Neeraj Kapoor", "Tanvi Joshi", "Harsh Vardhan", "Kavya Reddy", "Sahil Arora"];
const CHANNELS = ["Email", "Portal", "Phone", "Walk-in"];
const SAMPLE_APPS = ["Untagged", "Untagged", "Untagged", "SAP", "SAP", "Microsoft 365", "Salesforce", "AutoCAD", "Visilean", "ManageEngine", "Tally"];

export function seedTickets(): Ticket[] {
  const r = seeded(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const cats = Object.keys(CATS);
  const out: Ticket[] = [];
  const now = TODAY.getTime() + 5 * 3600000; // ~5pm today
  for (let i = 0; i < 260; i++) {
    const ageDays = Math.floor(Math.pow(r(), 1.35) * 120);
    const created = new Date(now - ageDays * 86400000 - Math.floor(r() * 9) * 3600000);
    const pr: Priority = r() < 0.08 ? "Urgent" : r() < 0.3 ? "High" : r() < 0.78 ? "Medium" : "Low";
    const tech = TECHNICIANS[Math.min(TECHNICIANS.length - 1, Math.floor(Math.pow(r(), 0.85) * TECHNICIANS.length))]!;
    const techSkill = 1 + TECHNICIANS.indexOf(tech) * 0.07; // later technicians are a bit slower
    const target = SLA_HOURS[pr as keyof typeof SLA_HOURS];
    const due = new Date(created.getTime() + target * 3600000);
    const resolution = Math.max(0.3, target * (0.12 + Math.pow(r(), 2.2) * 1.05) * techSkill);
    const closedTime = created.getTime() + resolution * 3600000;
    const open = ageDays < 4 ? r() < 0.55 : ageDays < 12 ? r() < 0.12 : r() < 0.015;
    const status: TicketStatus = open ? (r() < 0.25 ? "On Hold" : "Open") : closedTime > now ? "Open" : "Closed";
    const cat = pick(cats);
    const t = (d: Date) => `${iso(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    out.push({
      id: `ZD-${(18420 - i).toString()}`, subject: pick(CATS[cat]!), technician: tech, requester: pick(PEOPLE), department: pick(DEPARTMENTS),
      category: cat, priority: pr, status, channel: pick(CHANNELS), createdAt: t(created), dueBy: t(due),
      closedAt: status === "Closed" ? t(new Date(closedTime)) : "", firstResponseHrs: +(0.1 + r() * Math.min(4, target / 3) * techSkill).toFixed(1),
      resolutionHrs: status === "Closed" ? +resolution.toFixed(1) : 0,
      application: SAMPLE_APPS[Math.floor(r() * SAMPLE_APPS.length)], group: "IT Helpdesk", sdpStatus: status === "Closed" ? "Closed" : status,
    });
  }
  return out;
}

const NOW = () => { const d = new Date(TODAY); d.setHours(17, 0, 0, 0); return d; };
const asDate = (s: string) => new Date(s.length > 10 ? s : `${s}T12:00`);
export const isOpen = (t: Ticket) => t.status === "Open" || t.status === "On Hold";
export const isClosed = (t: Ticket) => t.status === "Closed";
/** Measured for SLA: has a due time and isn't cancelled (cancelled tickets count neither for nor against). */
export const hasSla = (t: Ticket) => !!t.dueBy && t.status !== "Cancelled";
/** Breached = closed after due, or still open past due. */
export const isOverdue = (t: Ticket) => hasSla(t) && (t.status === "Closed" ? !!t.closedAt && asDate(t.closedAt) > asDate(t.dueBy) : NOW() > asDate(t.dueBy));
export const slaMet = (t: Ticket) => hasSla(t) && t.status === "Closed" && !!t.closedAt && asDate(t.closedAt) <= asDate(t.dueBy);
