import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Bars, Donut } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { itemV, Panel, Pill, Progress, Segmented, Select } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { annualCost, CYCLE_MONTHS, nextRenewal, seedRenewals, type Cycle, type License, type Renewal } from "@/data/renewals";
import type { Field } from "@/lib/fields";
import { addDays, date, dateShort, daysTo, inr, iso, num, parse, pct, relDays, TODAY } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { cn, uid } from "@/lib/utils";
import { Alert, CalendarClock, Check, Clock, Layers, Pencil, Plus, Star, Trash, Wallet } from "@/lib/icons";

const CYCLES: Cycle[] = ["Monthly", "Quarterly", "Half-yearly", "Yearly", "3 Years"];
const dueTone = (d: number, notify = 30) => (d < 0 ? "bad" : d <= notify ? "warn" : "muted") as "bad" | "warn" | "muted";
const advance = (l: License): License => { const d = parse(l.renewalDate) ?? TODAY; d.setMonth(d.getMonth() + CYCLE_MONTHS[l.cycle]); return { ...l, renewalDate: iso(d) }; };

const fields: Field<Renewal>[] = [
  { key: "name", label: "Application / service", required: true },
  { key: "type", label: "Type", type: "select", options: ["Application", "Service"] },
  { key: "vendor", label: "Vendor" },
  { key: "category", label: "Category" },
  { key: "important", label: "Important", type: "bool" },
  { key: "owner", label: "Owner" },
  { key: "users", label: "Used by" },
  { key: "notifyDays", label: "Alert days before", type: "number" },
  { key: "url", label: "Portal URL" },
  { key: "notes", label: "Notes", type: "textarea" },
];
/** Flat licence rows: this is what Excel import / export uses (one row per licence). */
interface Flat { id: string; name: string; type: string; vendor: string; category: string; important: boolean; plan: string; seats: number; used: number; cost: number; cycle: string; renewalDate: string }
const flatFields: Field<Flat>[] = [
  { key: "name", label: "Application / service", required: true }, { key: "type", label: "Type" }, { key: "vendor", label: "Vendor" }, { key: "category", label: "Category" },
  { key: "important", label: "Important", type: "bool" }, { key: "plan", label: "Licence / plan" }, { key: "seats", label: "Seats", type: "number" }, { key: "used", label: "Used", type: "number" },
  { key: "cost", label: "Cost per cycle", type: "money" }, { key: "cycle", label: "Cycle" }, { key: "renewalDate", label: "Renewal date", type: "date" },
];
const licFields: Field<License>[] = [
  { key: "plan", label: "Licence / plan", required: true }, { key: "seats", label: "Seats", type: "number" }, { key: "used", label: "Used", type: "number" },
  { key: "cost", label: "Cost per cycle", type: "money" }, { key: "cycle", label: "Cycle", type: "select", options: CYCLES }, { key: "renewalDate", label: "Renewal date", type: "date", required: true },
  { key: "licenseKey", label: "Contract / licence ref" },
];

