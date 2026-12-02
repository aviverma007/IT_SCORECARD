import { useMemo, useState } from "react";
import { Bars, Donut, HBars } from "@/components/ui/charts";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedAssets, seedMaintenance, type Asset, type AssetStatus, type Maintenance } from "@/data/assets";
import { LOCATIONS } from "@/data/common";
import type { Field } from "@/lib/fields";
import { date, daysTo, inr, isoIn, relDays } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api } from "@/lib/api";
import { uid } from "@/lib/utils";
import { HardDrive, Laptop, RotateCcw, ShieldCheck, Wrench, Clock, CircleCheck } from "@/lib/icons";

const STATUSES: AssetStatus[] = ["Deployed", "Ready to deploy", "Under maintenance", "To be returned", "Retired", "Lost / stolen"];
const TONE: Record<AssetStatus, Tone> = { Deployed: "ok", "Ready to deploy": "info", "Under maintenance": "warn", "To be returned": "bad", Retired: "muted", "Lost / stolen": "bad" };
const amc = (a: Asset) => !!a.amcEnd && daysTo(a.amcEnd) >= 0;
const ins = (a: Asset) => a.insured && !!a.insuranceEnd && daysTo(a.insuranceEnd) >= 0;
const warr = (a: Asset) => daysTo(a.warrantyEnd) >= 0;
const active = (a: Asset) => a.status !== "Retired" && a.status !== "Lost / stolen";
type View = "all" | "Deployed" | "Ready to deploy" | "Under maintenance" | "To be returned" | "Retired";

const fields: Field<Asset>[] = [
  { key: "assetTag", label: "Asset tag", required: true, aliases: ["Tag", "Asset Tag"] },
  { key: "name", label: "Name", aliases: ["Item Name", "Model name"] },
  { key: "category", label: "Category" },
  { key: "status", label: "Status", type: "select", options: STATUSES, render: (a) => <Pill tone={TONE[a.status]} dot>{a.status}</Pill>, aliases: ["Status Label"] },
  { key: "location", label: "Location", type: "select", options: LOCATIONS },
  { key: "assignedTo", label: "Assigned to", aliases: ["Checked Out To", "Full Name"] },
  { key: "department", label: "Department", hide: true },
  { key: "manufacturer", label: "Manufacturer", hide: true },
  { key: "model", label: "Model", hide: true },
  { key: "serial", label: "Serial", hide: true },
  { key: "purchaseDate", label: "Purchase date", type: "date", hide: true },
  { key: "cost", label: "Cost", type: "money", aliases: ["Purchase Cost"] },
  { key: "warrantyEnd", label: "Warranty till", type: "date", render: (a) => <span className={!warr(a) ? "text-faint" : daysTo(a.warrantyEnd) <= 60 ? "font-semibold text-warn" : ""}>{date(a.warrantyEnd)}</span> },
  { key: "amcVendor", label: "AMC vendor", hide: true },
  { key: "amcEnd", label: "AMC till", type: "date", render: (a) => (a.amcEnd ? <span className={amc(a) ? "" : "text-bad"}>{date(a.amcEnd)}</span> : <span className="text-faint">—</span>) },
  { key: "insured", label: "Insured", type: "bool", render: (a) => (ins(a) ? <Pill tone="ok">Yes</Pill> : a.insured ? <Pill tone="bad">Expired</Pill> : <span className="text-faint">No</span>) },
  { key: "insurancePolicy", label: "Policy no.", hide: true },
  { key: "insuranceEnd", label: "Insurance till", type: "date", hide: true },
  { key: "returnDue", label: "Return due", type: "date", hide: true },
  { key: "notes", label: "Notes", type: "textarea", hide: true },
];
const mFields: Field<Maintenance>[] = [
  { key: "type", label: "Type" }, { key: "vendor", label: "Vendor" }, { key: "start", label: "Start", type: "date" }, { key: "end", label: "Completed", type: "date" },
  { key: "status", label: "Status", render: (m) => <Pill tone={m.status === "Completed" ? "ok" : m.status === "In progress" ? "warn" : "info"}>{m.status}</Pill> }, { key: "cost", label: "Cost", type: "money" },
];

