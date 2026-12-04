/** The IT team. Edited in the Team tab; saved on the server (or SQL) like every other tab. */
export const TEAM_ROLES = ["Admin", "Lead", "Member", "Intern"] as const;
export const TEAM_STATUS = ["active", "on leave", "left"] as const;
export const STRAPS = ["#f2a93b", "#2f7d57", "#3b6fd6", "#d0644f", "#8a5cd6", "#1c1b19"] as const;

export interface TeamMember {
  id: string;
  name: string;
  title: string;
  department: string;
  role: (typeof TEAM_ROLES)[number];
  status: (typeof TEAM_STATUS)[number];
  empId: string;
  email: string;
  phone: string;
  location: string;
  manager: string;
  joined: string;
  /** Name as it appears as technician in ServiceDesk Plus (if different). */
  sdpName: string;
  skills: string;
  responsibilities: string;
  bio: string;
  /** Small JPEG data URL, set from the photo button. */
  photo: string;
  strap: string;
}

export const blankMember = (over: Partial<TeamMember> = {}): TeamMember => ({
  id: `TM_${Date.now().toString(36).toUpperCase()}`, name: "", title: "", department: "IT", role: "Member", status: "active", empId: "", email: "", phone: "",
  location: "", manager: "", joined: "", sdpName: "", skills: "", responsibilities: "", bio: "", photo: "", strap: STRAPS[0], ...over,
});

/** Sample shown until the team is saved: replace it from Edit → Add member, or pull technicians from ServiceDesk. */
export function seedTeam(): TeamMember[] {
  return [
    blankMember({ id: "TM_ANIRUDH", name: "Anirudh Verma", title: "IT Developer", role: "Admin", skills: "React, Node, SQL Server, SAP SD", responsibilities: "In-house applications, IT Scorecard, IT Manager", strap: STRAPS[0] }),
  ];
}

const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** True when an app owner / ticket technician field refers to this member. */
export const isMember = (m: TeamMember, who: string | undefined) => {
  if (!who) return false;
  const w = n(who);
  return !!w && [m.name, m.sdpName].filter(Boolean).some((x) => n(x) === w || who.toLowerCase().split(/[,/&]+/).some((p) => n(p) === n(x)));
};
