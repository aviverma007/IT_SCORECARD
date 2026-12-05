import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Bars, HBars } from "@/components/ui/charts";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditDialog } from "@/components/ui/edit-dialog";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Progress, Segmented, Select } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedTxns, seedVendorPOs, seedVendors, type Txn, type Vendor, type VendorPO } from "@/data/zalr";
import { exportXlsx } from "@/components/ui/excel-import";
import type { Field } from "@/lib/fields";
import { date, daysTo, inr, pct } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api, type ZalrStatus } from "@/lib/api";
import { Clock, Package, Star, Truck, Wallet, CircleCheck, RefreshCw, Download } from "@/lib/icons";

interface VRow extends Vendor { inv: number; poCount: number; orderValue: number; delivered: number; pending: number; openPOs: number; oldestDays: number; lastDelivery: string; rank: number }
const LONG = 90;
type View = "all" | "top" | "pending" | "long";

const makePoFields = (val: (p: VendorPO) => number, dlv: (p: VendorPO) => number, live: boolean): Field<VendorPO>[] => [
  { key: "poNo", label: "PO no.", required: true }, { key: "poDate", label: "PO date", type: "date" }, { key: "description", label: "Description" },
  ...(live ? [{ key: "wbs" as keyof VendorPO & string, label: "WBS", readOnly: true, render: (p: VendorPO) => <span className="inline-block max-w-[220px] truncate align-middle">{(p.wbs ?? []).join(", ")}</span> }] : []),
  { key: "value", label: "Order value", type: "money", render: (p) => inr(val(p), false) }, { key: "delivered", label: "Delivered", type: "money", render: (p) => inr(dlv(p), false) },
  { key: "pending" as keyof VendorPO & string, label: "To deliver", readOnly: true, align: "right", render: (p) => <span className={val(p) - dlv(p) > 0.5 ? "font-semibold" : "text-faint"}>{inr(val(p) - dlv(p), false)}</span> },
  { key: "age" as keyof VendorPO & string, label: "Age", readOnly: true, render: (p) => { const d = -daysTo(p.poDate); const open = dlv(p) < val(p) - 0.5; return open ? <Pill tone={d > 180 ? "bad" : d > LONG ? "warn" : "muted"}>{d} days</Pill> : <Pill tone="ok">Delivered</Pill>; } },
  { key: "lastDelivery", label: "Last delivery", type: "date", hide: true },
  { key: "vendorId", label: "Vendor ID", hide: true },
];

