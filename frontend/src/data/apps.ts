import { isoIn } from "@/lib/format";

export type AppStatus = "Live" | "UAT" | "Development" | "Maintenance" | "Down" | "Planned";
export interface AppRec {
  id: string; name: string; category: string; owner: string; department: string; stack: string; environment: string; status: AppStatus;
  uptime: number; users: number; version: string; lastRelease: string; openIssues: number; url: string; notes: string;
}
const a = (id: string, name: string, category: string, department: string, stack: string, status: AppStatus, uptime: number, users: number, version: string, rel: number, openIssues: number, notes = ""): AppRec => ({
  id, name, category, owner: category === "In-house" ? "Anirudh Verma" : "IT Team", department, stack, environment: status === "Live" || status === "Down" || status === "Maintenance" ? "Production" : status === "UAT" ? "UAT" : "Dev",
  status, uptime, users, version, lastRelease: isoIn(rel), openIssues, url: "", notes,
});
export function seedApps(): AppRec[] {
  return [
    a("A01", "SmartDesk", "In-house", "All", "React · Node · SQL Server", "Live", 99.8, 620, "2.3.0", -9, 3, "Employee portal: IT, HR and admin requests"),
    a("A02", "Smart Leasing", "In-house", "Leasing", "React · Node · SQL Server", "Live", 99.6, 45, "1.8.2", -14, 2, "Leasing and billing, Gems-2 Sec 89"),
    a("A03", "Cheque Register", "In-house", "Finance & Accounts", "React · Flask · SQL Server", "Live", 99.9, 22, "1.2.0", -40, 0),
    a("A04", "Sales Dashboard", "In-house", "Sales", "React · Node · SQL Server", "UAT", 98.9, 18, "0.9.4", -2, 6, "Waiting for management sign-off"),
    a("A05", "MC Review (NFA)", "In-house", "Management", "React · Node · SQL Server", "Live", 99.5, 35, "1.4.1", -21, 1),
    a("A06", "HR Pre-onboarding", "In-house", "HR", "React · Node · SQL Server", "Live", 99.7, 80, "1.1.0", -33, 2, "Careers & referral portal"),
    a("A07", "QMS SAP PR Sync", "In-house", "Procurement", "Python · Flask · SAP", "Live", 99.2, 0, "1.0.3", -55, 1, "Background sync service"),
    a("A08", "VendorGlobe API", "In-house", "Procurement", "Node · SQL Server · SAP", "Maintenance", 97.4, 0, "1.1.0", -6, 2, "PR API mapping change in progress"),
    a("A09", "NOVADE_SWD", "In-house", "Projects", "React · Node · SQL Server", "Development", 0, 0, "0.4.0", -3, 9, "Replacing hosted Novade"),
    a("A10", "M3M One", "In-house", "Projects", "React · Node · SQL Server", "Development", 0, 0, "0.3.0", -4, 7, "Replacing vendor BCG – M3M app"),
    a("A11", "Document Flow", "In-house", "Finance & Accounts", "SAP · SQL Server", "Live", 99.9, 12, "1.0.0", -88, 0),
    a("A12", "IT Manager", "In-house", "IT", "React", "Live", 99.9, 3, "1.0.1", -13, 0),
    a("A13", "SAP S/4HANA", "ERP", "All", "SAP", "Live", 99.95, 210, "2023 FPS02", -120, 4),
    a("A14", "Salesforce CRM", "SaaS", "Sales", "Salesforce", "Live", 99.99, 90, "Winter '27", -30, 1),
    a("A15", "Zoho Desk", "SaaS", "IT", "Zoho", "Live", 99.98, 8, "—", -60, 0),
    a("A16", "Novade (hosted)", "Third-party", "Projects", "SaaS", "Live", 99.1, 140, "—", -200, 3, "To be retired after NOVADE_SWD"),
    a("A17", "BCG – M3M", "Third-party", "Projects", "Vendor hosted", "Down", 92.4, 60, "—", -150, 5, "Intermittent outages, vendor ticket open"),
  ];
}
