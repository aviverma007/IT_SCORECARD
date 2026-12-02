import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Bars, HBars } from "@/components/ui/charts";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditDialog } from "@/components/ui/edit-dialog";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Progress, Segmented, Select } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedVendorPOs, seedVendors, type Vendor, type VendorPO } from "@/data/zalr";
import type { Field } from "@/lib/fields";
import { date, daysTo, inr, pct } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api } from "@/lib/api";
import { Clock, Package, Star, Truck, Wallet, CircleCheck } from "@/lib/icons";

interface VRow extends Vendor { poCount: number; orderValue: number; delivered: number; pending: number; openPOs: number; oldestDays: number; lastDelivery: string; rank: number }
const LONG = 90;
type View = "all" | "top" | "pending" | "long";

const poFields: Field<VendorPO>[] = [
  { key: "poNo", label: "PO no.", required: true }, { key: "poDate", label: "PO date", type: "date" }, { key: "description", label: "Description" },
  { key: "value", label: "Order value", type: "money" }, { key: "delivered", label: "Delivered", type: "money" },
  { key: "pending" as keyof VendorPO & string, label: "To deliver", readOnly: true, align: "right", render: (p) => <span className={p.value - p.delivered > 0 ? "font-semibold" : "text-faint"}>{inr(p.value - p.delivered, false)}</span> },
  { key: "age" as keyof VendorPO & string, label: "Age", readOnly: true, render: (p) => { const d = -daysTo(p.poDate); const open = p.delivered < p.value; return open ? <Pill tone={d > 180 ? "bad" : d > LONG ? "warn" : "muted"}>{d} days</Pill> : <Pill tone="ok">Delivered</Pill>; } },
  { key: "lastDelivery", label: "Last delivery", type: "date", hide: true },
  { key: "vendorId", label: "Vendor ID", hide: true },
];

