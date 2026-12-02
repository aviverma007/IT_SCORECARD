import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Donut, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { Notice } from "@/components/ui/notice";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedApps, type AppRec, type AppStatus } from "@/data/apps";
import type { Field } from "@/lib/fields";
import { date, isoIn, num, pct } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { uid } from "@/lib/utils";
import { Activity, Alert, AppWindow, CircleCheck, Wrench, Users } from "@/lib/icons";

const STATUSES: AppStatus[] = ["Live", "UAT", "Development", "Maintenance", "Down", "Planned"];
const TONE: Record<AppStatus, Tone> = { Live: "ok", UAT: "info", Development: "accent", Maintenance: "warn", Down: "bad", Planned: "muted" };
const COLOR: Record<AppStatus, string> = { Live: "var(--accent-700)", UAT: "#3b6fd6", Development: "var(--accent-400)", Maintenance: "#e0a030", Down: "#d0644f", Planned: "#8d9a92" };

const fields: Field<AppRec>[] = [
  { key: "name", label: "Application", required: true },
  { key: "status", label: "Status", type: "select", options: STATUSES, render: (a) => <Pill tone={TONE[a.status]} dot>{a.status}</Pill> },
  { key: "category", label: "Type", type: "select", options: ["In-house", "ERP", "SaaS", "Third-party"] },
  { key: "department", label: "Department" },
  { key: "owner", label: "Owner" },
  { key: "stack", label: "Stack", hide: true },
  { key: "environment", label: "Environment", type: "select", options: ["Production", "UAT", "Dev"], hide: true },
  { key: "uptime", label: "Uptime % (30d)", type: "percent", render: (a) => (a.uptime ? <span className={a.uptime < 98 ? "font-semibold text-bad" : a.uptime < 99.5 ? "text-warn" : ""}>{a.uptime.toFixed(2)}%</span> : "—") },
  { key: "users", label: "Active users", type: "number" },
  { key: "openIssues", label: "Open issues", type: "number" },
  { key: "version", label: "Version" },
  { key: "lastRelease", label: "Last release", type: "date" },
  { key: "url", label: "URL", hide: true },
  { key: "notes", label: "Notes", type: "textarea", hide: true },
];

