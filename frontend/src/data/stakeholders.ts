import { isoIn } from "@/lib/format";
import { seeded } from "@/lib/utils";

export interface Meeting { id: string; date: string; application: string; department: string; stakeholders: string; mode: "In person" | "Teams" | "Site visit"; agenda: string; notes: string }
export type ReqStatus = "Open" | "In progress" | "Done" | "Rejected";
export interface Requirement {
  id: string; meetingId: string; application: string; text: string; raisedBy: string; priority: "High" | "Medium" | "Low";
  status: ReqStatus; raisedOn: string; closedOn: string; resolution: string;
}

const M: [string, string, string, string][] = [
  ["Sales Dashboard", "Sales", "Head of Sales, CRM Manager", "Review leasing views & approval flow"],
  ["Smart Leasing", "Leasing", "Leasing Head, Accounts", "Invoice format and GST changes"],
  ["SmartDesk", "HR", "HR Manager, Admin Head", "New HR letter templates"],
  ["NOVADE_SWD", "Projects", "QA/QC Head, Site Engineers", "Snag list flow on mobile"],
  ["M3M One", "Projects", "Project Director, PMO", "Parity with BCG app screens"],
  ["MC Review (NFA)", "Management", "CFO office", "NFA approval levels"],
  ["Cheque Register", "Finance & Accounts", "Accounts Manager", "Bank reconciliation export"],
  ["HR Pre-onboarding", "HR", "Talent Acquisition", "Referral bonus tracking"],
  ["SAP S/4HANA", "Procurement", "Procurement Head", "PR release strategy"],
  ["Salesforce CRM", "CRM", "CRM Manager", "Lead sync with website"],
];
const REQS: Record<string, string[]> = {
  "Sales Dashboard": ["Add unit-wise inventory view", "Export to Excel with filters", "Approval needed before booking cancel", "Show broker-wise sales"],
  "Smart Leasing": ["GST breakup on invoice", "Auto reminder for rent due", "Tenant ledger PDF", "CAM charges escalation"],
  SmartDesk: ["Experience letter template", "Bulk upload of joiners", "Mobile view for requests"],
  NOVADE_SWD: ["Photo upload offline", "Snag ageing report", "Contractor-wise filter", "Sign-off by QA head"],
  "M3M One": ["Milestone Gantt view", "Weekly progress email", "Role-based access"],
  "MC Review (NFA)": ["Add 4th approval level", "Attach quotes comparison", "Email on rejection"],
  "Cheque Register": ["Bank recon export", "PDC reminder"],
  "HR Pre-onboarding": ["Referral payout status", "Offer letter e-sign"],
  "SAP S/4HANA": ["Release strategy by amount", "PR to PO report"],
  "Salesforce CRM": ["Website lead dedupe", "Site visit feedback form"],
};
const HOW = ["Built in a new release", "Configured in app settings", "Report added", "Handled by SAP role change", "Template added", "Workflow rule updated"];

export function seedMeetings(): Meeting[] {
  const r = seeded(3);
  const out: Meeting[] = [];
  for (let i = 0; i < 18; i++) {
    const [app, dept, who, agenda] = M[i % M.length]!;
    out.push({ id: `MT${String(i + 1).padStart(2, "0")}`, date: isoIn(-Math.floor(5 + i * 6.5 + r() * 4)), application: app, department: dept, stakeholders: who,
      mode: (["In person", "Teams", "Site visit"] as const)[Math.floor(r() * 3)]!, agenda, notes: "" });
  }
  return out;
}

export function seedRequirements(): Requirement[] {
  const r = seeded(17);
  const out: Requirement[] = [];
  seedMeetings().forEach((m) => {
    const list = REQS[m.application] ?? [];
    const k = 1 + Math.floor(r() * Math.min(3, list.length));
    for (let j = 0; j < k; j++) {
      const text = list[(j + Math.floor(r() * list.length)) % list.length]!;
      const age = -Math.round((new Date(m.date).getTime() - Date.now()) / 86400000);
      const x = r();
      const status: ReqStatus = age < 8 ? (x < 0.6 ? "Open" : "In progress") : x < 0.62 ? "Done" : x < 0.82 ? "In progress" : x < 0.93 ? "Open" : "Rejected";
      const took = Math.max(1, Math.floor(r() * Math.min(age, 30)));
      out.push({ id: `${m.id}-R${j + 1}`, meetingId: m.id, application: m.application, text, raisedBy: m.stakeholders.split(",")[0]!.trim(),
        priority: (["High", "Medium", "Low"] as const)[Math.floor(r() * 3)]!, status, raisedOn: m.date,
        closedOn: status === "Done" || status === "Rejected" ? isoIn(-(age - took)) : "",
        resolution: status === "Done" ? `${HOW[Math.floor(r() * HOW.length)]}` : status === "Rejected" ? "Out of scope – handled by process change" : "" });
    }
  });
  return out;
}