export default function VendorsView() {
  const { edit, toast } = useApp();
  const vendors = useCollection<Vendor>("vendors", seedVendors);
  const pos = useCollection<VendorPO>("vendor_pos", seedVendorPOs);
  const [view, setView] = useState<View>("all");
  const [cat, setCat] = useState("All");
  const [city, setCity] = useState("All");
  const [sel, setSel] = useState<VRow | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: VRow[] } | null>(null);
  const [editingPo, setEditingPo] = useState<VendorPO | null>(null);

  const all: VRow[] = useMemo(() => {
    const rs = vendors.rows.map((v) => {
      const p = pos.rows.filter((x) => x.vendorId === v.id);
      const open = p.filter((x) => x.delivered < x.value);
      const orderValue = p.reduce((a, x) => a + x.value, 0), delivered = p.reduce((a, x) => a + x.delivered, 0);
      return { ...v, poCount: p.length, orderValue, delivered, pending: orderValue - delivered, openPOs: open.length,
        oldestDays: open.length ? Math.max(...open.map((x) => -daysTo(x.poDate))) : 0, lastDelivery: p.map((x) => x.lastDelivery).filter(Boolean).sort().at(-1) ?? "", rank: 0 };
    }).sort((a, b) => b.orderValue - a.orderValue);
    rs.forEach((r, i) => (r.rank = i + 1));
    return rs;
  }, [vendors.rows, pos.rows]);

  const fields: Field<VRow>[] = [
    { key: "vendor", label: "Vendor", render: (v) => <span className="inline-flex items-center gap-1.5">{v.rank === 1 && <Star size={14} className="fill-[#e0a030] text-[#e0a030]" />}{v.vendor}{v.rank <= 10 && <Pill tone="accent" className="px-1.5 py-0 text-[10px]">Top {v.rank}</Pill>}</span> },
    { key: "category", label: "Category" }, { key: "city", label: "City", hide: true },
    { key: "poCount", label: "POs", type: "number" }, { key: "orderValue", label: "Order value", type: "money" }, { key: "delivered", label: "Delivered", type: "money" },
    { key: "pending", label: "To be delivered", type: "money", render: (v) => <span className={v.pending > 0 ? "font-semibold" : "text-faint"}>{inr(v.pending, false)}</span> },
    { key: "deliveredPct" as keyof VRow & string, label: "% delivered", render: (v) => <span className="inline-flex w-[100px] items-center gap-2"><Progress value={(v.delivered / Math.max(1, v.orderValue)) * 100} className="flex-1" />{pct((v.delivered / Math.max(1, v.orderValue)) * 100)}</span> },
    { key: "oldestDays", label: "Oldest open PO", type: "number", render: (v) => (v.openPOs ? <Pill tone={v.oldestDays > 180 ? "bad" : v.oldestDays > LONG ? "warn" : "muted"}>{v.oldestDays} days</Pill> : <span className="text-faint">—</span>) },
  ];

  const cats = ["All", ...new Set(all.map((v) => v.category))];
  const cities = ["All", ...new Set(all.map((v) => v.city))];
  const base = all.filter((v) => (cat === "All" || v.category === cat) && (city === "All" || v.city === city));
  const rows = base.filter((v) => view === "all" || (view === "top" ? v.rank <= 10 : view === "pending" ? v.pending > 0 : v.oldestDays > LONG));
  const ov = base.reduce((a, v) => a + v.orderValue, 0), dl = base.reduce((a, v) => a + v.delivered, 0);
  const long = base.filter((v) => v.oldestDays > LONG);
  const basePos = pos.rows.filter((p) => base.some((v) => v.id === p.vendorId) && p.delivered < p.value);
  const bucket = (lo: number, hi: number) => basePos.filter((p) => { const d = -daysTo(p.poDate); return d >= lo && d <= hi; });
  const buckets = [["0–30 days", 0, 30], ["31–90 days", 31, 90], ["91–180 days", 91, 180], ["180+ days", 181, 99999]] as const;

  return (
    <>
      <PageHeader title="Vendor management" sub="Vendors from the ZALR report: order value, delivered and still-to-deliver, with ageing of open POs." sources={[{ label: "ZALR report API", kind: "api" }]}>
        <Segmented label="Show" value={view} onChange={setView} counts={{ all: base.length, top: Math.min(10, base.length), pending: base.filter((v) => v.pending > 0).length, long: long.length }}
          items={[{ id: "all", label: "All" }, { id: "top", label: "Top 10" }, { id: "pending", label: "Pending" }, { id: "long", label: `>${LONG} days` }]} />
      </PageHeader>
      <EditTools name="Vendor POs" fields={poFields} rows={pos.rows} onImport={pos.importRows} onReset={() => { pos.reset(); vendors.reset(); }} idKey="poNo"
        onSync={() => api.sync("zalr-vendors").then((r) => toast(`Synced ${r.count} POs from ZALR`)).catch(() => toast("ZALR sync needs the API server (see backend/README)"))} />
      <FilterBar active={[cat, city].filter((x) => x !== "All").length} onClear={() => { setCat("All"); setCity("All"); }}>
        <Select label="Category" value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: c === "All" ? "All categories" : c }))} />
        <Select label="City" value={city} onChange={setCity} options={cities.map((c) => ({ value: c, label: c === "All" ? "All cities" : c }))} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Wallet} label="Total order value" value={ov} format={(n) => inr(n)} sub={`${base.reduce((a, v) => a + v.poCount, 0)} POs`} onClick={() => setDrill({ title: "All vendors by order value", rows: base })} />
        <KpiTile tone="sky" icon={Truck} label="Vendors" value={base.length} sub={`${base.filter((v) => v.openPOs).length} with open POs`} onClick={() => setDrill({ title: "All vendors", rows: base })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Delivered" value={dl} format={(n) => inr(n)} sub={`${pct((dl / Math.max(1, ov)) * 100)} of order value`} onClick={() => setDrill({ title: "By delivered value", rows: [...base].sort((a, b) => b.delivered - a.delivered) })} />
        <KpiTile tone="lemon" icon={Package} label="To be delivered" value={ov - dl} format={(n) => inr(n)} sub={`${basePos.length} open POs`} onClick={() => setDrill({ title: "Pending delivery", rows: [...base].filter((v) => v.pending > 0).sort((a, b) => b.pending - a.pending) })} />
        <KpiTile tone="coral" icon={Clock} label={`Open > ${LONG} days`} value={long.length} sub={`${inr(bucket(91, 99999).reduce((a, p) => a + p.value - p.delivered, 0))} stuck`} onClick={() => setDrill({ title: `Vendors with POs open > ${LONG} days`, rows: [...long].sort((a, b) => b.oldestDays - a.oldestDays) })} />
        <KpiTile tone="lilac" icon={Star} label="Top vendor" value={(base[0]?.orderValue ?? 0)} format={(n) => inr(n)} sub={base[0]?.vendor} onClick={() => base[0] && setSel(base[0])} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title="Top 10 vendors" sub="Pale bar = order value, dark = delivered. Click for POs.">
          <HBars data={base.slice(0, 10).map((v) => ({ label: v.vendor, value: v.orderValue, secondary: v.delivered, badge: v.rank === 1 ? "★ #1" : undefined, sub: `${inr(v.pending)} to deliver · ${v.openPOs} open POs` }))}
            format={(n) => inr(n)} onRow={(n) => setSel(base.find((v) => v.vendor === n) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-5" title="Pending delivery by age" sub="Value still to be delivered on open POs">
          <Bars height={470} series={["To deliver"]} format={(n) => inr(n)} colors={["#e0a030"]}
            data={buckets.map(([l, lo, hi]) => ({ label: l, values: [bucket(lo, hi).reduce((a, p) => a + p.value - p.delivered, 0)], note: `${bucket(lo, hi).length} POs` }))}
            onBar={(d) => { const b = buckets.find((x) => x[0] === d.label)!; const ids = new Set(bucket(b[1], b[2]).map((p) => p.vendorId)); setDrill({ title: `POs open ${d.label}`, rows: base.filter((v) => ids.has(v.id)) }); }} />
        </Panel>
      </div>
      <Panel title="Vendors" sub={`${rows.length} vendors · ★ = highest order value · click a vendor for its POs`}>
        <DataTable fields={fields} rows={rows} onRow={setSel} rowClass={(v) => (v.oldestDays > 180 ? "bg-bad-soft/40" : "")} />
      </Panel>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} vendors`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(v) => { setDrill(null); setSel(v); }} dense />}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.vendor ?? ""} sub={sel && `Vendor ${sel.vendorCode} · ${sel.category} · ${sel.city} · rank #${sel.rank}`} wide>
        {sel && (() => {
          const p = pos.rows.filter((x) => x.vendorId === sel.id).sort((a, b) => a.poDate.localeCompare(b.poDate));
          return (
            <>
              <Facts items={[["Order value", inr(sel.orderValue, false)], ["Delivered", inr(sel.delivered, false)], ["To be delivered", inr(sel.pending, false)], ["POs", `${sel.poCount} (${sel.openPOs} open)`],
                ["Oldest open PO", sel.openPOs ? `${sel.oldestDays} days` : "—"], ["Last delivery", date(sel.lastDelivery)]]} />
              {sel.oldestDays > LONG && <p className="rounded-2xl bg-warn-soft p-3 text-[13px] text-warn">{p.filter((x) => x.delivered < x.value && -daysTo(x.poDate) > LONG).length} PO(s) open for more than {LONG} days. Follow up with the vendor or short-close in SAP.</p>}
              <DataTable fields={poFields} rows={p} dense search={false} edit={edit} onEdit={setEditingPo} />
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editingPo} title={`Edit PO ${editingPo?.poNo ?? ""}`} fields={poFields} row={editingPo} onClose={() => setEditingPo(null)}
        onSave={(p) => { pos.upsert(p); setEditingPo(null); toast("PO updated"); }} onDelete={(id) => { pos.remove(id); setEditingPo(null); }} />
    </>
  );
}
