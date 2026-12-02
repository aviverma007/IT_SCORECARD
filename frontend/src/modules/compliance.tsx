import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Donut, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { Notice } from "@/components/ui/notice";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Progress, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedCompliance, type CompItem, type CompStatus } from "@/data/compliance";
import type { Field } from "@/lib/fields";
import { date, daysTo, isoIn, pct, relDays } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { groupBy, uid } from "@/lib/utils";
import { Alert, Calendar, CircleCheck, ShieldCheck, ShieldAlert } from "@/lib/icons";

const STATUSES: CompStatus[] = ["Compliant", "Partially compliant", "Non-compliant", "Not assessed"];
const TONE: Record<CompStatus, Tone> = { Compliant: "ok", "Partially compliant": "warn", "Non-compliant": "bad", "Not assessed": "muted" };
const COLORS: Record<CompStatus, string> = { Compliant: "var(--accent-700)", "Partially compliant": "#e0a030", "Non-compliant": "#d0644f", "Not assessed": "#8d9a92" };
const due = (c: CompItem) => daysTo(c.nextReview);

const fields: Field<CompItem>[] = [
  { key: "id", label: "Ref", required: true },
  { key: "control", label: "Control / requirement", required: true },
  { key: "area", label: "Area", aliases: ["Heading", "Category"] },
  { key: "framework", label: "Framework / law" },
  { key: "owner", label: "Owner" },
  { key: "status", label: "Status", type: "select", options: STATUSES, render: (c) => <Pill tone={TONE[c.status]} dot>{c.status}</Pill> },
  { key: "score", label: "Score %", type: "percent", render: (c) => <span className="inline-flex w-[90px] items-center gap-2"><Progress value={c.score} className="flex-1" tone={c.score < 40 ? "bad" : c.score < 75 ? "warn" : undefined} />{c.score}%</span> },
  { key: "lastReview", label: "Last review", type: "date", hide: true },
  { key: "nextReview", label: "Next review", type: "date", render: (c) => <span className={due(c) < 0 ? "font-semibold text-bad" : due(c) <= 30 ? "font-semibold text-warn" : ""}>{date(c.nextReview)}</span> },
  { key: "evidence", label: "Evidence", hide: true },
  { key: "remarks", label: "Remarks", type: "textarea", hide: true },
];

