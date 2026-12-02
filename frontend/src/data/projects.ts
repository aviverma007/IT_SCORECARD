import { isoIn } from "@/lib/format";

export type ProjectCat = "INFRA" | "APPLICATION" | "SECURITY" | "OTHERS";
export type ProjectStatus = "On track" | "At risk" | "Delayed" | "Completed" | "On hold";
export interface KeyPoint { id: string; text: string; pct: number }
export interface Project {
  id: string; name: string; category: ProjectCat; owner: string; status: ProjectStatus; priority: "High" | "Medium" | "Low";
  startDate: string; targetDate: string; description: string; keyPoints: KeyPoint[];
}
const kp = (id: string, list: [string, number][]): KeyPoint[] => list.map(([text, pct], i) => ({ id: `${id}-k${i}`, text, pct }));

export function seedProjects(): Project[] {
  return [
    { id: "P01", name: "SD-WAN rollout across all sites", category: "INFRA", owner: "Anirudh Verma", status: "On track", priority: "High", startDate: isoIn(-75), targetDate: isoIn(40),
      description: "Replace point-to-point links with SD-WAN between HO and 5 project sites.",
      keyPoints: kp("P01", [["Vendor finalised & PO released", 100], ["HO + Gems site live", 100], ["Orchard & One DXP cut-over", 60], ["Sohna site office", 10], ["Old MPLS links surrendered", 0]]) },
    { id: "P02", name: "Server room UPS & cooling upgrade", category: "INFRA", owner: "Vikas Yadav", status: "Delayed", priority: "High", startDate: isoIn(-60), targetDate: isoIn(-5),
      description: "20 kVA online UPS with battery bank, precision AC for the HO server room.",
      keyPoints: kp("P02", [["Load audit", 100], ["UPS delivered", 100], ["Battery bank installation", 40], ["Precision AC", 20]]) },
    { id: "P03", name: "Wi-Fi 6 for corporate office", category: "INFRA", owner: "Rohit Malhotra", status: "Completed", priority: "Medium", startDate: isoIn(-120), targetDate: isoIn(-20),
      description: "Replace 18 APs, guest SSID with captive portal.", keyPoints: kp("P03", [["Site survey", 100], ["AP installation", 100], ["Guest portal", 100]]) },
    { id: "P04", name: "Backup to cloud (3-2-1)", category: "INFRA", owner: "Neha Arora", status: "At risk", priority: "High", startDate: isoIn(-40), targetDate: isoIn(25),
      description: "Veeam jobs for SAP, file server and SQL to cloud object storage, monthly restore tests.",
      keyPoints: kp("P04", [["Backup policy approved", 100], ["SQL & file server jobs", 70], ["SAP HANA backup", 20], ["First restore drill", 0]]) },
    { id: "P05", name: "NOVADE_SWD – in-house rebuild", category: "APPLICATION", owner: "Anirudh Verma", status: "On track", priority: "High", startDate: isoIn(-30), targetDate: isoIn(60),
      description: "Replace hosted Novade app with own app and SQL database.",
      keyPoints: kp("P05", [["Data model & DB", 90], ["Snag / inspection module", 55], ["Mobile-friendly UI", 40], ["Data migration from Novade", 10], ["UAT with site teams", 0]]) },
    { id: "P06", name: "M3M One – replace vendor governance app", category: "APPLICATION", owner: "Anirudh Verma", status: "On track", priority: "High", startDate: isoIn(-25), targetDate: isoIn(50),
      description: "In-house rebuild of the BCG – M3M project governance app to end the vendor contract.",
      keyPoints: kp("P06", [["Screen-by-screen parity list", 100], ["Dashboard & milestones", 60], ["Approvals workflow", 30], ["Cut-over plan", 0]]) },
    { id: "P07", name: "Sales Dashboard go-live", category: "APPLICATION", owner: "Anirudh Verma", status: "At risk", priority: "High", startDate: isoIn(-50), targetDate: isoIn(7),
      description: "Sales & leasing dashboard for management, sign-off pending.",
      keyPoints: kp("P07", [["Data pipelines", 100], ["Leasing views", 100], ["Workflow rules", 80], ["Management sign-off", 0]]) },
    { id: "P08", name: "SmartDesk v2 (employee portal)", category: "APPLICATION", owner: "Anirudh Verma", status: "Completed", priority: "Medium", startDate: isoIn(-90), targetDate: isoIn(-15),
      description: "New SmartDesk with HR, IT and admin request flows.", keyPoints: kp("P08", [["IT requests", 100], ["HR letters", 100], ["Admin requests", 100]]) },
    { id: "P09", name: "EDR on all endpoints", category: "SECURITY", owner: "Neha Arora", status: "On track", priority: "High", startDate: isoIn(-35), targetDate: isoIn(20),
      description: "Replace legacy antivirus with EDR on 450 endpoints.", keyPoints: kp("P09", [["Pilot – IT & Finance", 100], ["HO rollout", 85], ["Site laptops", 45], ["Legacy AV removed", 20]]) },
    { id: "P10", name: "MFA for email and VPN", category: "SECURITY", owner: "Rohit Malhotra", status: "Delayed", priority: "High", startDate: isoIn(-45), targetDate: isoIn(-3),
      description: "Conditional access + MFA for all users.", keyPoints: kp("P10", [["Policy design", 100], ["IT & management enrolled", 100], ["All users enrolled", 55], ["Legacy auth blocked", 0]]) },
    { id: "P11", name: "VAPT – external & web apps", category: "SECURITY", owner: "Vikas Yadav", status: "On track", priority: "Medium", startDate: isoIn(-10), targetDate: isoIn(35),
      description: "Annual VAPT by CERT-In empanelled auditor.", keyPoints: kp("P11", [["Auditor onboarded", 100], ["External scan", 40], ["Web app testing", 0], ["Closure report", 0]]) },
    { id: "P12", name: "DLP & USB control", category: "SECURITY", owner: "Neha Arora", status: "On hold", priority: "Low", startDate: isoIn(-20), targetDate: isoIn(90),
      description: "Block USB storage, monitor data leaving via email.", keyPoints: kp("P12", [["Tool evaluation", 60], ["Policy approval", 0]]) },
    { id: "P13", name: "IT policy & SOP refresh", category: "OTHERS", owner: "Anirudh Verma", status: "On track", priority: "Medium", startDate: isoIn(-15), targetDate: isoIn(30),
      description: "Acceptable use, asset, password and backup policies.", keyPoints: kp("P13", [["Draft policies", 70], ["HR & Legal review", 20], ["Employee sign-off", 0]]) },
    { id: "P14", name: "Asset tagging & physical audit", category: "OTHERS", owner: "Pooja Rawat", status: "At risk", priority: "Medium", startDate: isoIn(-28), targetDate: isoIn(10),
      description: "QR tags on every asset, location verification at all sites.", keyPoints: kp("P14", [["Tags printed", 100], ["HO audit", 90], ["Site audits", 35]]) },
  ];
}
export const projectPct = (p: Project) => (p.keyPoints.length ? Math.round(p.keyPoints.reduce((a, k) => a + k.pct, 0) / p.keyPoints.length) : 0);
