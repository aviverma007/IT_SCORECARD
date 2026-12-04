import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { exportXlsx } from "@/components/ui/excel-import";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { PageHeader } from "@/components/ui/page";
import { Avatar, Empty, itemV, Panel, Pill, Segmented } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedApps, type AppRec } from "@/data/apps";
import { blankMember, isMember, seedTeam, STRAPS, TEAM_ROLES, TEAM_STATUS, type TeamMember } from "@/data/team";
import { hasSla, isOpen, seedTickets, slaMet, type Ticket } from "@/data/tickets";
import type { Field } from "@/lib/fields";
import { date, dateShort, num, pct, TODAY } from "@/lib/format";
import { AppLogo } from "@/lib/logos";
import { useApp, useCollection } from "@/lib/store";
import { AppWindow, Camera, Download, IdCard, Mail, Pencil, Phone, Plus, Trash, Ticket as TicketIcon, Users } from "@/lib/icons";

const fields: Field<TeamMember>[] = [
  { key: "name", label: "Name", required: true },
  { key: "title", label: "Designation" },
  { key: "role", label: "Access role", type: "select", options: [...TEAM_ROLES] },
  { key: "department", label: "Department" },
  { key: "status", label: "Status", type: "select", options: [...TEAM_STATUS], render: (m) => <Pill tone={m.status === "active" ? "ok" : m.status === "on leave" ? "warn" : "muted"} dot>{m.status}</Pill> },
  { key: "empId", label: "Employee ID" },
  { key: "email", label: "E-mail" },
  { key: "phone", label: "Phone" },
  { key: "location", label: "Location", hide: true },
  { key: "manager", label: "Reports to", hide: true },
  { key: "joined", label: "Joined", type: "date", hide: true },
  { key: "sdpName", label: "Name in ServiceDesk (if different)", hide: true },
  { key: "skills", label: "Skills (comma separated)", hide: true },
  { key: "responsibilities", label: "Responsibilities", type: "textarea", hide: true },
  { key: "bio", label: "About", type: "textarea", hide: true },
  { key: "strap", label: "Badge colour", type: "select", options: [...STRAPS], hide: true },
];
const d30 = new Date(TODAY.getTime() - 29 * 864e5).toISOString().slice(0, 10);

/** Shrinks a photo to a 256px JPEG so it can live inside the member record. */
async function photoData(f: File) {
  const img = await createImageBitmap(f);
  const s = Math.min(img.width, img.height), c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
  return c.toDataURL("image/jpeg", 0.82);
}

function Face({ m, size }: { m: TeamMember; size: number }) {
  return m.photo ? <img src={m.photo} alt="" className="flex-none rounded-full object-cover" style={{ width: size, height: size }} /> : <Avatar name={m.name || "?"} size={size} />;
}

function Barcode({ seed }: { seed: string }) {
  let h = 7; const bars: number[] = [];
  for (let i = 0; i < 38; i++) { h = (h * 31 + (seed.charCodeAt(i % Math.max(1, seed.length)) || 3) + i) % 997; bars.push(1 + (h % 3)); }
  let x = 0;
  return (
    <svg viewBox="0 0 120 22" className="h-[22px] w-full" aria-hidden="true">
      {bars.map((w, i) => { const r = i % 2 ? null : <rect key={i} x={x} y={0} width={w * 0.9} height={22} fill="currentColor" />; x += w * 1.05; return r; })}
    </svg>
  );
}