export default function ComplianceView() {
  const { edit, toast } = useApp();
  const col = useCollection<CompItem>("compliance", seedCompliance);
  const [area, setArea] = useState("All");
  const [status, setStatus] = useState("All");
  const [fw, setFw] = useState("All");
  const [item, setItem] = useState<CompItem | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: CompItem[] } | null>(null);
  const [editing, setEditing] = useState<CompItem | null>(null);
  const [adding, setAdding] = useState(false);
  const areas = useMemo(() => ["All", ...new Set(col.rows.map((c) => c.area))], [col.rows]);
  const fws = useMemo(() => ["All", ...new Set(col.rows.map((c) => c.framework.split(" ")[0]!))], [col.rows]);
  const rows = col.rows.filter((c) => (area === "All" || c.area === area) && (status === "All" || c.status === status) && (fw === "All" || c.framework.startsWith(fw)));
  const assessed = rows.filter((c) => c.status !== "Not assessed");
  const score = assessed.length ? assessed.reduce((a, c) => a + c.score, 0) / assessed.length : 0;
  const st = (s: CompStatus) => rows.filter((c) => c.status === s);
  const dueSoon = rows.filter((c) => due(c) <= 30);
  const groups = groupBy(rows, (c) => c.area);

  return (
    <>
      <PageHeader title="Compliance" sub="Major compliances and data security controls: status, score and review dates." sources={[{ label: "Manual / Excel", kind: "manual" }, { label: "Data to be shared", kind: "pending" }]} />
      <Notice>Sample register (ISO 27001, DPDP Act 2023, CERT-In). Use Edit → Import Excel to load the real compliance list when it's ready. Headings come from the "Area" column.</Notice>
      <EditTools name="Compliance" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add control" onImport={col.importRows} onReset={col.reset} idKey="id" />
      <FilterBar active={[area, status, fw].filter((x) => x !== "All").length} onClear={() => { setArea("All"); setStatus("All"); setFw("All"); }}>
        <Select label="Area" value={area} onChange={setArea} options={areas.map((a) => ({ value: a, label: a === "All" ? "All areas" : a }))} />
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: "All", label: "All statuses" }, ...STATUSES]} />
        <Select label="Framework" value={fw} onChange={setFw} options={fws.map((a) => ({ value: a, label: a === "All" ? "All frameworks" : a }))} />
      </FilterBar>
      <KpiRow cols={5}>
        <KpiTile tone="hero" icon={ShieldCheck} label="Compliance score" value={score} format={(n) => pct(n, 1)} sub={`${assessed.length} controls assessed`} onClick={() => setDrill({ title: "All controls", rows })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Compliant" value={st("Compliant").length} sub={`of ${rows.length}`} onClick={() => setDrill({ title: "Compliant", rows: st("Compliant") })} />
        <KpiTile tone="lemon" icon={Alert} label="Partially compliant" value={st("Partially compliant").length} onClick={() => setDrill({ title: "Partially compliant", rows: st("Partially compliant") })} />
        <KpiTile tone="coral" icon={ShieldAlert} label="Gaps (non-compliant)" value={st("Non-compliant").length + st("Not assessed").length} sub={`${st("Not assessed").length} not assessed`} onClick={() => setDrill({ title: "Gaps", rows: [...st("Non-compliant"), ...st("Not assessed")] })} />
        <KpiTile tone="sky" icon={Calendar} label="Reviews due ≤30 days" value={dueSoon.length} sub={`${rows.filter((c) => due(c) < 0).length} overdue`} onClick={() => setDrill({ title: "Reviews due", rows: [...dueSoon].sort((a, b) => due(a) - due(b)) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title="Score by area" sub="Average score of assessed controls">
          <HBars max={100} format={(n) => pct(n)} tone={(v) => (v >= 80 ? "var(--accent-700)" : v >= 60 ? "#e0a030" : "#d0644f")}
            data={Object.entries(groups).map(([a, cs]) => { const x = cs.filter((c) => c.status !== "Not assessed"); return { label: a, value: x.length ? x.reduce((s, c) => s + c.score, 0) / x.length : 0, sub: `${cs.length} controls · ${cs.filter((c) => c.status === "Non-compliant").length} gaps` }; }).sort((a, b) => a.value - b.value)}
            onRow={(a) => setDrill({ title: a, rows: groups[a] ?? [] })} />
        </Panel>
        <Panel className="xl:col-span-5" title="Status mix">
          <Donut center="Controls" data={STATUSES.map((s) => ({ label: s, value: st(s).length, color: COLORS[s] })).filter((d) => d.value)} onSlice={(s) => setDrill({ title: s.label, rows: st(s.label as CompStatus) })} />
        </Panel>
      </div>
      {Object.entries(groups).map(([a, cs]) => (
        <Panel key={a} title={a} sub={`${cs.length} controls · avg ${pct(cs.reduce((s, c) => s + c.score, 0) / cs.length)}`}>
          <DataTable fields={fields} rows={cs} onRow={setItem} edit={edit} onEdit={setEditing} search={false} dense />
        </Panel>
      ))}
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} controls`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(c) => { setDrill(null); setItem(c); }} dense />}
      </Sheet>
      <Sheet open={!!item} onClose={() => setItem(null)} title={item?.control ?? ""} sub={item && `${item.id} · ${item.area} · ${item.framework}`}
        footer={edit && item ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(item); setItem(null); }}>Edit control</button> : undefined}>
        {item && (
          <>
            <div className="flex items-center gap-3"><Pill tone={TONE[item.status]} dot>{item.status}</Pill><Progress value={item.score} className="flex-1" /><b>{item.score}%</b></div>
            <Facts items={[["Owner", item.owner], ["Last review", date(item.lastReview)], ["Next review", `${date(item.nextReview)} (${relDays(due(item))})`], ["Evidence", item.evidence || "—"], ["Framework", item.framework]]} />
            {item.remarks && <p className="rounded-2xl bg-surface p-3.5 text-[13px]"><b className="block text-[12px] text-faint">Remarks</b>{item.remarks}</p>}
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add control" : "Edit control"} fields={fields}
        row={editing ?? (adding ? { id: uid("C"), area: area === "All" ? "Data security" : area, control: "", framework: "", owner: "", status: "Not assessed", score: 0, lastReview: isoIn(0), nextReview: isoIn(90), evidence: "", remarks: "" } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(c) => { col.upsert(c); setEditing(null); setAdding(false); toast("Saved"); }} onDelete={(id) => { col.remove(id); setEditing(null); }} />
    </>
  );
}
