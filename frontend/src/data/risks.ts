import { isoIn } from "@/lib/format";

export type RiskStatus = "Open" | "Mitigating" | "Accepted" | "Closed";
export interface Risk {
  id: string; head: string; title: string; description: string; likelihood: number; impact: number; owner: string; mitigation: string;
  status: RiskStatus; raisedOn: string; targetDate: string;
}
export const RISK_HEADS = ["Cyber security", "Infrastructure & DR", "Data protection", "Applications", "Vendor dependency", "People & process"];
const k = (id: string, head: string, title: string, description: string, likelihood: number, impact: number, owner: string, mitigation: string, status: RiskStatus, raised: number, target: number): Risk =>
  ({ id, head, title, description, likelihood, impact, owner, mitigation, status, raisedOn: isoIn(raised), targetDate: isoIn(target) });

export function seedRisks(): Risk[] {
  return [
    k("R01", "Cyber security", "Phishing leading to account takeover", "Users without MFA can be compromised through credential phishing.", 4, 5, "Rohit Malhotra", "Complete MFA rollout, monthly phishing simulation.", "Mitigating", -45, 20),
    k("R02", "Cyber security", "Ransomware on file server", "Legacy AV on some endpoints, flat network to file server.", 3, 5, "Neha Arora", "EDR rollout, VLAN segmentation, immutable backups.", "Mitigating", -60, 25),
    k("R03", "Cyber security", "Unpatched internet-facing apps", "Web apps not yet covered by VAPT this year.", 3, 4, "Vikas Yadav", "VAPT in progress (P11), WAF in front of portals.", "Open", -20, 35),
    k("R04", "Infrastructure & DR", "Single ISP at site offices", "Sites go offline when the only link fails.", 4, 3, "Rohit Malhotra", "SD-WAN with 4G failover.", "Mitigating", -70, 40),
    k("R05", "Infrastructure & DR", "Server room power backup insufficient", "UPS runtime under 10 minutes; DG switchover gap.", 3, 5, "Vikas Yadav", "New 20 kVA UPS and battery bank (P02).", "Open", -55, -5),
    k("R06", "Infrastructure & DR", "No tested DR for SAP", "SAP HANA backups not restored in a test this year.", 2, 5, "Neha Arora", "Quarterly restore drill, offsite copy.", "Open", -90, -10),
    k("R07", "Data protection", "Customer data exported to personal email", "No DLP; sales data shared outside.", 3, 4, "Neha Arora", "DLP policy, USB block (P12).", "Open", -40, 90),
    k("R08", "Data protection", "DPDP Act non-compliance penalties", "Consent and retention processes not complete.", 2, 5, "Legal / IT", "Consent capture in CRM, retention schedule.", "Mitigating", -30, 60),
    k("R09", "Applications", "Single developer for in-house apps", "All in-house apps depend on one person; no handover docs.", 4, 4, "IT Head", "Documentation, code in GitHub, backup resource.", "Open", -100, 45),
    k("R10", "Applications", "Hosted Novade outage or price hike", "Projects team depends on vendor-hosted app.", 3, 3, "Anirudh Verma", "NOVADE_SWD in-house rebuild (P05).", "Mitigating", -35, 60),
    k("R11", "Vendor dependency", "BCG – M3M app instability", "Frequent outages; contract renewal due.", 4, 3, "Anirudh Verma", "M3M One rebuild (P06); negotiate short renewal.", "Mitigating", -28, 50),
    k("R12", "Vendor dependency", "Licence renewal missed", "Missed renewals stop work (e.g. AutoCAD).", 3, 3, "Anirudh Verma", "Renewals tracker with 30-day alerts.", "Mitigating", -15, 15),
    k("R13", "People & process", "Shared admin passwords", "Some network devices use common admin credentials.", 3, 4, "Rohit Malhotra", "Password vault, named admin accounts.", "Open", -25, 30),
    k("R14", "People & process", "Assets not returned by leavers", "Laptops not recovered at exit.", 3, 2, "Pooja Rawat", "Exit clearance linked to SmartDesk.", "Closed", -120, -30),
    k("R15", "Cyber security", "Old Windows 10 machines", "Machines past support end.", 4, 3, "Vikas Yadav", "Upgrade or replace 40 machines.", "Accepted", -80, 120),
  ];
}
export const riskScore = (r: Risk) => r.likelihood * r.impact;
export const riskLevel = (s: number) => (s >= 15 ? "Critical" : s >= 10 ? "High" : s >= 5 ? "Medium" : "Low");
