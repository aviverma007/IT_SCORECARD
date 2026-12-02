import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Bars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { CALM, Count, Empty, itemV, Panel, Pill, Progress, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { projectPct, seedProjects, type KeyPoint, type Project, type ProjectCat, type ProjectStatus } from "@/data/projects";
import type { Field } from "@/lib/fields";
import { date, daysTo, isoIn, pct, relDays } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { cn, uid } from "@/lib/utils";
import { Alert, CircleCheck, FolderKanban, Gauge as GaugeIcon, Pencil, Plus, Trash, Activity } from "@/lib/icons";

const CATS: ProjectCat[] = ["INFRA", "APPLICATION", "SECURITY", "OTHERS"];
const STATUSES: ProjectStatus[] = ["On track", "At risk", "Delayed", "Completed", "On hold"];
export const STATUS_TONE: Record<ProjectStatus, Tone> = { "On track": "ok", "At risk": "warn", Delayed: "bad", Completed: "accent", "On hold": "muted" };
const late = (p: Project) => p.status !== "Completed" && daysTo(p.targetDate) < 0;

const fields: Field<Project>[] = [
  { key: "name", label: "Project", required: true },
  { key: "category", label: "Category", type: "select", options: CATS },
  { key: "owner", label: "Owner" },
  { key: "status", label: "Status", type: "select", options: STATUSES },
  { key: "priority", label: "Priority", type: "select", options: ["High", "Medium", "Low"] },
  { key: "startDate", label: "Start date", type: "date" },
  { key: "targetDate", label: "Target date", type: "date" },
  { key: "description", label: "Description", type: "textarea" },
];

function Ring({ value, size = 64 }: { value: number; size?: number }) {
  return (
    <span className="relative grid flex-none place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
        <circle cx="22" cy="22" r="18" fill="none" strokeWidth={5} stroke="var(--surface)" />
        <motion.circle cx="22" cy="22" r="18" fill="none" strokeWidth={5} stroke="var(--accent-700)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: value / 100 }} transition={{ duration: 1.2, ease: CALM }} />
      </svg>
      <b className="text-[14px] font-semibold"><Count value={value} format={(n) => `${Math.round(n)}%`} /></b>
    </span>
  );
}

function KeyPoints({ points, edit, onChange }: { points: KeyPoint[]; edit: boolean; onChange: (k: KeyPoint[]) => void }) {
  if (!edit) {
    return (
      <ul className="grid gap-2">
        {points.map((k) => (
          <li key={k.id} className="grid gap-1">
            <span className="flex items-center gap-2 text-[12.5px]">
              <CircleCheck size={14} className={k.pct >= 100 ? "text-accent" : "text-line-2"} />
              <span className={cn("flex-1", k.pct >= 100 && "text-muted")}>{k.text}</span>
              <b className="text-[12px]">{k.pct}%</b>
            </span>
            <Progress value={k.pct} className="ml-6 h-1" />
          </li>
        ))}
        {!points.length && <li className="text-[12.5px] text-faint">No key points yet.</li>}
      </ul>
    );
  }
  return (
    <ul className="grid gap-2">
      {points.map((k, i) => (
        <li key={k.id} className="flex items-center gap-2">
          <input className="input h-9 flex-1" aria-label="Key point" value={k.text} onChange={(e) => onChange(points.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          <input className="input h-9 w-[72px]" type="number" min={0} max={100} aria-label="Percent complete" value={k.pct}
            onChange={(e) => onChange(points.map((x, j) => (j === i ? { ...x, pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } : x)))} />
          <button type="button" aria-label="Remove key point" className="btn btn-ghost h-9 w-9 p-0" onClick={() => onChange(points.filter((_, j) => j !== i))}><Trash size={14} /></button>
        </li>
      ))}
      <li><button type="button" className="btn btn-sm" onClick={() => onChange([...points, { id: uid("k"), text: "New key point", pct: 0 }])}><Plus size={14} /> Add key point</button></li>
    </ul>
  );
}

export default function ProjectsView() {
  const { edit, toast } = useApp();
  const col = useCollection<Project>("projects", seedProjects);
  const [cat, setCat] = useState<"ALL" | ProjectCat>("ALL");
  const [status, setStatus] = useState("All");
  const [owner, setOwner] = useState("All");
  const [prio, setPrio] = useState("All");
  const [open, setOpen] = useState<Project | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: Project[] } | null>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  const [adding, setAdding] = useState(false);

  const owners = useMemo(() => ["All", ...new Set(col.rows.map((p) => p.owner))], [col.rows]);
  const inCat = col.rows.filter((p) => cat === "ALL" || p.category === cat);
  const rows = inCat.filter((p) => (status === "All" || p.status === status) && (owner === "All" || p.owner === owner) && (prio === "All" || p.priority === prio));
  const avg = rows.length ? rows.reduce((a, p) => a + projectPct(p), 0) / rows.length : 0;
  const by = (s: ProjectStatus) => rows.filter((p) => p.status === s);
  const counts = Object.fromEntries([["ALL", col.rows.length], ...CATS.map((c) => [c, col.rows.filter((p) => p.category === c).length])]) as Record<"ALL" | ProjectCat, number>;
  const current = open ? col.rows.find((p) => p.id === open.id) ?? open : null;
  const save = (p: Project) => col.upsert(p);

  return (
    <>
      <PageHeader title="Project status" sub="IT projects by stream. Progress is the average of each project's key points." sources={[{ label: "Manual entry", kind: "manual" }, { label: "Excel", kind: "excel" }]}>
        <Segmented label="Project stream" value={cat} onChange={setCat} counts={counts}
          items={[{ id: "ALL", label: "All" }, ...CATS.map((c) => ({ id: c, label: c[0] + c.slice(1).toLowerCase() }))]} />
      </PageHeader>
      <EditTools name="Projects" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add project" onImport={(r, m) => col.importRows(r.map((x) => ({ ...x, keyPoints: x.keyPoints ?? [] })), m)} onReset={col.reset} />
      <FilterBar active={[status, owner, prio].filter((x) => x !== "All").length} onClear={() => { setStatus("All"); setOwner("All"); setPrio("All"); }}>
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: "All", label: "All statuses" }, ...STATUSES]} />
        <Select label="Owner" value={owner} onChange={setOwner} options={owners.map((o) => ({ value: o, label: o === "All" ? "All owners" : o }))} />
        <Select label="Priority" value={prio} onChange={setPrio} options={[{ value: "All", label: "All priorities" }, "High", "Medium", "Low"]} />
      </FilterBar>

      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={GaugeIcon} label="Avg completion" value={avg} format={(n) => pct(n)} sub={`${rows.length} projects`} onClick={() => setDrill({ title: "All projects", rows })} />
        <KpiTile tone="sky" icon={FolderKanban} label="Total projects" value={rows.length} sub={cat === "ALL" ? "all streams" : cat} onClick={() => setDrill({ title: "All projects", rows })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Completed" value={by("Completed").length} onClick={() => setDrill({ title: "Completed", rows: by("Completed") })} />
        <KpiTile tone="lilac" icon={Activity} label="On track" value={by("On track").length} onClick={() => setDrill({ title: "On track", rows: by("On track") })} />
        <KpiTile tone="lemon" icon={Alert} label="At risk / delayed" value={by("At risk").length + by("Delayed").length} sub={`${by("Delayed").length} delayed`} onClick={() => setDrill({ title: "At risk & delayed", rows: [...by("Delayed"), ...by("At risk")] })} />
        <KpiTile tone="coral" icon={Alert} label="Past target date" value={rows.filter(late).length} sub="not completed" onClick={() => setDrill({ title: "Past target date", rows: rows.filter(late) })} />
      </KpiRow>

      <Panel title="Completion by stream" sub="Average key-point completion. Click a bar to filter.">
        <Bars height={160} max={100} series={["Avg completion %"]} format={(n) => pct(n)}
          data={CATS.map((c) => { const ps = col.rows.filter((p) => p.category === c); return { label: c, values: [ps.length ? ps.reduce((a, p) => a + projectPct(p), 0) / ps.length : 0], note: `${ps.length} projects` }; })}
          onBar={(d) => setCat(d.label as ProjectCat)} />
      </Panel>

      {rows.length ? (
        <motion.section variants={itemV} className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-label="Projects">
          {rows.map((p) => (
            <motion.article key={p.id} layout whileHover={{ y: -3 }} transition={{ duration: 0.35, ease: CALM }} className="card flex cursor-pointer flex-col gap-3.5 p-[18px]" onClick={() => setOpen(p)}>
              <div className="flex items-start gap-3.5">
                <Ring value={projectPct(p)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Pill tone="muted" className="text-[10.5px]">{p.category}</Pill>
                    <Pill tone={STATUS_TONE[p.status]} dot>{p.status}</Pill>
                    {late(p) && <Pill tone="bad">Overdue {-daysTo(p.targetDate)}d</Pill>}
                  </div>
                  <h3 className="mt-1.5 text-[15.5px] font-semibold leading-snug tracking-[-0.01em]">{p.name}</h3>
                  <p className="mt-0.5 text-[12px] text-faint">{p.owner} · target {date(p.targetDate)}</p>
                </div>
                {edit && <button type="button" aria-label={`Edit ${p.name}`} className="btn h-8 w-8 flex-none p-0" onClick={(e) => { e.stopPropagation(); setEditing(p); }}><Pencil size={14} /></button>}
              </div>
              <KeyPoints points={p.keyPoints.slice(0, 5)} edit={false} onChange={() => {}} />
              {p.keyPoints.length > 5 && <p className="text-[12px] text-faint">+{p.keyPoints.length - 5} more key points</p>}
            </motion.article>
          ))}
        </motion.section>
      ) : <Empty title="No projects match" hint="Change the stream or clear filters." />}

      <Sheet open={!!current} onClose={() => setOpen(null)} title={current?.name ?? ""} sub={current && `${current.category} · ${current.owner}`}
        footer={edit && current ? <button type="button" className="btn" onClick={() => { setEditing(current); setOpen(null); }}><Pencil size={14} /> Edit details</button> : undefined}>
        {current && (
          <>
            <div className="flex items-center gap-4">
              <Ring value={projectPct(current)} size={86} />
              <div className="grid gap-1.5">
                <div className="flex flex-wrap gap-1.5"><Pill tone={STATUS_TONE[current.status]} dot>{current.status}</Pill><Pill>{current.priority} priority</Pill></div>
                <p className="text-[13px] text-muted">{current.description}</p>
              </div>
            </div>
            <Facts items={[["Start", date(current.startDate)], ["Target", date(current.targetDate)], ["Due", current.status === "Completed" ? "Done" : relDays(daysTo(current.targetDate))],
              ["Key points", `${current.keyPoints.filter((k) => k.pct >= 100).length} of ${current.keyPoints.length} done`], ["Owner", current.owner], ["Stream", current.category]]} />
            <section className="grid gap-2.5">
              <h3 className="text-[14px] font-semibold">Key points {edit && <span className="text-[12px] font-normal text-faint">(edit inline, saves automatically)</span>}</h3>
              <KeyPoints points={current.keyPoints} edit={edit} onChange={(k) => save({ ...current, keyPoints: k })} />
            </section>
          </>
        )}
      </Sheet>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} projects`}>
        {drill?.rows.map((p) => (
          <button key={p.id} type="button" onClick={() => { setDrill(null); setOpen(p); }} className="row-hover flex items-center gap-3 rounded-2xl p-3 text-left shadow-[inset_0_0_0_1px_var(--line)]">
            <Ring value={projectPct(p)} size={48} />
            <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{p.name}</b><small className="text-faint">{p.category} · {p.owner} · target {date(p.targetDate)}</small></span>
            <Pill tone={STATUS_TONE[p.status]} dot>{p.status}</Pill>
          </button>
        ))}
        {drill && !drill.rows.length && <Empty />}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add project" : "Edit project"} fields={fields}
        row={editing ?? (adding ? { id: uid("P"), name: "", category: cat === "ALL" ? "INFRA" : cat, owner: "Anirudh Verma", status: "On track", priority: "Medium", startDate: isoIn(0), targetDate: isoIn(30), description: "", keyPoints: [] } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(p) => { save({ ...p, keyPoints: p.keyPoints ?? [] }); setEditing(null); setAdding(false); toast("Project saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); toast("Project deleted"); }} />
    </>
  );
}