export default function AppsView() {
  const { edit, toast } = useApp();
  const col = useCollection<AppRec>("apps", seedApps);
  const [type, setType] = useState<"All" | "In-house" | "Vendor">("All");
  const [status, setStatus] = useState("All");
  const [dept, setDept] = useState("All");
  const [item, setItem] = useState<AppRec | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: AppRec[] } | null>(null);
  const [editing, setEditing] = useState<AppRec | null>(null);
  const [adding, setAdding] = useState(false);
  const depts = useMemo(() => ["All", ...new Set(col.rows.map((a) => a.department))], [col.rows]);
  const rows = col.rows.filter((a) => (type === "All" || (type === "In-house" ? a.category === "In-house" : a.category !== "In-house")) && (status === "All" || a.status === status) && (dept === "All" || a.department === dept));
  const st = (s: AppStatus) => rows.filter((a) => a.status === s);
  const prod = rows.filter((a) => a.uptime > 0);
  const avgUp = prod.length ? prod.reduce((s, a) => s + a.uptime, 0) / prod.length : 0;

  return (
    <>
      <PageHeader title="Application status" sub="Every business application: health, uptime, users and release status." sources={[{ label: "Manual entry", kind: "manual" }, { label: "Data to be shared", kind: "pending" }]}>
        <Segmented label="Type" value={type} onChange={setType} items={[{ id: "All", label: "All" }, { id: "In-house", label: "In-house" }, { id: "Vendor", label: "ERP / SaaS / vendor" }]} />
      </PageHeader>
      {st("Down").length > 0 && <Notice tone="bad">{st("Down").map((a) => a.name).join(", ")} {st("Down").length > 1 ? "are" : "is"} down. {st("Down")[0]!.notes}</Notice>}
      <EditTools name="Applications" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add application" onImport={col.importRows} onReset={col.reset} />
      <FilterBar active={[status, dept].filter((x) => x !== "All").length} onClear={() => { setStatus("All"); setDept("All"); }}>
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: "All", label: "All statuses" }, ...STATUSES]} />
        <Select label="Department" value={dept} onChange={setDept} options={depts.map((d) => ({ value: d, label: d === "All" ? "All departments" : d }))} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={AppWindow} label="Applications" value={rows.length} sub={`${rows.filter((a) => a.category === "In-house").length} in-house`} onClick={() => setDrill({ title: "All applications", rows })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Live" value={st("Live").length} onClick={() => setDrill({ title: "Live", rows: st("Live") })} />
        <KpiTile tone="sky" icon={Activity} label="In UAT / dev" value={st("UAT").length + st("Development").length} onClick={() => setDrill({ title: "UAT & development", rows: [...st("UAT"), ...st("Development")] })} />
        <KpiTile tone={st("Down").length ? "alert" : "coral"} icon={Alert} label="Down / maintenance" value={st("Down").length + st("Maintenance").length} onClick={() => setDrill({ title: "Down & maintenance", rows: [...st("Down"), ...st("Maintenance")] })} />
        <KpiTile tone="lemon" icon={Activity} label="Avg uptime (30d)" value={avgUp} format={(n) => pct(n, 2)} sub="production apps" onClick={() => setDrill({ title: "Uptime, lowest first", rows: [...prod].sort((a, b) => a.uptime - b.uptime) })} />
        <KpiTile tone="lilac" icon={Users} label="Active users" value={rows.reduce((s, a) => s + a.users, 0)} sub={`${rows.reduce((s, a) => s + a.openIssues, 0)} open issues`} onClick={() => setDrill({ title: "By users", rows: [...rows].sort((a, b) => b.users - a.users) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="Status mix">
          <Donut center="Apps" data={STATUSES.map((s) => ({ label: s, value: st(s).length, color: COLOR[s] })).filter((d) => d.value)} onSlice={(s) => setDrill({ title: s.label, rows: st(s.label as AppStatus) })} />
        </Panel>
        <Panel className="xl:col-span-8" title="Uptime, last 30 days" sub="Lowest first. Below 99.5% is flagged.">
          <HBars data={[...prod].sort((a, b) => a.uptime - b.uptime).slice(0, 8).map((a) => ({ label: a.name, value: a.uptime, sub: `${a.status} · ${a.openIssues} open issues` }))} format={(n) => `${n.toFixed(2)}%`} max={100}
            tone={(v) => (v < 98 ? "#d0644f" : v < 99.5 ? "#e0a030" : "var(--accent-700)")} onRow={(n) => setItem(rows.find((a) => a.name === n) ?? null)} />
        </Panel>
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Applications">
        {rows.map((a) => (
          <button key={a.id} type="button" onClick={() => setItem(a)} className="card flex flex-col gap-2 p-4 text-left transition-transform hover:-translate-y-0.5">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[a.status] }} /><b className="truncate font-semibold">{a.name}</b><span className="ml-auto text-[11.5px] text-faint">{a.category}</span></span>
            <span className="text-[12px] text-muted">{a.department} · {a.stack}</span>
            <span className="mt-auto flex items-center gap-2 text-[12px]"><Pill tone={TONE[a.status]}>{a.status}</Pill>{a.uptime ? <span className="text-faint">{a.uptime.toFixed(1)}% up</span> : null}<span className="ml-auto text-faint">v{a.version}</span></span>
          </button>
        ))}
      </section>
      <Panel title="Application register"><DataTable fields={fields} rows={rows} onRow={setItem} edit={edit} onEdit={setEditing} /></Panel>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} applications`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(a) => { setDrill(null); setItem(a); }} dense />}
      </Sheet>
      <Sheet open={!!item} onClose={() => setItem(null)} title={item?.name ?? ""} sub={item && `${item.category} · ${item.department}`}
        footer={edit && item ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(item); setItem(null); }}>Edit application</button> : undefined}>
        {item && (
          <>
            <div className="flex gap-2"><Pill tone={TONE[item.status]} dot>{item.status}</Pill><Pill>{item.environment}</Pill></div>
            <Facts items={[["Uptime (30d)", item.uptime ? `${item.uptime}%` : "—"], ["Active users", num(item.users)], ["Open issues", String(item.openIssues)], ["Version", item.version], ["Last release", date(item.lastRelease)], ["Owner", item.owner], ["Stack", item.stack]]} />
            {item.notes && <p className="flex items-start gap-2 rounded-2xl bg-surface p-3.5 text-[13px]"><Wrench size={15} className="mt-0.5 text-faint" />{item.notes}</p>}
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add application" : "Edit application"} fields={fields}
        row={editing ?? (adding ? { id: uid("A"), name: "", category: "In-house", owner: "Anirudh Verma", department: "", stack: "", environment: "Dev", status: "Planned", uptime: 0, users: 0, version: "0.1.0", lastRelease: isoIn(0), openIssues: 0, url: "", notes: "" } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(a) => { col.upsert(a); setEditing(null); setAdding(false); toast("Application saved"); }} onDelete={(id) => { col.remove(id); setEditing(null); }} />
    </>
  );
}