/** One badge on the rail: brush it to swing, pull it down, click to flip. */
function Badge({ m, stats, onOpen }: { m: TeamMember; stats: { apps: AppRec[]; open: number }; onOpen: () => void }) {
  const reduce = useReducedMotion();
  const rot = useMotionValue(0);
  const [flip, setFlip] = useState(false);
  const dragged = useRef(false);
  const swing = (dx: number) => {
    if (reduce) return;
    const k = Math.max(-1, Math.min(1, dx / 12));
    void animate(rot, [rot.get(), 14 * k, -8 * k, 4 * k, 0], { duration: 1.6, ease: "easeOut" });
  };
  return (
    <motion.div style={{ rotate: rot, transformOrigin: "50% 0%" }} className="relative flex w-[164px] flex-none flex-col items-center"
      onPointerEnter={(e) => swing(e.movementX || 6)}>
      <span className="block h-[70px] w-[11px] rounded-b-sm" style={{ background: `repeating-linear-gradient(180deg, ${m.strap || STRAPS[0]} 0 5px, color-mix(in srgb, ${m.strap || STRAPS[0]} 80%, #000) 5px 6px)` }} />
      <span className="-mt-1 h-4 w-4 rounded-full border-[3px] border-[#555] bg-[#2a2a2a]" />
      <motion.div drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={0.35} dragSnapToOrigin
        onDragStart={() => { dragged.current = true; }} onDragEnd={() => window.setTimeout(() => { dragged.current = false; }, 50)}
        onClick={() => { if (!dragged.current) setFlip((f) => !f); }} className="relative -mt-1 h-[214px] w-[150px] cursor-grab [perspective:900px] active:cursor-grabbing">
        <span className="absolute left-1/2 top-[-6px] z-10 h-3 w-9 -translate-x-1/2 rounded-sm bg-[#c9ccd1] shadow-inner" />
        <motion.div className="relative h-full w-full [transform-style:preserve-3d]" animate={{ rotateY: flip ? 180 : 0 }} transition={{ duration: reduce ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}>
          {/* front */}
          <div className="absolute inset-0 flex flex-col items-center overflow-hidden rounded-[12px] bg-white text-[#1c1b19] shadow-[0_14px_30px_rgba(0,0,0,.16)] [backface-visibility:hidden]">
            <span className="h-11 w-full" style={{ background: `linear-gradient(160deg, ${m.strap || STRAPS[0]}, color-mix(in srgb, ${m.strap || STRAPS[0]} 70%, #fff))` }} />
            <span className="-mt-8 rounded-full bg-white p-[3px]"><Face m={m} size={58} /></span>
            <b className="mt-1.5 w-full truncate px-2 text-center text-[13px] font-semibold">{m.name || "New member"}</b>
            {m.title && <span className="w-full truncate px-2 text-center text-[10.5px] text-[#6b6b66]">{m.title}</span>}
            <span className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.14em] text-[#9b988f]">{[m.department, m.role].filter(Boolean).join(" · ")}</span>
            <div className="mt-auto w-full px-3 pb-2.5">
              <Barcode seed={m.empId || m.id} />
              <span className="block text-center font-mono text-[7.5px] tracking-[0.2em] text-[#9b988f]">{m.empId || m.id.replace(/^TM_/, "")}</span>
            </div>
          </div>
          {/* back */}
          <div className="absolute inset-0 flex flex-col gap-1.5 overflow-hidden rounded-[12px] bg-[#1c1b19] p-3 text-left text-[11px] text-[#edebe5] shadow-[0_14px_30px_rgba(0,0,0,.2)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <b className="truncate text-[12.5px]">{m.name}</b>
            {m.email && <span className="flex items-center gap-1 truncate text-[10.5px] opacity-80"><Mail size={11} /> {m.email}</span>}
            {m.phone && <span className="flex items-center gap-1 text-[10.5px] opacity-80"><Phone size={11} /> {m.phone}</span>}
            <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.12em] opacity-60">Owns {stats.apps.length} apps · {stats.open} open tickets</span>
            <span className="flex flex-wrap gap-1">{stats.apps.slice(0, 8).map((a) => <AppLogo key={a.id} name={a.name} code={a.code} size={22} />)}</span>
            {m.skills && <span className="line-clamp-3 text-[10px] opacity-70">{m.skills}</span>}
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="mt-auto rounded-md bg-[#d9f26b] py-1 text-[11px] font-semibold text-[#1c1b19]">Full profile</button>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export default function TeamView() {
  const { edit, toast } = useApp();
  const col = useCollection<TeamMember>("team", seedTeam);
  const apps = useCollection<AppRec>("applications", seedApps);
  const tickets = useCollection<Ticket>("tickets", seedTickets);
  const [show, setShow] = useState<"active" | "all">("active");
  const [sel, setSel] = useState<TeamMember | null>(null);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: TeamMember[] } | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const photoFor = useRef<TeamMember | null>(null);

  const rows = col.rows.filter((m) => show === "all" || m.status !== "left").sort((a, b) => TEAM_ROLES.indexOf(a.role) - TEAM_ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  const stats = useMemo(() => {
    const m = new Map<string, { apps: AppRec[]; tickets: Ticket[]; open: number; sla: number; last30: number }>();
    for (const p of col.rows) {
      const t = tickets.rows.filter((x) => isMember(p, x.technician));
      const recent = t.filter((x) => x.createdAt.slice(0, 10) >= d30 && hasSla(x) && x.status === "Closed");
      m.set(p.id, { apps: apps.rows.filter((a) => isMember(p, a.owner)), tickets: t, open: t.filter(isOpen).length, last30: t.filter((x) => x.createdAt.slice(0, 10) >= d30).length, sla: recent.length ? (recent.filter(slaMet).length / recent.length) * 100 : NaN });
    }
    return m;
  }, [col.rows, apps.rows, tickets.rows]);
  const st = (m: TeamMember) => stats.get(m.id) ?? { apps: [], tickets: [], open: 0, sla: NaN, last30: 0 };
  const owned = new Set(rows.flatMap((m) => st(m).apps.map((a) => a.id)));
  const unowned = apps.rows.filter((a) => !col.rows.some((m) => isMember(m, a.owner)));
  const technicians = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of tickets.rows) if (t.technician && t.technician !== "Unassigned") n.set(t.technician, (n.get(t.technician) ?? 0) + 1);
    return [...n.entries()].filter(([name]) => !col.rows.some((m) => isMember(m, name))).sort((a, b) => b[1] - a[1]);
  }, [tickets.rows, col.rows]);

  /* Everyone who appears as a technician in the helpdesk is on the team: added automatically, name only. */
  const realTickets = tickets.source === "live" || tickets.source === "sql";
  useEffect(() => {
    if (!col.ready || !tickets.ready || !realTickets || !technicians.length) return;
    const add = technicians.map(([name], i) => blankMember({ id: `TM_${name.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`, name, department: "", strap: STRAPS[(col.rows.length + i) % STRAPS.length] }));
    col.importRows(col.source === "sample" ? [...col.rows, ...add] : add, "append"); // keep the sample member when saving for the first time
  }, [col.ready, tickets.ready, realTickets, technicians.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const [confirm, setConfirm] = useState<string | null>(null);
  const del = (id: string) => {
    const m = col.rows.find((x) => x.id === id);
    if (m && tickets.rows.some((t) => isMember(m, t.technician))) { col.upsert({ ...m, status: "left" }); toast(`${m.name} handles tickets, so they're marked as left (see "Include former")`); }
    else { col.remove(id); toast(`${m?.name ?? "Member"} removed`); }
    setEditing(null); setConfirm(null); if (sel?.id === id) setSel(null);
  };
  const save = (m: TeamMember) => { col.upsert(m); setEditing(null); if (sel?.id === m.id) setSel(m); toast(`${m.name} saved`); };

  return (
    <>
      <PageHeader title="Team" sub="Everyone in IT: who they are, what they own and what's on their plate. Click a badge to flip it."
        sources={[{ label: "Manual", kind: "manual" }, { label: "Apps & tickets: live", kind: "api" }]}>
        <Segmented label="Show" value={show} onChange={setShow} items={[{ id: "active", label: "Current team" }, { id: "all", label: "Include former" }]} />
      </PageHeader>

      {edit && (
        <div className="flex flex-wrap items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-accent-400 bg-accent-soft/60 p-2.5">
          <span className="px-1.5 text-[12.5px] font-semibold text-accent-ink">Editing team</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(blankMember({ strap: STRAPS[col.rows.length % STRAPS.length] }))}><Plus size={15} /> Add member</button>
          <span className="text-[11.5px] text-muted">Everyone who handles tickets in ServiceDesk is added automatically.</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportXlsx("Team", fields, col.rows)}><Download size={15} /> Export</button>
        </div>
      )}

      <motion.section variants={itemV} className="card relative overflow-hidden px-2 pb-6 pt-6" aria-label="Team badges">
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-faint">The team · {rows.length} {rows.length === 1 ? "person" : "people"}</p>
        <h2 className="mt-1 text-center text-[clamp(20px,2.4vw,30px)] font-medium tracking-[-0.02em]">Pick a badge to meet the people behind the apps.</h2>
        <div className="relative mt-6">
          <div className="absolute inset-x-3 top-0 z-10 h-[9px] rounded-full bg-[linear-gradient(180deg,#9aa0a6,#4b5056_60%,#2c3034)] shadow-[0_3px_6px_rgba(0,0,0,.25)]">
            <span className="absolute -left-1 -top-1.5 h-5 w-3 rounded-sm bg-[#3a3f44]" /><span className="absolute -right-1 -top-1.5 h-5 w-3 rounded-sm bg-[#3a3f44]" />
          </div>
          <div className="scroll-thin flex justify-start gap-3 overflow-x-auto px-8 pb-4 pt-[4px] [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto">
            {rows.map((m) => <Badge key={m.id} m={m} stats={st(m)} onOpen={() => setSel(m)} />)}
          </div>
        </div>
        <p className="mt-2 text-center text-[12.5px] text-muted">Brush along the rail, pull a badge down, click to flip it.</p>
      </motion.section>

      <KpiRow cols={4}>
        <KpiTile tone="hero" icon={Users} label="Team members" value={rows.length} sub={`${rows.filter((m) => m.role === "Admin" || m.role === "Lead").length} admins / leads`} onClick={() => setDrill({ title: "Team", rows })} />
        <KpiTile tone="mint" icon={AppWindow} label="Apps with an owner" value={owned.size} sub={`${unowned.length} apps without a team owner`} onClick={() => setDrill({ title: "Owners", rows: rows.filter((m) => st(m).apps.length).sort((a, b) => st(b).apps.length - st(a).apps.length) })} />
        <KpiTile tone="lemon" icon={TicketIcon} label="Open tickets on the team" value={rows.reduce((x, m) => x + st(m).open, 0)} sub="ServiceDesk Plus, by technician" onClick={() => setDrill({ title: "Open tickets by person", rows: rows.filter((m) => st(m).open).sort((a, b) => st(b).open - st(a).open) })} />
        <KpiTile tone="sky" icon={IdCard} label="Profiles complete" value={rows.filter((m) => m.email && m.title && m.phone).length} sub="name, designation, e-mail, phone" onClick={() => setDrill({ title: "Profiles missing details", rows: rows.filter((m) => !(m.email && m.title && m.phone)) })} />
      </KpiRow>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((m) => {
          const s = st(m);
          return (
            <motion.article key={m.id} variants={itemV} layout onClick={() => setSel(m)} className="card group relative flex cursor-pointer flex-col gap-3 p-4 transition-transform hover:-translate-y-0.5" onMouseLeave={() => confirm === m.id && setConfirm(null)}>
              {edit && (
                <div className="absolute right-3 top-3 z-10 flex gap-1.5 rounded-full bg-card/95 p-1 opacity-0 shadow-pop transition-opacity focus-within:opacity-100 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                  {confirm === m.id ? (
                    <>
                      <span className="self-center pl-2 text-[12px] font-semibold text-bad">Delete {m.name.split(" ")[0]}?</span>
                      <button type="button" className="btn btn-sm h-8 bg-bad text-white hover:bg-bad" onClick={() => del(m.id)}>Yes, delete</button>
                      <button type="button" className="btn btn-sm btn-ghost h-8" onClick={() => setConfirm(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn btn-sm h-8" onClick={() => setEditing(m)}><Pencil size={13} /> Edit</button>
                      <button type="button" className="btn btn-sm btn-ghost h-8 text-bad" aria-label={`Delete ${m.name}`} onClick={() => setConfirm(m.id)}><Trash size={13} /> Delete</button>
                    </>
                  )}
                </div>
              )}
              <div className="flex items-center gap-3">
                <Face m={m} size={50} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[15.5px] font-semibold">{m.name}</h3>
                  {m.title && <p className="truncate text-[12.5px] text-muted">{m.title}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone={m.role === "Admin" ? "accent" : m.role === "Lead" ? "info" : "muted"}>{m.role}</Pill>
                {m.status !== "active" && <Pill tone="warn">{m.status}</Pill>}
                {s.open > 0 && <Pill tone="warn"><TicketIcon size={11} /> {s.open} open</Pill>}
                {Number.isFinite(s.sla) && <Pill tone={s.sla >= 90 ? "ok" : "bad"}>SLA {pct(s.sla)}</Pill>}
              </div>
              <div className="mt-auto">
                <p className="mb-1.5 flex items-center gap-1.5 text-[12px] text-faint"><AppWindow size={13} /> {s.apps.length} owned</p>
                <div className="flex flex-wrap gap-1">{s.apps.slice(0, 12).map((a) => <AppLogo key={a.id} name={a.name} code={a.code} size={28} />)}{s.apps.length > 12 && <span className="grid h-7 place-items-center px-1 text-[11px] text-faint">+{s.apps.length - 12}</span>}</div>
              </div>
            </motion.article>
          );
        })}
      </div>
      {!rows.length && <Empty title="No team members yet" hint="Turn on Edit and add your team." />}

      {unowned.length > 0 && (
        <Panel title="Applications without a team owner" sub="The Owner in the app list doesn't match anyone here. Add the person, or fix the owner name.">
          <div className="flex flex-wrap gap-2">{unowned.map((a) => <span key={a.id} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-3 text-[12.5px]"><AppLogo name={a.name} code={a.code} size={22} />{a.name}<span className="text-faint">{a.owner ? `· ${a.owner}` : ""}</span></span>)}</div>
        </Panel>
      )}

      <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; const m = photoFor.current; e.target.value = "";
        if (!f || !m) return;
        try { save({ ...m, photo: await photoData(f) }); } catch { toast("Couldn't read that image"); }
      }} />

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} people`} wide>
        {drill && <DataTable rows={drill.rows} onRow={(m) => { setDrill(null); setSel(m); }} dense
          fields={[...fields.slice(0, 3), { key: "id", label: "Apps owned", align: "right", render: (m) => st(m).apps.length }, { key: "empId", label: "Open tickets", align: "right", render: (m) => st(m).open }, fields[6]!]} />}
      </Sheet>

      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""} sub={sel && [sel.title, sel.department, sel.role].filter(Boolean).join(" · ")} wide
        footer={sel && edit && (
          <>
            <button type="button" className="btn" onClick={() => { photoFor.current = sel; photoRef.current?.click(); }}><Camera size={15} /> {sel.photo ? "Change photo" : "Add photo"}</button>
            {sel.photo && <button type="button" className="btn btn-ghost" onClick={() => save({ ...sel, photo: "" })}>Remove photo</button>}
            <button type="button" className="btn btn-primary" onClick={() => { setEditing(sel); setSel(null); }}><Pencil size={14} /> Edit</button>
          </>
        )}>
        {sel && (() => {
          const s = st(sel);
          return (
            <>
              <div className="flex items-center gap-4">
                <Face m={sel} size={84} />
                <div className="grid gap-1 text-[13px]">
                  {sel.email && <a className="flex items-center gap-1.5 text-accent-ink hover:underline" href={`mailto:${sel.email}`}><Mail size={14} /> {sel.email}</a>}
                  {sel.phone && <a className="flex items-center gap-1.5 hover:underline" href={`tel:${sel.phone}`}><Phone size={14} /> {sel.phone}</a>}
                  <span className="flex flex-wrap gap-1.5"><Pill tone={sel.status === "active" ? "ok" : "warn"} dot>{sel.status}</Pill>{sel.skills.split(",").map((x) => x.trim()).filter(Boolean).map((x) => <Pill key={x}>{x}</Pill>)}</span>
                </div>
              </div>
              {sel.bio && <p className="text-[13.5px] text-muted">{sel.bio}</p>}
              <Facts items={[["Employee ID", sel.empId || "—"], ["Reports to", sel.manager || "—"], ["Location", sel.location || "—"], ["Joined", date(sel.joined)],
                ["Apps owned", String(s.apps.length)], ["Open tickets", String(s.open)], ["Tickets, 30 days", num(s.last30)], ["SLA met, 30 days", Number.isFinite(s.sla) ? pct(s.sla, 1) : "—"], ["ServiceDesk name", sel.sdpName || sel.name]]} />
              {sel.responsibilities && <section><h3 className="mb-1 text-[14px] font-semibold">Responsibilities</h3><p className="whitespace-pre-line text-[13.5px] text-muted">{sel.responsibilities}</p></section>}
              <section className="grid gap-2">
                <h3 className="text-[14px] font-semibold">Applications owned ({s.apps.length})</h3>
                {s.apps.length ? <div className="grid gap-1.5 sm:grid-cols-2">{s.apps.map((a) => <span key={a.id} className="flex items-center gap-2 rounded-xl bg-surface p-2 text-[13px]"><AppLogo name={a.name} code={a.code} size={30} /><b className="flex-1 truncate font-semibold">{a.name}</b><span className="text-[11.5px] text-faint">{a.status}</span></span>)}</div>
                  : <p className="text-[13px] text-faint">No apps list this person as owner.</p>}
              </section>
              <section className="grid gap-2">
                <h3 className="text-[14px] font-semibold">Open tickets ({s.open})</h3>
                {s.open ? <DataTable dense pageSize={10} rows={s.tickets.filter(isOpen).sort((a, b) => a.createdAt.localeCompare(b.createdAt))}
                  fields={[{ key: "id", label: "#" }, { key: "subject", label: "Subject", render: (x) => <span className="inline-block max-w-[380px] truncate align-middle">{x.subject}</span> }, { key: "priority", label: "Priority" }, { key: "createdAt", label: "Raised", render: (x) => dateShort(x.createdAt) }]}
                  onRow={(x) => x.url && window.open(x.url, "_blank", "noopener")} /> : <p className="text-[13px] text-faint">Nothing open.</p>}
              </section>
            </>
          );
        })()}
      </Sheet>

      <EditDialog open={!!editing} title={editing && col.rows.some((m) => m.id === editing.id) ? `Edit ${editing.name}` : "Add team member"} fields={fields} row={editing}
        onClose={() => setEditing(null)} onSave={(m) => save({ ...editing!, ...m })} onDelete={del} />
    </>
  );
}
