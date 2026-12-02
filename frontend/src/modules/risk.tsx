import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { HBars, RiskMatrix } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { RISK_HEADS, riskLevel, riskScore, seedRisks, type Risk, type RiskStatus } from "@/data/risks";
import type { Field } from "@/lib/fields";
import { date, daysTo, isoIn, relDays } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { groupBy, uid } from "@/lib/utils";
import { Alert, CircleCheck, ShieldAlert, Activity, Clock } from "@/lib/icons";

const STATUSES: RiskStatus[] = ["Open", "Mitigating", "Accepted", "Closed"];
const LVL_TONE: Record<string, Tone> = { Critical: "bad", High: "warn", Medium: "info", Low: "ok" };
const ST_TONE: Record<RiskStatus, Tone> = { Open: "bad", Mitigating: "warn", Accepted: "muted", Closed: "ok" };
const live = (r: Risk) => r.status !== "Closed";
const overdue = (r: Risk) => live(r) && r.status !== "Accepted" && daysTo(r.targetDate) < 0;

const fields: Field<Risk>[] = [
  { key: "id", label: "Risk ID", required: true },
  { key: "title", label: "Risk", required: true },
  { key: "head", label: "Heading", type: "select", options: RISK_HEADS, aliases: ["Area", "Category"] },
  { key: "likelihood", label: "Likelihood (1-5)", type: "number", align: "right" },
  { key: "impact", label: "Impact (1-5)", type: "number", align: "right" },
  { key: "score" as keyof Risk & string, label: "Score", readOnly: true, render: (r) => { const s = riskScore(r); return <Pill tone={LVL_TONE[riskLevel(s)]}>{s} · {riskLevel(s)}</Pill>; } },
  { key: "status", label: "Status", type: "select", options: STATUSES, render: (r) => <Pill tone={ST_TONE[r.status]} dot>{r.status}</Pill> },
  { key: "owner", label: "Owner" },
  { key: "targetDate", label: "Target date", type: "date", render: (r) => <span className={overdue(r) ? "font-semibold text-bad" : ""}>{date(r.targetDate)}</span> },
  { key: "raisedOn", label: "Raised on", type: "date", hide: true },
  { key: "description", label: "Description", type: "textarea", hide: true },
  { key: "mitigation", label: "Mitigation plan", type: "textarea", hide: true },
];

