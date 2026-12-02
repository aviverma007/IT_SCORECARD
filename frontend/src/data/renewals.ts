/* Renewals, modelled on Wallos subscriptions (name, cost, cycle, next payment, category, notify-before)
   extended with multiple licences per application, each with its own renewal date. */
import { isoIn } from "@/lib/format";

export type Cycle = "Monthly" | "Quarterly" | "Half-yearly" | "Yearly" | "3 Years";
export const CYCLE_MONTHS: Record<Cycle, number> = { Monthly: 1, Quarterly: 3, "Half-yearly": 6, Yearly: 12, "3 Years": 36 };
export interface License { id: string; plan: string; seats: number; used: number; cost: number; cycle: Cycle; renewalDate: string; licenseKey: string }
export interface Renewal {
  id: string; name: string; type: "Application" | "Service"; vendor: string; category: string; important: boolean; owner: string;
  notifyDays: number; url: string; notes: string; users: string; licenses: License[];
}
let n = 0;
const L = (plan: string, seats: number, used: number, cost: number, cycle: Cycle, days: number): License => ({ id: `L${++n}`, plan, seats, used, cost, cycle, renewalDate: isoIn(days), licenseKey: "" });
const R = (id: string, name: string, type: Renewal["type"], vendor: string, category: string, important: boolean, users: string, licenses: License[], notes = ""): Renewal =>
  ({ id, name, type, vendor, category, important, owner: "Anirudh Verma", notifyDays: 30, url: "", notes, users, licenses });

export function seedRenewals(): Renewal[] {
  n = 0;
  return [
    R("S01", "Microsoft 365", "Application", "Zenith Licensing Pvt Ltd", "Productivity", true, "All employees", [L("M365 E3", 320, 302, 7680000, "Yearly", 12), L("Business Basic", 150, 121, 540000, "Yearly", 118), L("Power BI Pro", 25, 22, 300000, "Yearly", 12)]),
    R("S02", "SAP S/4HANA – support", "Application", "Indus Software Partners", "ERP", true, "Finance, Procurement, Sales", [L("Enterprise support", 1, 1, 4200000, "Yearly", 64), L("Professional users", 120, 114, 0, "Yearly", 64)]),
    R("S03", "Salesforce Sales Cloud", "Application", "Indus Software Partners", "CRM", true, "Sales, CRM", [L("Enterprise edition", 90, 84, 6100000, "Yearly", 41)]),
    R("S04", "AutoCAD", "Application", "Zenith Licensing Pvt Ltd", "Design", true, "Projects, Architecture", [L("AutoCAD LT", 12, 12, 504000, "Yearly", -6), L("AutoCAD full", 4, 4, 360000, "Yearly", 150)], "LT seats lapsed – renewal PO pending"),
    R("S05", "Zoho Desk", "Application", "Zoho", "Service desk", true, "IT team", [L("Professional", 8, 6, 115000, "Yearly", 27)]),
    R("S06", "EDR – endpoint security", "Application", "SecureEdge Technologies", "Security", true, "All endpoints", [L("EDR Advanced", 450, 418, 1620000, "Yearly", 95)]),
    R("S07", "Adobe Creative Cloud", "Application", "Zenith Licensing Pvt Ltd", "Design", false, "Marketing", [L("All apps – teams", 6, 5, 420000, "Yearly", 22)]),
    R("S08", "Veeam Backup", "Application", "DataVault Services", "Backup", true, "IT", [L("VUL – 20 instances", 20, 17, 380000, "Yearly", 54)]),
    R("S09", "Novade (hosted)", "Application", "Novade", "Projects", false, "Site QA/QC teams", [L("Enterprise", 140, 118, 2200000, "Yearly", 33)], "Do not renew beyond 3 months – NOVADE_SWD replacing"),
    R("S10", "BCG – M3M app", "Application", "BCG partner", "Projects", false, "Projects, Management", [L("Platform fee", 1, 1, 3600000, "Yearly", 18)], "Negotiate short-term renewal; M3M One replacing"),
    R("S11", "Tally Prime", "Application", "Crestline IT Services", "Finance", false, "Accounts (subsidiaries)", [L("Multi-user", 3, 3, 81000, "Yearly", -2)]),
    R("S12", "Primavera P6", "Application", "Zenith Licensing Pvt Ltd", "Projects", false, "Planning", [L("EPPM", 5, 4, 650000, "Yearly", 140)]),
    R("V01", "Firewall UTM bundle", "Service", "Fortline Security", "Security", true, "HO + sites", [L("HO cluster", 2, 2, 980000, "Yearly", 9), L("Site firewalls", 5, 5, 425000, "Yearly", 200)]),
    R("V02", "Internet leased line – HO", "Service", "Netlink Telecom Services", "Connectivity", true, "HO", [L("ILL 200 Mbps", 1, 1, 96000, "Monthly", 4)]),
    R("V03", "Broadband – site offices", "Service", "Skyline Networks", "Connectivity", false, "Sites", [L("100 Mbps × 5", 5, 5, 45000, "Quarterly", 47)]),
    R("V04", "Domains", "Service", "Optima Hosting", "Domain & SSL", true, "Websites, email", [L("smartworlddevelopers.com", 1, 1, 1800, "Yearly", 76), L("Project microsites (6)", 6, 6, 9000, "Yearly", -12)]),
    R("V05", "Wildcard SSL certificate", "Service", "Optima Hosting", "Domain & SSL", true, "All web apps", [L("*.smartworlddevelopers.com", 1, 1, 38000, "Yearly", 19)]),
    R("V06", "Cloud VMs & storage", "Service", "CloudNine Systems", "Cloud", true, "In-house apps", [L("App servers", 6, 6, 185000, "Monthly", 11), L("Backup storage 10 TB", 1, 1, 42000, "Monthly", 11)]),
    R("V07", "Printer & copier AMC", "Service", "Metro Office Automation", "AMC", false, "All sites", [L("Comprehensive AMC – 28 devices", 28, 28, 310000, "Yearly", 160)]),
    R("V08", "Server & storage AMC", "Service", "Techserve Solutions Pvt Ltd", "AMC", true, "Server room", [L("24×7 4-hr response", 1, 1, 560000, "Yearly", 25)]),
    R("V09", "CCTV & biometric AMC", "Service", "Vision CCTV Solutions", "AMC", false, "Sites", [L("Camera AMC – 180 cams", 180, 180, 270000, "Yearly", -20)]),
  ];
}
export const nextRenewal = (r: Renewal) => r.licenses.map((l) => l.renewalDate).sort()[0] ?? "";
export const annualCost = (l: License) => (l.cost * 12) / ({ Monthly: 1, Quarterly: 3, "Half-yearly": 6, Yearly: 12, "3 Years": 36 }[l.cycle]);
