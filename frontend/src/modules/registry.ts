import { lazy } from "react";
import { AppWindow, House, UsersRound, CalendarClock, FolderKanban, Gauge, Handshake, HardDrive, ShieldAlert, ShieldCheck, Truck, Wallet, type LucideIcon } from "@/lib/icons";

export type TabId = "home" | "team" | "sla" | "projects" | "compliance" | "budget" | "renewals" | "assets" | "risk" | "apps" | "vendors" | "stakeholders";
export interface Tab { id: TabId; label: string; icon: LucideIcon; group: string }

export const TABS: Tab[] = [
  { id: "home", label: "Home", icon: House, group: "Overview" },
  { id: "team", label: "Team", icon: UsersRound, group: "Overview" },
  { id: "sla", label: "SLA %age", icon: Gauge, group: "Service" },
  { id: "projects", label: "Project status", icon: FolderKanban, group: "Service" },
  { id: "apps", label: "Application status", icon: AppWindow, group: "Service" },
  { id: "stakeholders", label: "Stakeholders", icon: Handshake, group: "Service" },
  { id: "compliance", label: "Compliance", icon: ShieldCheck, group: "Governance" },
  { id: "risk", label: "Risk area", icon: ShieldAlert, group: "Governance" },
  { id: "budget", label: "IT budget vs usage", icon: Wallet, group: "Finance & assets" },
  { id: "vendors", label: "Vendor management", icon: Truck, group: "Finance & assets" },
  { id: "renewals", label: "Renewals", icon: CalendarClock, group: "Finance & assets" },
  { id: "assets", label: "Asset management", icon: HardDrive, group: "Finance & assets" },
];

export const VIEWS: Record<TabId, React.LazyExoticComponent<() => React.JSX.Element>> = {
  home: lazy(() => import("./home")),
  team: lazy(() => import("./team")),
  sla: lazy(() => import("./sla")),
  projects: lazy(() => import("./projects")),
  compliance: lazy(() => import("./compliance")),
  budget: lazy(() => import("./budget")),
  renewals: lazy(() => import("./renewals")),
  assets: lazy(() => import("./assets")),
  risk: lazy(() => import("./risk")),
  apps: lazy(() => import("./apps")),
  vendors: lazy(() => import("./vendors")),
  stakeholders: lazy(() => import("./stakeholders")),
};
