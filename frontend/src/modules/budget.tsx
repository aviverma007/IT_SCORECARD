import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Bars, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Progress, Segmented, Select } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { FY_LABEL, FY_MONTHS, FY_NOW, seedBudget, seedTxns, type BudgetLine, type Txn } from "@/data/zalr";
import type { Field } from "@/lib/fields";
import { date, inr, pct } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api } from "@/lib/api";
import { Alert, Package, Wallet, Activity, Layers } from "@/lib/icons";

type Range = "ytd" | "q1" | "q2" | "q3" | "q4" | "full";
const RANGES: { value: Range; label: string; m: [number, number] }[] = [
  { value: "ytd", label: "FY to date", m: [0, FY_NOW] }, { value: "q1", label: "Q1 (Apr–Jun)", m: [0, 2] }, { value: "q2", label: "Q2 (Jul–Sep)", m: [3, 5] },
  { value: "q3", label: "Q3 (Oct–Dec)", m: [6, 8] }, { value: "q4", label: "Q4 (Jan–Mar)", m: [9, 11] }, { value: "full", label: "Full year", m: [0, 11] },
];
const short = (c: string) => c.split(/[ –(]/)[0]!;

const fields: Field<BudgetLine>[] = [
  { key: "category", label: "Budget head", required: true, aliases: ["Category", "Head"] },
  { key: "glCode", label: "GL code", aliases: ["GL"] },
  { key: "costCenter", label: "Cost centre", hide: true },
  { key: "owner", label: "Owner" },
  { key: "budget", label: "Annual budget", type: "money" },
  { key: "actual", label: "Actual (invoiced)", type: "money", aliases: ["Actual", "Utilised"] },
  { key: "committed", label: "Committed (open PO)", type: "money", aliases: ["Committed"] },
  { key: "balance" as keyof BudgetLine & string, label: "Balance", readOnly: true, align: "right", render: (b) => <span className={b.budget - b.actual - b.committed < 0 ? "font-semibold text-bad" : ""}>{inr(b.budget - b.actual - b.committed, false)}</span> },
  { key: "util" as keyof BudgetLine & string, label: "Utilised", readOnly: true, render: (b) => { const u = (b.actual / b.budget) * 100; return <span className="inline-flex w-[110px] items-center gap-2"><Progress value={u} className="flex-1" tone={u > 100 ? "bad" : u > (FY_NOW + 1) / 12 * 100 + 10 ? "warn" : undefined} />{pct(u)}</span>; } },
];
const txnFields: Field<Txn>[] = [
  { key: "poNo", label: "PO no." }, { key: "date", label: "Date", type: "date" }, { key: "vendor", label: "Vendor" }, { key: "description", label: "Description" },
  { key: "type", label: "Type", render: (t) => <Pill tone={t.type === "PO" ? "warn" : "ok"}>{t.type === "PO" ? "Open PO" : "Invoice"}</Pill> }, { key: "amount", label: "Amount", type: "money" },
];

export default function BudgetView() {
  const { edit, toast } = useApp();
  const col = useCollection<BudgetLine>("budget", seedBudget);
  const txns = useCollection<Txn>("budget_txn", seedTxns);
  const [range, setRange] = useState<Range>("ytd");
  const [cat, setCat] = useState("All");
  const [owner, setOwner] = useState("All");
  const [mode, setMode] = useState<"actual" | "both">("both");
  const [line, setLine] = useState<BudgetLine | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: BudgetLine[] } | null>(null);
  const [editing, setEditing] = useState<BudgetLine | null>(null);
  const owners = useMemo(() => ["All", ...new Set(col.rows.map((b) => b.owner))], [col.rows]);
  const [m0, m1] = RANGES.find((r) => r.value === range)!.m;
  const span = m1 - m0 + 1;
  const rows = col.rows.filter((b) => (cat === "All" || b.category === cat) && (owner === "All" || b.owner === owner));
  const spentIn = (b: BudgetLine) => (b.monthly ?? []).slice(m0, m1 + 1).reduce((a, x) => a + x, 0) || (range === "ytd" || range === "full" ? b.actual : 0);
  const budgetIn = (b: BudgetLine) => (b.budget * span) / 12;
  const totBudget = rows.reduce((a, b) => a + b.budget, 0);
  const totBudgetIn = rows.reduce((a, b) => a + budgetIn(b), 0);
  const spent = rows.reduce((a, b) => a + spentIn(b), 0);
  const committed = rows.reduce((a, b) => a + b.committed, 0);
  const used = spent + (mode === "both" ? committed : 0);
  const over = rows.filter((b) => spentIn(b) + (mode === "both" ? b.committed : 0) > budgetIn(b));
  const totalActual = rows.reduce((a, b) => a + b.actual, 0);

  return (
    <>
      <PageHeader title="IT budget vs usage" sub={`${FY_LABEL} IT budget against invoiced spend and open POs, by budget head.`} sources={[{ label: "ZALR report API", kind: "api" }, { label: "Budget: manual", kind: "manual" }]}>
        <Segmented label="Usage includes" value={mode} onChange={setMode} items={[{ id: "actual", label: "Actual only" }, { id: "both", label: "Actual + committed" }]} />
      </PageHeader>
      <EditTools name="Budget" fields={fields} rows={col.rows} onImport={(r, m) => col.importRows(r.map((x) => ({ ...x, monthly: x.monthly ?? [] })), m)} onReset={() => { col.reset(); txns.reset(); }}
        onSync={() => api.sync("zalr-budget").then((r) => toast(`Synced ${r.count} lines from ZALR`)).catch(() => toast("ZALR sync needs the API server (see backend/README)"))} />
      <FilterBar active={[cat, owner].filter((x) => x !== "All").length + (range !== "ytd" ? 1 : 0)} onClear={() => { setCat("All"); setOwner("All"); setRange("ytd"); }}>
        <Select label="Period" value={range} onChange={(v) => setRange(v as Range)} options={RANGES} />
        <Select label="Budget head" value={cat} onChange={setCat} options={[{ value: "All", label: "All budget heads" }, ...col.rows.map((b) => b.category)]} />
        <Select label="Owner" value={owner} onChange={setOwner} options={owners.map((o) => ({ value: o, label: o === "All" ? "All owners" : o }))} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Wallet} label="Annual budget" value={totBudget} format={(n) => inr(n)} sub={`${inr(totBudgetIn)} for this period`} onClick={() => setDrill({ title: "All budget heads", rows })} />
        <KpiTile tone="mint" icon={Activity} label="Actual spend" value={spent} format={(n) => inr(n)} sub={`${pct((spent / totBudgetIn) * 100)} of period budget`} onClick={() => setDrill({ title: "By actual spend", rows: [...rows].sort((a, b) => spentIn(b) - spentIn(a)) })} />
        <KpiTile tone="lemon" icon={Package} label="Committed (open PO)" value={committed} format={(n) => inr(n)} sub="not yet invoiced" onClick={() => setDrill({ title: "By committed", rows: [...rows].sort((a, b) => b.committed - a.committed) })} />
        <KpiTile tone="sky" icon={Layers} label="Available balance" value={totBudget - totalActual - committed} format={(n) => inr(n)} sub="annual, after POs" onClick={() => setDrill({ title: "Lowest balance first", rows: [...rows].sort((a, b) => (a.budget - a.actual - a.committed) - (b.budget - b.actual - b.committed)) })} />
        <KpiTile tone="lilac" icon={Activity} label="Utilisation" value={(used / Math.max(1, totBudgetIn)) * 100} format={(n) => pct(n, 1)} sub={mode === "both" ? "incl. committed" : "actual only"} onClick={() => setDrill({ title: "All budget heads", rows })} />
        <KpiTile tone={over.length ? "alert" : "coral"} icon={Alert} label="Heads over budget" value={over.length} sub="for the period" onClick={() => setDrill({ title: "Over budget for the period", rows: over })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title="Budget vs usage by head" sub={`${RANGES.find((r) => r.value === range)!.label} · click a head for its POs and invoices`}>
          <Bars height={330} series={mode === "both" ? ["Budget", "Actual", "Committed"] : ["Budget", "Actual"]} format={(n) => inr(n)} colors={["var(--line-2)", "var(--accent-700)", "#e0a030"]}
            data={rows.map((b) => ({ label: short(b.category), values: mode === "both" ? [budgetIn(b), spentIn(b), b.committed] : [budgetIn(b), spentIn(b)], note: b.category }))}
            onBar={(d) => setLine(rows.find((b) => short(b.category) === d.label) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-4" title="Utilisation by head" sub="Against period budget">
          <HBars data={rows.map((b) => ({ label: b.category, value: ((spentIn(b) + (mode === "both" ? b.committed : 0)) / budgetIn(b)) * 100 })).sort((a, b) => b.value - a.value)}
            format={(n) => pct(n)} max={Math.max(120, ...rows.map((b) => ((spentIn(b) + b.committed) / budgetIn(b)) * 100))} tone={(v) => (v > 100 ? "#d0644f" : v > 90 ? "#e0a030" : "var(--accent-700)")}
            onRow={(c) => setLine(rows.find((b) => b.category === c) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-12" title="Monthly burn" sub="Invoiced spend per month vs monthly budget">
          <Bars height={180} series={["Monthly budget", "Actual"]} format={(n) => inr(n)} colors={["var(--line-2)", "var(--accent-700)"]}
            data={FY_MONTHS.map((m, i) => ({ label: m, values: [totBudget / 12, rows.reduce((a, b) => a + (b.monthly?.[i] ?? 0), 0)] }))} />
        </Panel>
      </div>
      <Panel title="Budget heads" sub={`${rows.length} heads · cost centre IT-HO`}><DataTable fields={fields} rows={rows} onRow={setLine} edit={edit} onEdit={setEditing} search={false} /></Panel>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} wide>{drill && <DataTable fields={fields} rows={drill.rows} onRow={(b) => { setDrill(null); setLine(b); }} dense search={false} />}</Sheet>
      <Sheet open={!!line} onClose={() => setLine(null)} title={line?.category ?? ""} sub={line && `GL ${line.glCode} · ${line.owner}`} wide
        footer={edit && line ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(line); setLine(null); }}>Edit budget</button> : undefined}>
        {line && (() => {
          const t = txns.rows.filter((x) => x.category === line.category).sort((a, b) => b.date.localeCompare(a.date));
          return (
            <>
              <Facts items={[["Annual budget", inr(line.budget, false)], ["Actual", inr(line.actual, false)], ["Committed", inr(line.committed, false)], ["Balance", inr(line.budget - line.actual - line.committed, false)],
                ["Utilised", pct((line.actual / line.budget) * 100, 1)], ["Expected by now", pct(((FY_NOW + 1) / 12) * 100)]]} />
              <Bars height={150} series={["Actual"]} format={(n) => inr(n)} data={FY_MONTHS.map((m, i) => ({ label: m, values: [line.monthly?.[i] ?? 0] }))} />
              <h3 className="text-[14px] font-semibold">POs and invoices ({t.length})</h3>
              <DataTable fields={txnFields} rows={t} dense search={false} />
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editing} title="Edit budget head" fields={fields} row={editing} onClose={() => setEditing(null)}
        onSave={(b) => { col.upsert({ ...b, monthly: editing?.monthly ?? [] }); setEditing(null); toast("Budget saved"); }} onDelete={(id) => { col.remove(id); setEditing(null); }} />
      <p className="text-[12px] text-faint">Last ZALR sync: {date(new Date().toISOString())}. Actuals and POs refresh from SAP via the ZALR report; budgets are entered here.</p>
    </>
  );
}