export default function RiskView() {
  const { edit, toast } = useApp();
  const col = useCollection<Risk>("risks", seedRisks);
  const [view, setView] = useState<"live" | "all">("live");
  const [head, setHead] = useState("All");
  const [owner, setOwner] = useState("All");
  const [cell, setCell] = useState<[number, number] | null>(null);
  const [item, setItem] = useState<Risk | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: Risk[] } | null>(null);
  const [editing, setEditing] = useState<Risk | null>(null);
  const [adding, setAdding] = useState(false);
  const heads = useMemo(() => ["All", ...new Set([...RISK_HEADS, ...col.rows.map((r) => r.head)])], [col.rows]);
  const owners = useMemo(() => ["All", ...new Set(col.rows.map((r) => r.owner))], [col.rows]);
  const rows = col.rows.filter((r) => (view === "all" || live(r)) && (head === "All" || r.head === head) && (owner === "All" || r.owner === owner))
    .sort((a, b) => riskScore(b) - riskScore(a));
  const lv = (l: string) => rows.filter((r) => live(r) && riskLevel(riskScore(r)) === l);
  const counts = [1, 2, 3, 4, 5].map((l) => [1, 2, 3, 4, 5].map((i) => rows.filter((r) => live(r) && r.likelihood === l && r.impact === i).length));
  const groups = groupBy(rows, (r) => r.head);

  return (
    <>
      <PageHeader title="Risk area" sub="IT risk register under headings, scored by likelihood × impact, with mitigation and owners." sources={[{ label: "Manual entry", kind: "manual" }, { label: "Excel upload", kind: "excel" }]}>
        <Segmented label="Show" value={view} onChange={setView} items={[{ id: "live", label: "Active risks" }, { id: "all", label: "Include closed" }]} />
      </PageHeader>
      <EditTools name="Risks" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add risk" onImport={col.importRows} onReset={col.reset} idKey="id" />
      <FilterBar active={[head, owner].filter((x) => x !== "All").length + (cell ? 1 : 0)} onClear={() => { setHead("All"); setOwner("All"); setCell(null); }}>
        <Select label="Heading" value={head} onChange={setHead} options={heads.map((h) => ({ value: h, label: h === "All" ? "All headings" : h }))} />
        <Select label="Owner" value={owner} onChange={setOwner} options={owners.map((h) => ({ value: h, label: h === "All" ? "All owners" : h }))} />
      </FilterBar>
      <KpiRow cols={5}>
        <KpiTile tone="hero" icon={ShieldAlert} label="Active risks" value={rows.filter(live).length} sub={`${col.rows.filter((r) => r.status === "Closed").length} closed overall`} onClick={() => setDrill({ title: "Active risks", rows: rows.filter(live) })} />
        <KpiTile tone="alert" icon={Alert} label="Critical (≥15)" value={lv("Critical").length} onClick={() => setDrill({ title: "Critical risks", rows: lv("Critical") })} />
        <KpiTile tone="lemon" icon={Alert} label="High (10–14)" value={lv("High").length} onClick={() => setDrill({ title: "High risks", rows: lv("High") })} />
        <KpiTile tone="sky" icon={Activity} label="Being mitigated" value={rows.filter((r) => r.status === "Mitigating").length} onClick={() => setDrill({ title: "Mitigating", rows: rows.filter((r) => r.status === "Mitigating") })} />
        <KpiTile tone="coral" icon={Clock} label="Mitigation overdue" value={rows.filter(overdue).length} onClick={() => setDrill({ title: "Mitigation overdue", rows: rows.filter(overdue) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-5" title="Heat map" sub="Active risks. Click a cell to drill down.">
          <RiskMatrix counts={counts} selected={cell} onCell={(l, i) => { setCell([l, i]); setDrill({ title: `Likelihood ${l} × impact ${i}`, rows: rows.filter((r) => live(r) && r.likelihood === l && r.impact === i) }); }} />
        </Panel>
        <Panel className="xl:col-span-7" title="Exposure by heading" sub="Sum of risk scores of active risks">
          <HBars format={(n) => String(Math.round(n))} tone={(v) => (v >= 40 ? "#d0644f" : v >= 20 ? "#e0a030" : "var(--accent-700)")}
            data={Object.entries(groups).map(([h, rs]) => ({ label: h, value: rs.filter(live).reduce((a, r) => a + riskScore(r), 0), sub: `${rs.filter(live).length} active · ${rs.filter((r) => live(r) && riskScore(r) >= 15).length} critical` })).sort((a, b) => b.value - a.value)}
            onRow={(h) => setDrill({ title: h, rows: groups[h] ?? [] })} />
        </Panel>
      </div>
      {Object.entries(groups).map(([h, rs]) => (
        <Panel key={h} title={h} sub={`${rs.length} risks · highest ${Math.max(...rs.map(riskScore))}`}>
          <ul className="grid gap-2.5 md:grid-cols-2">
            {rs.map((r) => {
              const s = riskScore(r);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setItem(r)} className="row-hover flex w-full items-start gap-3 rounded-2xl p-3.5 text-left shadow-[inset_0_0_0_1px_var(--line)]">
                    <span className="grid h-11 w-11 flex-none place-items-center rounded-xl text-[15px] font-bold text-white" style={{ background: s >= 15 ? "var(--bad)" : s >= 10 ? "#e0a030" : s >= 5 ? "var(--accent-400)" : "var(--accent-700)" }}>{s}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block font-semibold leading-snug">{r.title}</b>
                      <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-muted">{r.mitigation}</span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5"><Pill tone={ST_TONE[r.status]} dot>{r.status}</Pill><Pill>{r.owner}</Pill>{overdue(r) && <Pill tone="bad">Overdue</Pill>}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} risks`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(r) => { setDrill(null); setItem(r); }} dense />}
      </Sheet>
      <Sheet open={!!item} onClose={() => setItem(null)} title={item?.title ?? ""} sub={item && `${item.id} · ${item.head}`}
        footer={edit && item ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(item); setItem(null); }}>Edit risk</button> : undefined}>
        {item && (
          <>
            <div className="flex flex-wrap gap-2"><Pill tone={LVL_TONE[riskLevel(riskScore(item))]}>Score {riskScore(item)} · {riskLevel(riskScore(item))}</Pill><Pill tone={ST_TONE[item.status]} dot>{item.status}</Pill></div>
            <Facts items={[["Likelihood", `${item.likelihood} / 5`], ["Impact", `${item.impact} / 5`], ["Owner", item.owner], ["Raised", date(item.raisedOn)], ["Target", `${date(item.targetDate)} (${relDays(daysTo(item.targetDate))})`]]} />
            <section className="rounded-2xl bg-surface p-3.5 text-[13px]"><b className="block text-[12px] text-faint">Description</b>{item.description}</section>
            <section className="rounded-2xl bg-accent-soft p-3.5 text-[13px]"><b className="block text-[12px] text-accent-ink">Mitigation plan</b>{item.mitigation}</section>
            {item.status === "Closed" && <p className="flex items-center gap-1.5 text-[13px] text-ok"><CircleCheck size={15} /> Closed</p>}
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add risk" : "Edit risk"} fields={fields}
        row={editing ?? (adding ? { id: uid("R"), head: head === "All" ? RISK_HEADS[0]! : head, title: "", description: "", likelihood: 3, impact: 3, owner: "", mitigation: "", status: "Open", raisedOn: isoIn(0), targetDate: isoIn(30) } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(r) => { col.upsert({ ...r, likelihood: Math.min(5, Math.max(1, r.likelihood)), impact: Math.min(5, Math.max(1, r.impact)) }); setEditing(null); setAdding(false); toast("Risk saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); }} />
    </>
  );
}
