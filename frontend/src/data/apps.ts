/* Applications: same columns as IT Manager's "Application details" workbook (Applications sheet),
   plus licensed users from its "App users" sheet. The sample below is illustrative only; the real list is
   loaded with Edit → Import (the .xlsb / .xlsx export) and saved on the server, never in this public repo. */

export const APP_STATUSES = ["planning", "development", "testing", "uat", "live", "maintenance", "on-hold", "retired"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];
export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const HOSTINGS = ["on-prem", "cloud", "saas", "desktop", ""] as const;

export interface AppRec {
  id: string;
  name: string;
  code: string;
  source: "in-house" | "vendor";
  tagline: string;
  description: string;
  department: string;
  category: string;
  status: AppStatus;
  priority: string;
  owner: string;
  url: string;
  hosting: string;
  vendor: string;
  seats: number;
  activeUsers: number;
  version: string;
  techStack: string;
  startDate: string;
  goLiveDate: string;
  ticketKeywords: string;
}

export interface AppUser { id: string; application: string; name: string; email: string; department: string; role: string }

export const STATUS_LABEL: Record<AppStatus, string> = {
  planning: "Planning", development: "Development", testing: "Testing", uat: "UAT", live: "Live", maintenance: "Maintenance", "on-hold": "On hold", retired: "Retired",
};
export const IN_PROGRESS: AppStatus[] = ["planning", "development", "testing", "uat"];

/** App users sheet uses licence names; map them to the application they belong to. */
export const USER_APP_ALIASES: Record<string, string> = {
  "autocad lt": "AutoCAD",
  "autocad - including specialized toolsets": "AutoCAD",
  "creative cloud pro": "Adobe CC",
};

const s = (name: string, source: AppRec["source"], category: string, status: AppStatus, extra: Partial<AppRec> = {}): AppRec => ({
  id: (extra.code ?? name).toUpperCase().replace(/[^A-Z0-9]+/g, "_"), name, code: (extra.code ?? name).toUpperCase().replace(/[^A-Z0-9]+/g, "_"), source, tagline: "", description: "",
  department: "", category, status, priority: "medium", owner: "", url: "", hosting: source === "vendor" ? "saas" : "on-prem", vendor: "", seats: 0, activeUsers: 0,
  version: "", techStack: "", startDate: "", goLiveDate: "", ticketKeywords: "", ...extra,
});

/** Illustrative sample shown until the real workbook is imported. */
export function seedApps(): AppRec[] {
  return [
    s("Smart Leasing", "in-house", "Finance & billing", "live", { tagline: "Commercial leasing & billing", department: "Leasing & Finance", priority: "critical", seats: 24, activeUsers: 21, version: "4.1", techStack: "React, Flask, SQL Server", ticketKeywords: "leasing, rent invoice" }),
    s("SmartDesk", "in-house", "Employee portal", "uat", { tagline: "Employee portal", department: "All employees", priority: "high", seats: 1500, activeUsers: 1104, version: "2.4.0", techStack: "React, Node.js, SQL Server" }),
    s("Cheque Register", "in-house", "Finance & billing", "live", { department: "Accounts", seats: 12, activeUsers: 11, version: "1.0.3", techStack: "React, Node.js, SQL Server", ticketKeywords: "cheque" }),
    s("M3M One", "in-house", "Project governance", "development", { department: "Projects", priority: "critical", seats: 15, activeUsers: 4, version: "0.3.0", techStack: "React, Node.js, SQL Server" }),
    s("SAP", "vendor", "ERP & Finance", "live", { vendor: "SAP", hosting: "on-prem", seats: 260, activeUsers: 231, ticketKeywords: "S4, FICO, T-code" }),
    s("Salesforce", "vendor", "CRM & Sales", "live", { vendor: "Salesforce", seats: 180, activeUsers: 156, ticketKeywords: "SFDC" }),
    s("Microsoft 365", "vendor", "Productivity", "live", { vendor: "Microsoft", seats: 1500, activeUsers: 1382, ticketKeywords: "Outlook, Teams, OneDrive, mailbox" }),
    s("AutoCAD", "vendor", "Construction & Design", "live", { vendor: "Autodesk", hosting: "desktop", seats: 35, activeUsers: 29 }),
  ];
}

const words = (s: string) => s.split(/[,;]+/).map((x) => x.trim()).filter((x) => x.length >= 2);
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Build a matcher that tags a helpdesk ticket to an application (in-house apps are tried first: they're more specific). */
export function ticketMatcher(apps: AppRec[]) {
  const ordered = [...apps].sort((a, b) => Number(b.source === "in-house") - Number(a.source === "in-house") || b.name.length - a.name.length);
  const rules = ordered.map((a) => {
    const terms = [a.name, ...words(a.ticketKeywords)].filter(Boolean);
    const re = new RegExp(`(^|[^a-z0-9])(${terms.map((t) => esc(t.toLowerCase())).join("|")})([^a-z0-9]|$)`, "i");
    return { id: a.id, re, keys: new Set(terms.map(compact)) };
  });
  return (t: { subject: string; category: string; group?: string }) => {
    const g = compact(t.group ?? ""), c = compact(t.category);
    for (const r of rules) if (r.keys.has(g) || r.keys.has(c)) return r.id;
    const text = `${t.subject} ${t.category} ${t.group ?? ""}`;
    for (const r of rules) if (r.re.test(text)) return r.id;
    return null;
  };
}