export default function VendorsView() {
  const { edit, toast } = useApp();
  const vendors = useCollection<Vendor>("vendors", seedVendors);
  const pos = useCollection<VendorPO>("vendor_pos", seedVendorPOs);
  const txns = useCollection<Txn>("budget_txn", seedTxns);
  const [docType, setDocType] = useState("All");
  const [invVendor, setInvVendor] = useState("All");
  const [view, setView] = useState<View>("all");
  const [cat, setCat] = useState("All");
  const [city, setCity] = useState("All");
  const [sel, setSel] = useState<VRow | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: VRow[] } | null>(null);
  const [editingPo, setEditingPo] = useState<VendorPO | null>(null);
  const [feed, setFeed] = useState<ZalrStatus | null>(null);
  const live = !!feed?.live && vendors.rows.some((v) => v.source === "zalr");
  const [gstMode, setGstMode] = useState<"basic" | "with">("basic");
  const gst = gstMode === "with" && live;
  const [busy, setBusy] = useState(false);
  /* live from SAP ZALR (same IT PO lines as the budget page): check every 30 s, reload on a new SAP load */
  const lastOk = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try { const f = await api.zalrStatus(); if (!alive) return; setFeed(f);
        if (f.lastOk && f.lastOk !== lastOk.current) { if (lastOk.current !== null || f.live) await Promise.all([vendors.refresh(), pos.refresh(), txns.refresh()]); lastOk.current = f.lastOk; } } catch { /* offline */ }
    };
    void poll(); const id = window.setInterval(poll, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const checkNow = async () => { setBusy(true); try { const r = await api.zalrSync(); await Promise.all([vendors.refresh(), pos.refresh(), txns.refresh()]); setFeed(await api.zalrStatus()); toast(r.ok ? (r.changed ? "Vendors reloaded from ZALR" : "Already up to date with SAP") : `ZALR: ${r.error}`); } catch { toast("Couldn't reach the scorecard server"); } finally { setBusy(false); } };
  const val = (p: VendorPO) => (gst ? p.valueGst ?? p.value : p.value), dlv = (p: VendorPO) => (gst ? p.deliveredGst ?? p.delivered : p.delivered);

  const all: VRow[] = useMemo(() => {
    const rs = vendors.rows.map((v) => {
      const p = pos.rows.filter((x) => x.vendorId === v.id);
      const open = p.filter((x) => dlv(x) < val(x) - 0.5);
      const orderValue = p.reduce((a, x) => a + val(x), 0), delivered = p.reduce((a, x) => a + dlv(x), 0);
      return { ...v, inv: (gst ? v.invoiced : v.invoicedBasic ?? v.invoiced) ?? 0, poCount: p.length, orderValue, delivered, pending: orderValue - delivered, openPOs: open.length,
        oldestDays: open.length ? Math.max(...open.map((x) => -daysTo(x.poDate))) : 0, lastDelivery: p.map((x) => x.lastDelivery).filter(Boolean).sort().at(-1) ?? "", rank: 0 };
    }).sort((a, b) => b.orderValue - a.orderValue);
    rs.forEach((r, i) => (r.rank = i + 1));
    return rs;
  }, [vendors.rows, pos.rows, gst]); // eslint-disable-line react-hooks/exhaustive-deps

  const poFields = makePoFields(val, dlv, live);
  const fields: Field<VRow>[] = [
    { key: "vendor", label: "Vendor", render: (v) => <span className="inline-flex items-center gap-1.5">{v.rank === 1 && <Star size={14} className="fill-[#e0a030] text-[#e0a030]" />}{v.vendor}{v.rank <= 10 && <Pill tone="accent" className="px-1.5 py-0 text-[10px]">Top {v.rank}</Pill>}</span> },
    { key: "category", label: live ? "Main WBS" : "Category" }, { key: "city", label: live ? "Plant" : "City", hide: true },
    { key: "poCount", label: "POs", type: "number" }, { key: "orderValue", label: "Order value", type: "money" }, { key: "delivered", label: "Delivered", type: "money" },
    { key: "pending", label: "To be delivered", type: "money", render: (v) => <span className={v.pending > 0 ? "font-semibold" : "text-faint"}>{inr(v.pending, false)}</span> },
    { key: "deliveredPct" as keyof VRow & string, label: "% delivered", render: (v) => <span className="inline-flex w-[100px] items-center gap-2"><Progress value={(v.delivered / Math.max(1, v.orderValue)) * 100} className="flex-1" />{pct((v.delivered / Math.max(1, v.orderValue)) * 100)}</span> },
    ...(live ? [{ key: "inv" as keyof VRow & string, label: "Invoiced (actual)", type: "money" as const }] : []),
    { key: "oldestDays", label: "Oldest open PO", type: "number", render: (v) => (v.openPOs ? <Pill tone={v.oldestDays > 180 ? "bad" : v.oldestDays > LONG ? "warn" : "muted"}>{v.oldestDays} days</Pill> : <span className="text-faint">—</span>) },
  ];

  /* one scope for the whole page: the toggle and both filters narrow every KPI, chart and table, and each other */
  const okCat = (v: VRow) => cat === "All" || v.category === cat, okCity = (v: VRow) => city === "All" || v.city === city;
  const rankIn = new Map(all.filter((v) => okCat(v) && okCity(v)).map((v, i) => [v.id, i + 1]));   // top 10 within the filters
  const inView = (v: VRow) => view === "all" || (view === "top" ? (rankIn.get(v.id) ?? 99) <= 10 : view === "pending" ? v.pending > 0.5 : v.oldestDays > LONG);
  const optsFrom = (list: VRow[], get: (v: VRow) => string, allLabel: string, current: string) => {
    const n = new Map<string, number>(); for (const v of list) n.set(get(v), (n.get(get(v)) ?? 0) + 1);
    if (current !== "All" && !n.has(current)) n.set(current, 0);
    return [{ value: "All", label: `${allLabel} · ${list.length}` }, ...[...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, c]) => ({ value: k, label: `${k} · ${c}` }))];
  };
  const catOpts = optsFrom(all.filter((v) => okCity(v) && inView(v)), (v) => v.category, live ? "All WBS" : "All categories", cat);
  const cityOpts = optsFrom(all.filter((v) => okCat(v) && inView(v)), (v) => v.city, live ? "All plants" : "All cities", city);
  const base = all.filter((v) => okCat(v) && okCity(v));           // filters only: drives the toggle counts
  const scoped = base.filter(inView);                                // filters + toggle: drives everything below
  const rows = scoped;
  const ov = scoped.reduce((a, v) => a + v.orderValue, 0), dl = scoped.reduce((a, v) => a + v.delivered, 0);
  const long = base.filter((v) => v.oldestDays > LONG);
  const longScoped = scoped.filter((v) => v.oldestDays > LONG);
  const baseIds = new Set(scoped.map((v) => v.id));
  const basePos = pos.rows.filter((p) => baseIds.has(p.vendorId) && dlv(p) < val(p) - 0.5 && (view !== "long" || -daysTo(p.poDate) > LONG));
  const bucket = (lo: number, hi: number) => basePos.filter((p) => { const d = -daysTo(p.poDate); return d >= lo && d <= hi; });
  const scopeOn = view !== "all" || cat !== "All" || city !== "All";
  const VIEW_LABEL: Record<View, string> = { all: "All vendors", top: "Top 10 vendors by order value", pending: "Vendors with deliveries pending", long: `Vendors with POs open more than ${LONG} days` };
  const buckets = [["0–30 days", 0, 30], ["31–90 days", 31, 90], ["91–180 days", 91, 180], ["180+ days", 181, 99999]] as const;

  /* ZALR "Total Actual Invoice Details": same columns as the SAP list */
  const invoices = useMemo(() => txns.rows.filter((t) => t.ord === undefined && t.docNo !== undefined).sort((a, b) => (b.date || "").localeCompare(a.date || "")), [txns.rows]);
  const scopedNames = new Set(scoped.map((v) => v.vendor));
  const invScoped = scopeOn ? invoices.filter((t) => scopedNames.has(t.vendor)) : invoices;
  const invView = invScoped.filter((t) => (docType === "All" || t.docType === docType) && (invVendor === "All" || (t.vendor || "—") === invVendor));
  const inv = (t: Txn) => (gst ? t.amount : t.amountBasic ?? t.amount);
  const invFields: Field<Txn>[] = [
    { key: "wbs", label: "WBS" }, { key: "category", label: "WBS description" }, { key: "purchasingGroup", label: "Pur. group", hide: true }, { key: "pgName", label: "PG name" },
    { key: "vendorCode", label: "Vendor/Supplier" }, { key: "vendor", label: "Vendor name" }, { key: "docType", label: "Doc. type" }, { key: "docNo", label: "Document no." },
    { key: "docDate", label: "Document date", render: (t) => date(t.docDate ?? "") }, { key: "poNo", label: "PO no." }, { key: "item", label: "Item" }, { key: "header", label: "Header text" },
    { key: "date", label: "Posting date", render: (t) => date(t.date) },
    { key: "amount", label: "Total actual amount", align: "right", render: (t) => <span className={t.amount < 0 ? "text-bad" : ""}>{inr(t.amount, false)}</span> },
    { key: "amountBasic", label: "Basic value", align: "right", render: (t) => inr(t.amountBasic ?? 0, false) }, { key: "taxValue", label: "Tax value", align: "right", hide: true, render: (t) => inr(t.taxValue ?? 0, false) },
    { key: "withTax", label: "Total with tax", align: "right", hide: true, render: (t) => inr(t.withTax ?? 0, false) },
    { key: "glCode", label: "GL code", hide: true }, { key: "gl", label: "GL description", hide: true }, { key: "taxCode", label: "Tax code", hide: true }, { key: "invoiceNo", label: "Invoice no.", hide: true },
    { key: "refText", label: "Ref. text", hide: true }, { key: "assignment", label: "Assignment", hide: true }, { key: "companyCode", label: "Company code", hide: true }, { key: "year", label: "Year", hide: true },
  ];
  const invTotal = invView.reduce((a, t) => a + inv(t), 0);

  return (
    <>
      <PageHeader title="Vendor management" sub={live ? `IT vendors from SAP ZALR (purchasing group IT): order value, delivered, still to deliver and ageing of open POs${feed?.asOn ? ` · data as on ${new Date(feed.asOn).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}.` : "Vendors from the ZALR report: order value, delivered and still-to-deliver, with ageing of open POs."}
        sources={[{ label: live ? "Live from SAP (ZALR)" : "Sample data", kind: live ? "api" : "pending" }]}>
        <div className="flex flex-wrap gap-2">
        {live && <Segmented label="Values" value={gstMode} onChange={setGstMode} items={[{ id: "basic", label: "Excl GST" }, { id: "with", label: "With GST" }]} />}
        {live && <button type="button" className="btn" onClick={checkNow} disabled={busy}><RefreshCw size={14} className={busy ? "animate-spin" : ""} /> Check now</button>}
        <Segmented label="Show" value={view} onChange={setView} counts={{ all: base.length, top: Math.min(10, base.length), pending: base.filter((v) => v.pending > 0.5).length, long: long.length }}
          items={[{ id: "all", label: "All" }, { id: "top", label: "Top 10" }, { id: "pending", label: "Pending" }, { id: "long", label: `>${LONG} days` }]} />
        </div>
      </PageHeader>
      {!live && <EditTools name="Vendor POs" fields={poFields} rows={pos.rows} onImport={pos.importRows} onReset={() => { pos.reset(); vendors.reset(); }} idKey="poNo"
        onSync={() => api.sync("zalr-vendors").then((r) => toast(`Synced ${r.count} POs from ZALR`)).catch(() => toast("ZALR sync needs the API server (see backend/README)"))} />}
      <FilterBar active={[cat, city].filter((x) => x !== "All").length + (view !== "all" ? 1 : 0)} onClear={() => { setCat("All"); setCity("All"); setView("all"); }}>
        <Select label={live ? "Main WBS" : "Category"} value={cat} onChange={setCat} options={catOpts} />
        <Select label={live ? "Plant" : "City"} value={city} onChange={setCity} options={cityOpts} />
      </FilterBar>
      {scopeOn && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-accent-soft/70 px-4 py-2 text-[13px]">
          <span className="font-semibold text-accent-ink">Showing:</span>
          <span>{VIEW_LABEL[view]}{cat !== "All" ? ` · ${live ? "WBS" : "category"} ${cat}` : ""}{city !== "All" ? ` · ${live ? "plant" : "city"} ${city}` : ""}</span>
          <span className="text-muted">· {scoped.length} vendors · {inr(ov)} order value · every number, chart and table below follows this</span>
          <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => { setView("all"); setCat("All"); setCity("All"); }}>Clear</button>
        </div>
      )}
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Wallet} label="Total order value" value={ov} format={(n) => inr(n)} sub={`${scoped.reduce((a, v) => a + v.poCount, 0)} POs`} onClick={() => setDrill({ title: `${VIEW_LABEL[view]} · by order value`, rows: scoped })} />
        <KpiTile tone="sky" icon={Truck} label="Vendors" value={scoped.length} sub={`${scoped.filter((v) => v.openPOs).length} with open POs`} onClick={() => setDrill({ title: VIEW_LABEL[view], rows: scoped })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Delivered" value={dl} format={(n) => inr(n)} sub={`${pct((dl / Math.max(1, ov)) * 100)} of order value`} onClick={() => setDrill({ title: "By delivered value", rows: [...scoped].sort((a, b) => b.delivered - a.delivered) })} />
        <KpiTile tone="lemon" icon={Package} label="To be delivered" value={ov - dl} format={(n) => inr(n)} sub={`${basePos.length} open POs`} onClick={() => setDrill({ title: "Pending delivery", rows: [...scoped].filter((v) => v.pending > 0.5).sort((a, b) => b.pending - a.pending) })} />
        <KpiTile tone="coral" icon={Clock} label={`Open > ${LONG} days`} value={longScoped.length} sub={`${inr(bucket(91, 99999).reduce((a, p) => a + val(p) - dlv(p), 0))} stuck`} onClick={() => setDrill({ title: `Vendors with POs open > ${LONG} days`, rows: [...longScoped].sort((a, b) => b.oldestDays - a.oldestDays) })} />
        <KpiTile tone="lilac" icon={Star} label="Top vendor" value={(scoped[0]?.orderValue ?? 0)} format={(n) => inr(n)} sub={scoped[0]?.vendor ?? "—"} onClick={() => scoped[0] && setSel(scoped[0])} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title={view === "all" ? "Top 10 vendors" : `Top 10 · ${VIEW_LABEL[view].charAt(0).toLowerCase()}${VIEW_LABEL[view].slice(1)}`} sub="Pale bar = order value, dark = delivered. Click for POs.">
          <HBars data={scoped.slice(0, 10).map((v) => ({ label: v.vendor, value: v.orderValue, secondary: v.delivered, badge: v.rank === 1 ? "★ #1" : undefined, sub: `${inr(v.pending)} to deliver · ${v.openPOs} open POs` }))}
            format={(n) => inr(n)} onRow={(n) => setSel(scoped.find((v) => v.vendor === n) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-5" title="Pending delivery by age" sub="Value still to be delivered on open POs">
          <Bars height={470} series={["To deliver"]} format={(n) => inr(n)} colors={["#e0a030"]}
            data={buckets.map(([l, lo, hi]) => ({ label: l, values: [bucket(lo, hi).reduce((a, p) => a + val(p) - dlv(p), 0)], note: `${bucket(lo, hi).length} POs` }))}
            onBar={(d) => { const b = buckets.find((x) => x[0] === d.label)!; const ids = new Set(bucket(b[1], b[2]).map((p) => p.vendorId)); setDrill({ title: `POs open ${d.label}`, rows: scoped.filter((v) => ids.has(v.id)) }); }} />
        </Panel>
      </div>
      <Panel title={VIEW_LABEL[view]} sub={`${rows.length} vendors · ★ = highest order value · click a vendor for its POs`}>
        <DataTable fields={fields} rows={rows} onRow={setSel} rowClass={(v) => (v.oldestDays > 180 ? "bg-bad-soft/40" : "")} />
      </Panel>
      {(live || invoices.length > 0) && (
        <Panel title="Total actual invoice details" sub={`SAP ZALR · Non-Project · purchasing group IT · ${invView.length.toLocaleString("en-IN")} postings · ${inr(invTotal)} ${gst ? "total actual" : "basic value"}`}
          action={<button type="button" className="btn btn-sm" onClick={() => exportXlsx("Total actual invoice details", invFields.map((f) => ({ ...f, hide: false, render: undefined })), invView)}><Download size={14} /> Export to Excel</button>}>
          <div className="mb-3 flex flex-wrap gap-2">
            <Select label="Document type" value={docType} onChange={setDocType} options={[{ value: "All", label: "All document types" }, ...[...new Set(invScoped.map((t) => t.docType ?? ""))].filter(Boolean).sort().map((d) => ({ value: d, label: `${d} · ${invScoped.filter((t) => t.docType === d && (invVendor === "All" || (t.vendor || "—") === invVendor)).length}` }))]} />
            <Select label="Vendor" value={invVendor} onChange={setInvVendor} options={[{ value: "All", label: "All vendors" }, ...[...new Set(invScoped.filter((t) => docType === "All" || t.docType === docType).map((t) => t.vendor || "—"))].sort().map((v) => ({ value: v, label: v }))]} />
          </div>
          <DataTable fields={invFields} rows={invView} pageSize={25} dense onRow={(t) => { const v = all.find((x) => x.vendor === t.vendor); if (v) setSel(v); }} />
        </Panel>
      )}
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} vendors`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(v) => { setDrill(null); setSel(v); }} dense />}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.vendor ?? ""} sub={sel && `Vendor ${sel.vendorCode} · ${sel.category} · ${sel.city} · rank #${sel.rank}${live ? ` · ${gst ? "with GST" : "excl GST"}` : ""}`} wide>
        {sel && (() => {
          const p = pos.rows.filter((x) => x.vendorId === sel.id).sort((a, b) => a.poDate.localeCompare(b.poDate));
          return (
            <>
              <Facts items={[["Order value", inr(sel.orderValue, false)], ["Delivered", inr(sel.delivered, false)], ["To be delivered", inr(sel.pending, false)], ["POs", `${sel.poCount} (${sel.openPOs} open)`],
                ["Oldest open PO", sel.openPOs ? `${sel.oldestDays} days` : "—"], ["Last delivery", date(sel.lastDelivery)], ...(live ? [["Invoiced (actual)", inr(sel.inv, false)] as [string, string]] : [])]} />
              {sel.oldestDays > LONG && <p className="rounded-2xl bg-warn-soft p-3 text-[13px] text-warn">{p.filter((x) => dlv(x) < val(x) - 0.5 && -daysTo(x.poDate) > LONG).length} PO(s) open for more than {LONG} days. Follow up with the vendor or short-close in SAP.</p>}
              <DataTable fields={poFields} rows={p} dense search={p.length > 10} edit={edit && !live} onEdit={setEditingPo} />
              {live && (() => { const iv = invoices.filter((t) => t.vendor === sel.vendor); return iv.length ? (<>
                <h3 className="text-[14px] font-semibold">Actual postings ({iv.length}) · {inr(iv.reduce((a, t) => a + inv(t), 0), false)}</h3>
                <DataTable fields={invFields.filter((f) => !["vendor", "vendorCode", "pgName", "purchasingGroup"].includes(f.key))} rows={iv} dense pageSize={15} search={iv.length > 10} />
              </>) : null; })()}
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editingPo} title={`Edit PO ${editingPo?.poNo ?? ""}`} fields={poFields} row={editingPo} onClose={() => setEditingPo(null)}
        onSave={(p) => { pos.upsert(p); setEditingPo(null); toast("PO updated"); }} onDelete={(id) => { pos.remove(id); setEditingPo(null); }} />
    </>
  );
}