export default function AssetsView() {
  const { edit, toast } = useApp();
  const col = useCollection<Asset>("assets", seedAssets);
  const maint = useCollection<Maintenance>("maintenance", seedMaintenance);
  const [view, setView] = useState<View>("all");
  const [cat, setCat] = useState("All");
  const [loc, setLoc] = useState("All");
  const [cover, setCover] = useState("All");
  const [sel, setSel] = useState<Asset | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: Asset[] } | null>(null);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [adding, setAdding] = useState(false);
  const cats = useMemo(() => ["All", ...new Set(col.rows.map((a) => a.category))], [col.rows]);
  const base = col.rows.filter((a) => (cat === "All" || a.category === cat) && (loc === "All" || a.location === loc) &&
    (cover === "All" || (cover === "amc" ? amc(a) : cover === "ins" ? ins(a) : cover === "warr60" ? warr(a) && daysTo(a.warrantyEnd) <= 60 : !amc(a) && !warr(a) && active(a))));
  const rows = base.filter((a) => view === "all" || a.status === view);
  const live = base.filter(active);
  const st = (s: AssetStatus) => base.filter((a) => a.status === s);
  const returnLate = st("To be returned").filter((a) => daysTo(a.returnDue) < 0);
  const wExp = live.filter((a) => warr(a) && daysTo(a.warrantyEnd) <= 60);
  const counts = Object.fromEntries([["all", base.length], ...STATUSES.slice(0, 5).map((s) => [s, st(s).length])]) as Record<View, number>;

  return (
    <>
      <PageHeader title="Asset management" sub="What we own, where it is, who has it, and what's covered by AMC, warranty or insurance." sources={[{ label: "Snipe-IT / asset API", kind: "api" }, { label: "Excel upload", kind: "excel" }]}>
        <div className="no-scroll max-w-full overflow-x-auto">
          <Segmented label="Asset status" value={view} onChange={setView} counts={counts} size="sm"
            items={[{ id: "all", label: "All" }, { id: "Deployed", label: "Deployed" }, { id: "Ready to deploy", label: "In stock" }, { id: "Under maintenance", label: "Maintenance" }, { id: "To be returned", label: "To return" }, { id: "Retired", label: "Retired" }]} />
        </div>
      </PageHeader>
      <EditTools name="Assets" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add asset" onImport={col.importRows} onReset={() => { col.reset(); maint.reset(); }} idKey="assetTag"
        onSync={() => api.sync("assets").then((r) => toast(`Synced ${r.count} assets`)).catch(() => toast("Asset sync needs the API server (see backend/README)"))} />
      <FilterBar active={[cat, loc, cover].filter((x) => x !== "All").length} onClear={() => { setCat("All"); setLoc("All"); setCover("All"); }}>
        <Select label="Category" value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: c === "All" ? "All categories" : c }))} />
        <Select label="Location" value={loc} onChange={setLoc} options={[{ value: "All", label: "All locations" }, ...LOCATIONS]} />
        <Select label="Coverage" value={cover} onChange={setCover} options={[{ value: "All", label: "Any coverage" }, { value: "amc", label: "Under AMC" }, { value: "ins", label: "Insured" }, { value: "warr60", label: "Warranty ends ≤60 days" }, { value: "none", label: "No AMC or warranty" }]} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={HardDrive} label="Active assets" value={live.length} sub={`${inr(live.reduce((s, a) => s + a.cost, 0))} book cost`} onClick={() => setDrill({ title: "Active assets", rows: live })} />
        <KpiTile tone="mint" icon={Laptop} label="Deployed" value={st("Deployed").length} sub={`${st("Ready to deploy").length} in stock`} onClick={() => setDrill({ title: "Deployed", rows: st("Deployed") })} />
        <KpiTile tone="sky" icon={ShieldCheck} label="Under AMC" value={live.filter(amc).length} sub={`${live.filter(ins).length} insured`} onClick={() => setDrill({ title: "Under AMC", rows: live.filter(amc) })} />
        <KpiTile tone="lilac" icon={ShieldCheck} label="Insured" value={live.filter(ins).length} sub={`${live.filter((a) => a.insured && !ins(a)).length} policies expired`} onClick={() => setDrill({ title: "Insured", rows: live.filter((a) => a.insured) })} />
        <KpiTile tone="lemon" icon={Wrench} label="Under maintenance" value={st("Under maintenance").length} sub={`${wExp.length} warranties end ≤60d`} onClick={() => setDrill({ title: "Under maintenance", rows: st("Under maintenance") })} />
        <KpiTile tone={returnLate.length ? "alert" : "coral"} icon={RotateCcw} label="To be returned" value={st("To be returned").length} sub={`${returnLate.length} overdue`} onClick={() => setDrill({ title: "To be returned", rows: [...st("To be returned")].sort((a, b) => a.returnDue.localeCompare(b.returnDue)) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-5" title="Assets by category" sub="Active assets. Click a bar.">
          <Bars height={200} series={["Assets"]} data={Object.entries(live.reduce<Record<string, number>>((m, a) => ((m[a.category] = (m[a.category] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, values: [v] }))}
            onBar={(d) => setDrill({ title: d.label, rows: live.filter((a) => a.category === d.label) })} />
        </Panel>
        <Panel className="xl:col-span-4" title="Where they are" sub="Active assets by location">
          <HBars data={LOCATIONS.map((l) => ({ label: l, value: live.filter((a) => a.location === l).length })).filter((d) => d.value).sort((a, b) => b.value - a.value)} onRow={(l) => setDrill({ title: l, rows: live.filter((a) => a.location === l) })} />
        </Panel>
        <Panel className="xl:col-span-3" title="Coverage">
          <Donut center="Active" onSlice={(s) => setDrill({ title: s.label, rows: live.filter((a) => (s.label === "AMC" ? amc(a) : s.label === "Warranty only" ? !amc(a) && warr(a) : !amc(a) && !warr(a))) })}
            data={[{ label: "AMC", value: live.filter(amc).length }, { label: "Warranty only", value: live.filter((a) => !amc(a) && warr(a)).length }, { label: "Not covered", value: live.filter((a) => !amc(a) && !warr(a)).length, color: "#d0644f" }]} />
        </Panel>
      </div>
      <Panel title="Asset register" sub={`${rows.length} assets · click an asset for details and maintenance history`}>
        <DataTable fields={fields} rows={rows} onRow={setSel} edit={edit} onEdit={setEditing} />
      </Panel>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} assets · ${inr(drill.rows.reduce((s, a) => s + a.cost, 0))}`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(a) => { setDrill(null); setSel(a); }} dense pageSize={40} />}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? `${sel.assetTag} · ${sel.name}` : ""} sub={sel && `${sel.category} · S/N ${sel.serial}`}
        footer={edit && sel ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(sel); setSel(null); }}>Edit asset</button> : undefined}>
        {sel && (() => {
          const log = maint.rows.filter((m) => m.assetTag === sel.assetTag);
          return (
            <>
              <div className="flex flex-wrap gap-2">
                <Pill tone={TONE[sel.status]} dot>{sel.status}</Pill>
                {amc(sel) && <Pill tone="info">AMC · {sel.amcVendor}</Pill>}{ins(sel) && <Pill tone="ok">Insured</Pill>}{warr(sel) ? <Pill tone="ok"><CircleCheck size={12} /> In warranty</Pill> : <Pill>Out of warranty</Pill>}
              </div>
              <Facts items={[["Location", sel.location], ["Assigned to", sel.assignedTo || "—"], ["Department", sel.department], ["Purchased", date(sel.purchaseDate)], ["Cost", inr(sel.cost, false)],
                ["Warranty", `${date(sel.warrantyEnd)} (${relDays(daysTo(sel.warrantyEnd))})`], ["AMC till", sel.amcEnd ? date(sel.amcEnd) : "—"], ["Insurance", sel.insurancePolicy ? `${sel.insurancePolicy} · ${date(sel.insuranceEnd)}` : "—"],
                ...(sel.returnDue ? [["Return due", `${date(sel.returnDue)} (${relDays(daysTo(sel.returnDue))})`] as [string, string]] : [])]} />
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold"><Clock size={15} /> Maintenance history ({log.length})</h3>
              {log.length ? <DataTable fields={mFields} rows={log} dense search={false} /> : <p className="text-[13px] text-faint">No maintenance recorded.</p>}
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add asset" : `Edit ${editing?.assetTag}`} fields={fields}
        row={editing ?? (adding ? { id: uid("AS"), assetTag: "", name: "", category: "Laptop", manufacturer: "", model: "", serial: "", status: "Ready to deploy", location: LOCATIONS[0]!, assignedTo: "", department: "IT", purchaseDate: isoIn(0), cost: 0, warrantyEnd: isoIn(1095), amcVendor: "", amcEnd: "", insured: false, insurancePolicy: "", insuranceEnd: "", returnDue: "", notes: "" } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(a) => { col.upsert(a); setEditing(null); setAdding(false); toast("Asset saved"); }} onDelete={(id) => { col.remove(id); setEditing(null); }} />
    </>
  );
}
