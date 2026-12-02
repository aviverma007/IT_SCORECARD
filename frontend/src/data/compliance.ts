import { isoIn } from "@/lib/format";

export type CompStatus = "Compliant" | "Partially compliant" | "Non-compliant" | "Not assessed";
export interface CompItem {
  id: string; area: string; control: string; framework: string; owner: string; status: CompStatus; score: number;
  lastReview: string; nextReview: string; evidence: string; remarks: string;
}
const c = (id: string, area: string, control: string, framework: string, owner: string, status: CompStatus, score: number, last: number, next: number, evidence: string, remarks = ""): CompItem =>
  ({ id, area, control, framework, owner, status, score, lastReview: isoIn(last), nextReview: isoIn(next), evidence, remarks });

/** Placeholder register: the real compliance list is to be shared. */
export function seedCompliance(): CompItem[] {
  return [
    c("C01", "Data security", "Data classification & labelling", "ISO 27001 A.5.12", "Neha Arora", "Partially compliant", 60, -40, 50, "Draft policy", "Labels not yet enforced in M365"),
    c("C02", "Data security", "Encryption of laptops (BitLocker)", "ISO 27001 A.8.24", "Rohit Malhotra", "Partially compliant", 78, -20, 70, "Intune report", "Site laptops pending"),
    c("C03", "Data security", "DLP for email & USB", "ISO 27001 A.8.12", "Neha Arora", "Non-compliant", 15, -60, 30, "—", "Project P12 on hold"),
    c("C04", "Data privacy", "Customer personal data – consent & notice", "DPDP Act 2023", "Legal / IT", "Partially compliant", 55, -30, 25, "Privacy notice v1", "Consent capture in CRM pending"),
    c("C05", "Data privacy", "Data retention & deletion schedule", "DPDP Act 2023", "Legal / IT", "Not assessed", 0, -200, 15, "—"),
    c("C06", "Data privacy", "Breach reporting process (72h)", "DPDP / CERT-In", "Anirudh Verma", "Compliant", 90, -15, 165, "SOP v2"),
    c("C07", "Access control", "Quarterly user access review – SAP", "ISO 27001 A.5.18", "Anirudh Verma", "Compliant", 95, -10, 80, "Review sheet Q2"),
    c("C08", "Access control", "MFA for email and VPN", "ISO 27001 A.8.5", "Rohit Malhotra", "Partially compliant", 55, -5, 25, "Entra report", "45% users pending"),
    c("C09", "Access control", "Joiner / mover / leaver within 24h", "Internal policy", "IT + HR", "Compliant", 92, -12, 78, "SmartDesk logs"),
    c("C10", "Backup & DR", "Daily backup with offsite copy", "ISO 27001 A.8.13", "Neha Arora", "Partially compliant", 70, -8, 22, "Veeam report", "SAP HANA not offsite yet"),
    c("C11", "Backup & DR", "Restore test every quarter", "ISO 27001 A.8.13", "Neha Arora", "Non-compliant", 20, -120, -10, "—", "Overdue"),
    c("C12", "Endpoint security", "EDR coverage ≥ 98%", "Internal KPI", "Neha Arora", "Partially compliant", 82, -3, 27, "EDR console"),
    c("C13", "Endpoint security", "Monthly OS patch compliance ≥ 95%", "ISO 27001 A.8.8", "Vikas Yadav", "Compliant", 96, -6, 24, "WSUS/Intune report"),
    c("C14", "Network security", "Firewall rule review (half-yearly)", "ISO 27001 A.8.20", "Rohit Malhotra", "Compliant", 88, -45, 135, "Change log"),
    c("C15", "Logging", "Log retention 180 days (CERT-In)", "CERT-In 2022 directions", "Anirudh Verma", "Partially compliant", 65, -25, 35, "Syslog server", "Firewall logs only 90 days"),
    c("C16", "Licensing", "Software licence compliance", "Vendor contracts", "Anirudh Verma", "Compliant", 93, -18, 72, "Licence register"),
    c("C17", "Vendor risk", "NDA & security clause with IT vendors", "ISO 27001 A.5.20", "Procurement / IT", "Partially compliant", 60, -50, 40, "Contract tracker"),
  ];
}
