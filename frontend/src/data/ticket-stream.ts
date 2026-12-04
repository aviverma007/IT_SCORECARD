/* Application vs Infra tickets. ServiceDesk Plus group decides; for tickets without a group, the category does.
   Edit these lists to move a group or category to the other side. Matching ignores case. */
import type { Ticket } from "./tickets";

export type Stream = "Application" | "Infra" | "Unclassified";

export const STREAM_GROUPS: Record<"Application" | "Infra", string[]> = {
  Application: ["SAP", "Application", "Vista ERP", "Salesforce", "Software Issues", "Vendor Globe", "4QT"],
  Infra: ["IT Support Team", "Network", "Printer Problems", "Hardware Problems", "Server", "CCTV", "Security", "IT-Security", "ITS"],
};
export const STREAM_CATEGORIES: Record<"Application" | "Infra", string[]> = {
  Application: ["SAP", "Vista ERP", "SFDC", "Software"],
  Infra: ["Network", "Internet", "Printers", "INFRA", "Desktop Hardware", "Server", "CCTV", "Operating System", "Routers", "Switches", "Telephone", "User Administration", "IT-Security", "ITS", "Services"],
};

const has = (list: string[], v?: string) => !!v && list.some((x) => x.toLowerCase() === v.toLowerCase());
export function streamOf(t: Ticket): Stream {
  if (has(STREAM_GROUPS.Application, t.group)) return "Application";
  if (has(STREAM_GROUPS.Infra, t.group)) return "Infra";
  if (has(STREAM_CATEGORIES.Application, t.category)) return "Application";
  if (has(STREAM_CATEGORIES.Infra, t.category)) return "Infra";
  return "Unclassified";
}