export default function RenewalsView() {
  const { edit, toast } = useApp();
  const col = useCollection<Renewal>("renewals", seedRenewals);
  const [type, setType] = useState<"All" | "Application" | "Service">("All");
  const [cat, setCat] = useState("All");
  const [imp, setImp] = useState("All");
  const [win, setWin] = useState("All");
  const [selId, setSelId] = useState<string | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: Renewal[] } | null>(null);
  const [editing, setEditing] = useState<Renewal | null>(null);
  const [adding, setAdding] = useState(false);
  const [lic, setLic] = useState<{ item: Renewal; l: License; isNew?: boolean } | null>(null);

  const cats = useMemo(() => ["All", ...new Set(col.rows.map((r) => r.category))], [col.rows]);
  const base = col.rows.filter((r) => (type === "All" || r.type === type) && (cat === "All" || r.category === cat) && (imp === "All" || r.important));
  const rows = base.filter((r) => { const d = daysTo(nextRenewal(r)); return win === "All" || (win === "missed" ? d < 0 : d >= 0 && d <= Number(win)); })
    .sort((a, b) => nextRenewal(a).localeCompare(nextRenewal(b)));
  const allLic = base.flatMap((r) => r.licenses.map((l) => ({ r, l, d: daysTo(l.renewalDate) })));
  const missed = allLic.filter((x) => x.d < 0).sort((a, b) => a.d - b.d);
  const soon = allLic.filter((x) => x.d >= 0 && x.d <= x.r.notifyDays).sort((a, b) => a.d - b.d);
  const spend = allLic.reduce((a, x) => a + annualCost(x.l), 0);
  const seats = allLic.reduce((a, x) => a + x.l.seats, 0), used = allLic.reduce((a, x) => a + x.l.used, 0);
  const sel = col.rows.find((r) => r.id === selId) ?? null;
  const items = (xs: { r: Renewal }[]) => [...new Map(xs.map((x) => [x.r.id, x.r])).values()];
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(TODAY.getFullYear(), TODAY.getMonth() + i, 1, 12); return { d, label: new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" }).format(d) }; });
  const saveLic = (item: Renewal, l: License) => col.upsert({ ...item, licenses: item.licenses.some((x) => x.id === l.id) ? item.licenses.map((x) => (x.id === l.id ? l : x)) : [...item.licenses, l] });

  const importFlat = (flat: Flat[], mode: "append" | "replace") => {
    const by = new Map<string, Renewal>();
    if (mode === "append") for (const r of col.rows) by.set(r.name.toLowerCase(), { ...r, licenses: [...r.licenses] });
    for (const f of flat) {
      const k = f.name.toLowerCase();
      const r = by.get(k) ?? { id: uid("S"), name: f.name, type: f.type === "Service" ? "Service" : "Application", vendor: f.vendor, category: f.category || "Other", important: f.important, owner: "", notifyDays: 30, url: "", notes: "", users: "", licenses: [] };
      const ex = r.licenses.find((l) => l.plan === f.plan);
      const l: License = { id: ex?.id ?? uid("L"), plan: f.plan || "Standard", seats: f.seats, used: f.used, cost: f.cost, cycle: (CYCLES.includes(f.cycle as Cycle) ? f.cycle : "Yearly") as Cycle, renewalDate: f.renewalDate, licenseKey: "" };
      r.licenses = ex ? r.licenses.map((x) => (x.id === ex.id ? l : x)) : [...r.licenses, l];
      by.set(k, r);
    }
    col.commit([...by.values()]);
    toast(`Imported ${flat.length} licence rows`);
  };
  const flat: Flat[] = col.rows.flatMap((r) => r.licenses.map((l) => ({ id: l.id, name: r.name, type: r.type, vendor: r.vendor, category: r.category, important: r.important, plan: l.plan, seats: l.seats, used: l.used, cost: l.cost, cycle: l.cycle, renewalDate: l.renewalDate })));

  return (
    <>
      <PageHeader title="Renewals" sub="Essential software and service renewals. Each application can carry several licences with their own dates." sources={[{ label: "Manual entry", kind: "manual" }, { label: "Excel", kind: "excel" }]}>
        <Segmented label="Type" value={type} onChange={setType} counts={{ All: col.rows.length, Application: col.rows.filter((r) => r.type === "Application").length, Service: col.rows.filter((r) => r.type === "Service").length }}
          items={[{ id: "All", label: "All" }, { id: "Application", label: "Applications" }, { id: "Service", label: "Services" }]} />
      </PageHeader>

      {(missed.length > 0 || soon.length > 0) && (
        <motion.section variants={itemV} className="grid items-start gap-3 lg:grid-cols-2" aria-label="Renewal alerts">
          {missed.length > 0 && (
            <div className="rounded-[20px] border-[1.5px] border-bad/40 bg-bad-soft p-4 text-bad">
              <p className="flex items-center gap-2 font-semibold"><Alert size={17} /> {missed.length} missed renewal{missed.length > 1 ? "s" : ""}</p>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {missed.slice(0, 6).map((x) => <li key={x.l.id}><button type="button" onClick={() => setSelId(x.r.id)} className="rounded-full bg-card px-3 py-1.5 text-[12.5px] font-semibold text-bad shadow-card hover:brightness-95">{x.r.name} · {x.l.plan} · {-x.d}d ago</button></li>)}
                {missed.length > 6 && <li><button type="button" onClick={() => setDrill({ title: "Missed renewals", rows: items(missed) })} className="rounded-full px-3 py-1.5 text-[12.5px] font-semibold underline">+{missed.length - 6} more</button></li>}
              </ul>
            </div>
          )}
          {soon.length > 0 && (
            <div className="rounded-[20px] border-[1.5px] border-warn/40 bg-warn-soft p-4 text-warn">
              <p className="flex items-center gap-2 font-semibold"><Clock size={17} /> {soon.length} renewal{soon.length > 1 ? "s" : ""} due soon</p>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {soon.slice(0, 6).map((x) => <li key={x.l.id}><button type="button" onClick={() => setSelId(x.r.id)} className="rounded-full bg-card px-3 py-1.5 text-[12.5px] font-semibold text-warn shadow-card hover:brightness-95">{x.r.important && "★ "}{x.r.name} · {x.l.plan} · {relDays(x.d)}</button></li>)}
                {soon.length > 6 && <li><button type="button" onClick={() => setDrill({ title: "Due soon", rows: items(soon) })} className="rounded-full px-3 py-1.5 text-[12.5px] font-semibold underline">+{soon.length - 6} more</button></li>}
              </ul>
            </div>
          )}
        </motion.section>
      )}

      <EditTools name="Renewals" fields={flatFields} rows={flat} onAdd={() => setAdding(true)} addLabel="Add application / service" onImport={importFlat} onReset={col.reset} />
      <FilterBar active={[cat, imp, win].filter((x) => x !== "All").length} onClear={() => { setCat("All"); setImp("All"); setWin("All"); }}>
        <Select label="Category" value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: c === "All" ? "All categories" : c }))} />
        <Select label="Importance" value={imp} onChange={setImp} options={[{ value: "All", label: "All items" }, { value: "imp", label: "★ Important only" }]} />
        <Select label="Due" value={win} onChange={setWin} options={[{ value: "All", label: "Any renewal date" }, { value: "missed", label: "Missed" }, { value: "30", label: "Next 30 days" }, { value: "60", label: "Next 60 days" }, { value: "90", label: "Next 90 days" }]} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Wallet} label="Annual spend" value={spend} format={(n) => inr(n)} sub={`${base.length} items`} onClick={() => setDrill({ title: "By annual cost", rows: [...base].sort((a, b) => b.licenses.reduce((s, l) => s + annualCost(l), 0) - a.licenses.reduce((s, l) => s + annualCost(l), 0)) })} />
        <KpiTile tone={missed.length ? "alert" : "coral"} icon={Alert} label="Missed" value={missed.length} sub="licences past date" onClick={() => setDrill({ title: "Missed renewals", rows: items(missed) })} />
        <KpiTile tone="lemon" icon={CalendarClock} label="Due ≤ 30 days" value={allLic.filter((x) => x.d >= 0 && x.d <= 30).length} sub={inr(allLic.filter((x) => x.d >= 0 && x.d <= 30).reduce((a, x) => a + x.l.cost, 0))} onClick={() => setDrill({ title: "Due in 30 days", rows: items(allLic.filter((x) => x.d >= 0 && x.d <= 30)) })} />
        <KpiTile tone="sky" icon={Star} label="Important" value={base.filter((r) => r.important).length} sub="business critical" onClick={() => setDrill({ title: "Important applications & services", rows: base.filter((r) => r.important) })} />
        <KpiTile tone="mint" icon={Layers} label="Licences" value={allLic.length} sub={`${num(seats)} seats`} onClick={() => setDrill({ title: "All items", rows: base })} />
        <KpiTile tone="lilac" icon={Check} label="Seat utilisation" value={(used / Math.max(1, seats)) * 100} format={(n) => pct(n, 1)} sub={`${num(seats - used)} unused seats`} onClick={() => setDrill({ title: "Lowest utilisation", rows: [...base].sort((a, b) => a.licenses.reduce((s, l) => s + l.used / Math.max(1, l.seats), 0) / a.licenses.length - b.licenses.reduce((s, l) => s + l.used / Math.max(1, l.seats), 0) / b.licenses.length) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title="Renewals in the next 6 months" sub="Renewal value per month. Click a month.">
          <Bars height={200} series={["Renewal value"]} format={(n) => inr(n)}
            data={months.map(({ d, label }) => { const xs = allLic.filter((x) => { const r = parse(x.l.renewalDate); return r && r.getMonth() === d.getMonth() && r.getFullYear() === d.getFullYear(); }); return { label, values: [xs.reduce((a, x) => a + x.l.cost, 0)], note: `${xs.length} licences` }; })}
            onBar={(b) => { const m = months.find((x) => x.label === b.label)!.d; setDrill({ title: `Renewing in ${b.label}`, rows: items(allLic.filter((x) => { const r = parse(x.l.renewalDate); return r && r.getMonth() === m.getMonth() && r.getFullYear() === m.getFullYear(); })) }); }} />
        </Panel>
        <Panel className="xl:col-span-5" title="Annual spend by category">
          <Donut format={(n) => inr(n)} center="Per year" data={Object.entries(allLic.reduce<Record<string, number>>((m, x) => ((m[x.r.category] = (m[x.r.category] ?? 0) + annualCost(x.l)), m), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).reduce<{ label: string; value: number }[]>((acc, d, i) => (i < 6 ? [...acc, d] : i === 6 ? [...acc, { label: "Other", value: d.value }] : (acc[6]!.value += d.value, acc)), [])}
            onSlice={(s) => setDrill({ title: s.label, rows: base.filter((r) => r.category === s.label) })} />
        </Panel>
      </div>
      <Panel title={type === "All" ? "Applications & services" : `${type === "Service" ? "Services" : "Applications"}`} sub={`${rows.length} items · sorted by next renewal · ★ important`}>
        <ul className="grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((r) => {
            const nd = daysTo(nextRenewal(r));
            return (
              <li key={r.id}>
                <button type="button" onClick={() => setSelId(r.id)} className={cn("row-hover flex w-full items-center gap-3 rounded-2xl p-3.5 text-left shadow-[inset_0_0_0_1px_var(--line)]", nd < 0 && "shadow-[inset_0_0_0_1.5px_var(--bad)]")}>
                  <span className={cn("grid h-12 w-12 flex-none place-content-center rounded-xl text-center leading-none", nd < 0 ? "bg-bad-soft text-bad" : nd <= r.notifyDays ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent-ink")}>
                    <b className="text-[16px]">{parse(nextRenewal(r))?.getDate()}</b>
                    <small className="text-[10px] font-bold uppercase">{dateShort(nextRenewal(r)).split(" ")[1]}</small>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5"><b className="truncate font-semibold">{r.name}</b>{r.important && <Star size={13} className="flex-none fill-[#e0a030] text-[#e0a030]" />}</span>
                    <span className="block truncate text-[12px] text-faint">{r.type} · {r.vendor} · {r.licenses.length} licence{r.licenses.length > 1 ? "s" : ""}</span>
                  </span>
                  <span className="grid justify-items-end gap-1">
                    <Pill tone={dueTone(nd, r.notifyDays)}>{nd < 0 ? `Missed ${-nd}d` : relDays(nd)}</Pill>
                    <small className="text-[11.5px] text-faint">{inr(r.licenses.reduce((a, l) => a + annualCost(l), 0))}/yr</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} items`}>
        {drill?.rows.map((r) => (
          <button key={r.id} type="button" onClick={() => { setDrill(null); setSelId(r.id); }} className="row-hover flex items-center gap-3 rounded-2xl p-3 text-left shadow-[inset_0_0_0_1px_var(--line)]">
            <span className="min-w-0 flex-1"><b className="block font-semibold">{r.important && "★ "}{r.name}</b><small className="text-faint">{r.licenses.map((l) => `${l.plan}: ${date(l.renewalDate)}`).join(" · ")}</small></span>
            <Pill tone={dueTone(daysTo(nextRenewal(r)), r.notifyDays)}>{relDays(daysTo(nextRenewal(r)))}</Pill>
          </button>
        ))}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSelId(null)} title={sel ? `${sel.important ? "★ " : ""}${sel.name}` : ""} sub={sel && `${sel.type} · ${sel.category} · ${sel.vendor}`} wide
        footer={edit && sel ? (
          <>
            <button type="button" className="btn" onClick={() => setLic({ item: sel, l: { id: uid("L"), plan: "", seats: 1, used: 0, cost: 0, cycle: "Yearly", renewalDate: iso(addDays(365)), licenseKey: "" }, isNew: true })}><Plus size={15} /> Add licence</button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing(sel)}><Pencil size={14} /> Edit details</button>
          </>
        ) : undefined}>
        {sel && (
          <>
            <Facts items={[["Used by", sel.users || "—"], ["Owner", sel.owner || "—"], ["Annual cost", inr(sel.licenses.reduce((a, l) => a + annualCost(l), 0), false)], ["Next renewal", date(nextRenewal(sel))],
              ["Seats", `${num(sel.licenses.reduce((a, l) => a + l.used, 0))} used of ${num(sel.licenses.reduce((a, l) => a + l.seats, 0))}`], ["Alert", `${sel.notifyDays} days before`]]} />
            {sel.notes && <p className="rounded-2xl bg-warn-soft p-3.5 text-[13px] text-warn">{sel.notes}</p>}
            <h3 className="text-[14px] font-semibold">Licences ({sel.licenses.length})</h3>
            <div className="scroll-thin overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)]">
              <table className="w-full text-[13px]">
                <thead><tr className="bg-surface text-left text-[11.5px] text-muted">{["Licence / plan", "Seats used", "Cost", "Cycle", "Renewal date", ""].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-semibold first:pl-4">{h}</th>)}</tr></thead>
                <tbody>
                  {sel.licenses.map((l) => {
                    const d = daysTo(l.renewalDate);
                    return (
                      <tr key={l.id} className="border-t border-line">
                        <td className="px-3 py-2.5 pl-4 font-semibold">{l.plan}</td>
                        <td className="px-3 py-2.5"><span className="inline-flex w-[130px] items-center gap-2"><Progress value={(l.used / Math.max(1, l.seats)) * 100} className="flex-1" />{l.used}/{l.seats}</span></td>
                        <td className="whitespace-nowrap px-3 py-2.5">{inr(l.cost, false)}</td>
                        <td className="px-3 py-2.5">{l.cycle}</td>
                        <td className="whitespace-nowrap px-3 py-2.5"><span className="grid"><b>{date(l.renewalDate)}</b><Pill tone={dueTone(d, sel.notifyDays)} className="justify-self-start">{d < 0 ? `Missed ${-d}d` : relDays(d)}</Pill></span></td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right">
                          <button type="button" className="btn btn-sm" title="Move the renewal date forward by one cycle" onClick={() => { saveLic(sel, advance(l)); toast(`${l.plan} renewed to ${date(advance(l).renewalDate)}`); }}><Check size={14} /> Renewed</button>
                          {edit && <button type="button" aria-label="Edit licence" className="btn btn-ghost ml-1 h-8 w-8 p-0" onClick={() => setLic({ item: sel, l })}><Pencil size={14} /></button>}
                          {edit && sel.licenses.length > 1 && <button type="button" aria-label="Remove licence" className="btn btn-ghost h-8 w-8 p-0" onClick={() => col.upsert({ ...sel, licenses: sel.licenses.filter((x) => x.id !== l.id) })}><Trash size={14} /></button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add application / service" : "Edit details"} fields={fields}
        row={editing ?? (adding ? { id: uid("S"), name: "", type: type === "Service" ? "Service" : "Application", vendor: "", category: "", important: false, owner: "Anirudh Verma", notifyDays: 30, url: "", notes: "", users: "", licenses: [{ id: uid("L"), plan: "Standard", seats: 1, used: 0, cost: 0, cycle: "Yearly", renewalDate: iso(addDays(365)), licenseKey: "" }] } : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(r) => { col.upsert({ ...r, licenses: editing?.licenses ?? r.licenses }); setEditing(null); setAdding(false); toast("Saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); setSelId(null); }} />
      <EditDialog open={!!lic} title={lic?.isNew ? "Add licence" : "Edit licence"} fields={licFields} row={lic?.l ?? null} onClose={() => setLic(null)}
        onSave={(l) => { if (lic) saveLic(col.rows.find((r) => r.id === lic.item.id) ?? lic.item, l); setLic(null); toast("Licence saved"); }} />
    </>
  );
}
