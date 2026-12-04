import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { Bars, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { LiveStrip, type LiveItem } from "@/components/ui/live-strip";
import { Notice } from "@/components/ui/notice";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Progress, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { FY_LABEL, FY_MONTHS, FY_NOW, seedBudget, seedTxns, type BudgetLine, type Txn } from "@/data/zalr";
import type { Field } from "@/lib/fields";
import { date, dateShort, inr, pct } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api, type ZalrStatus } from "@/lib/api";
import { Alert, Package, RefreshCw, Wallet, Activity, Layers } from "@/lib/icons";

type Range = "ytd" | "q1" | "q2" | "q3" | "q4" | "full";
const RANGES: { value: Range; label: string; m: [number, number] }[] = [
  { value: "ytd", label: "FY to date", m: [0, FY_NOW] }, { value: "q1", label: "Q1 (Apr–Jun)", m: [0, 2] }, { value: "q2", label: "Q2 (Jul–Sep)", m: [3, 5] },
  { value: "q3", label: "Q3 (Oct–Dec)", m: [6, 8] }, { value: "q4", label: "Q4 (Jan–Mar)", m: [9, 11] }, { value: "full", label: "Full year", m: [0, 11] },
];
const short = (c: string) => (c.length > 18 ? `${c.slice(0, 17)}…` : c);
const ts = (s?: string | null) => (s ? new Date(s).getTime() : 0);
const ago = (ms: number) => (ms < 60_000 ? "just now" : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min ago` : ms < 86_400_000 ? `${Math.round(ms / 3_600_000)} h ago` : `${Math.round(ms / 86_400_000)} d ago`);
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const TXN_TONE: Record<string, Tone> = { PO: "warn", "PO delivered": "ok", Invoice: "ok", "Non-PO actual": "info" };
const TXN_LABEL: Record<string, string> = { PO: "Open PO", "PO delivered": "PO delivered", Invoice: "Invoice (PO)", "Non-PO actual": "Non-PO actual" };

const makeFields = (live: boolean): Field<BudgetLine>[] => [
  { key: "category", label: live ? "WBS description" : "Budget head", required: true, aliases: ["Category", "Head"] },
  { key: "glCode", label: live ? "WBS" : "GL code", aliases: ["GL"] },
  { key: "costCenter", label: live ? "Plant" : "Cost centre", hide: true },
  { key: "owner", label: live ? "Company" : "Owner" },
  { key: "budget", label: "Annual budget", type: "money" },
  { key: "actual", label: "Actual (invoiced)", type: "money", aliases: ["Actual", "Utilised"] },
  { key: "committed", label: "Committed (open PO)", type: "money", aliases: ["Committed"] },
  { key: "balance" as keyof BudgetLine & string, label: "Balance", readOnly: true, align: "right", render: (b) => <span className={b.budget - b.actual - b.committed < 0 ? "font-semibold text-bad" : ""}>{inr(b.budget - b.actual - b.committed, false)}</span> },
  { key: "util" as keyof BudgetLine & string, label: "Utilised", readOnly: true, render: (b) => { const u = b.budget ? (b.actual / b.budget) * 100 : 0; return <span className="inline-flex w-[110px] items-center gap-2"><Progress value={u} className="flex-1" tone={u > 100 ? "bad" : u > (FY_NOW + 1) / 12 * 100 + 10 ? "warn" : undefined} />{pct(u)}</span>; } },
];
const txnFields: Field<Txn>[] = [
  { key: "poNo", label: "PO / doc no." }, { key: "date", label: "Date", type: "date" }, { key: "vendor", label: "Vendor" }, { key: "description", label: "Description" },
  { key: "type", label: "Type", render: (t) => <Pill tone={TXN_TONE[t.type] ?? "muted"}>{TXN_LABEL[t.type] ?? t.type}</Pill> }, { key: "amount", label: "Amount", type: "money" },
];

export default function BudgetView() {
  const { edit, toast } = useApp();
  const col = useCollection<BudgetLine>("budget", seedBudget);
  const txns = useCollection<Txn>("budget_txn", seedTxns);
  const [feed, setFeed] = useState<ZalrStatus | null>(null);
  const live = !!feed?.live;
  const [gst, setGst] = useState<"with" | "basic">("with");
  const [range, setRange] = useState<Range>("ytd");
  const [cat, setCat] = useState("All");
  const [owner, setOwner] = useState("All");
  const [mode, setMode] = useState<"actual" | "both">("both");
  const [line, setLine] = useState<BudgetLine | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: BudgetLine[] } | null>(null);
  const [tdrill, setTdrill] = useState<{ title: string; rows: Txn[] } | null>(null);
  const [editing, setEditing] = useState<BudgetLine | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "sap">("");
  const fields = useMemo(() => makeFields(live), [live]);

  /* live refresh: ask the server every 30 s; reload the tables when SAP had a new load */
  const lastOk = useRef<string | null>(null);
  const refreshAll = async () => { await Promise.all([col.refresh(), txns.refresh()]); };
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const f = await api.zalrStatus();
        if (!alive) return;
        setFeed(f);
        if (f.lastOk && f.lastOk !== lastOk.current) { if (lastOk.current !== null || f.live) await refreshAll(); lastOk.current = f.lastOk; }
      } catch { /* API offline: keep what we have */ }
    };
    void poll();
    const id = window.setInterval(poll, 30_000);
    const vis = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", vis);
    return () => { alive = false; window.clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const checkNow = async () => {
    setBusy("check");
    try { const r = await api.zalrSync(); await refreshAll(); setFeed(await api.zalrStatus()); toast(r.ok ? (r.changed ? "IT budget reloaded from ZALR" : "Already up to date with SAP") : `ZALR: ${r.error}`); }
    catch { toast("Couldn't reach the scorecard server"); } finally { setBusy(""); }
  };
  const fromSap = async () => {
    setBusy("sap");
    try { const r = await api.zalrFromSap(); toast(r.ok ? "SAP load started. The page refreshes by itself when it's done (a few minutes)." : r.message); }
    catch { toast("Couldn't reach the VendorGlobe API"); } finally { setBusy(""); }
  };

  /* GST view: SAP sends both, with GST and basic */
  const view = (b: BudgetLine): BudgetLine => (gst === "with" || !live ? b : { ...b, budget: b.budgetBasic ?? b.budget, actual: b.actualBasic ?? b.actual, committed: b.committedBasic ?? b.committed, monthly: b.monthlyBasic ?? b.monthly });
  const amt = (t: Txn) => (gst === "basic" && live ? t.amountBasic ?? t.amount : t.amount);
  const all = col.rows.map(view);
  const owners = useMemo(() => ["All", ...[...new Set(all.map((b) => b.owner).filter(Boolean))].sort()], [col.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const [m0, m1] = RANGES.find((r) => r.value === range)!.m;
  const span = m1 - m0 + 1;
  const rows = all.filter((b) => (cat === "All" || b.category === cat) && (owner === "All" || b.owner === owner));
  const spentIn = (b: BudgetLine) => (b.monthly ?? []).slice(m0, m1 + 1).reduce((a, x) => a + x, 0) || (range === "ytd" || range === "full" ? b.actual : 0);
  const budgetIn = (b: BudgetLine) => (b.budget * span) / 12;
  const totBudget = rows.reduce((a, b) => a + b.budget, 0);
  const totBudgetIn = rows.reduce((a, b) => a + budgetIn(b), 0);
  const spent = rows.reduce((a, b) => a + spentIn(b), 0);
  const committed = rows.reduce((a, b) => a + b.committed, 0);
  const used = spent + (mode === "both" ? committed : 0);
  const over = rows.filter((b) => spentIn(b) + (mode === "both" ? b.committed : 0) > budgetIn(b));
  const totalActual = rows.reduce((a, b) => a + b.actual, 0);
  const txOf = (b: BudgetLine) => txns.rows.filter((x) => (b.wbs && x.wbs ? x.wbs === b.wbs : x.category === b.category));
  const inRows = new Set(rows.map((b) => b.wbs ?? b.category));
  const rowTx = txns.rows.filter((x) => inRows.has(x.wbs ?? x.category));

  const ticker: LiveItem[] = useMemo(() => [...txns.rows].filter((t) => t.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18).map((t) => ({
    key: t.id, tone: t.type === "PO" ? "hold" : t.type === "Non-PO actual" ? "new" : "done",
    text: <><b>{TXN_LABEL[t.type] ?? t.type}</b> {inr(amt(t))} · {t.vendor || "—"} · {t.category} · {dateShort(t.date)}</>,
    onClick: () => { const b = col.rows.find((x) => (t.wbs ? x.wbs === t.wbs : x.category === t.category)); if (b) setLine(view(b)); },
  })), [txns.rows, gst]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="IT budget vs usage" sub={`${FY_LABEL} IT budget against invoiced spend and open POs${live ? ", per IT WBS, live from SAP" : ", by budget head"}.`}
        sources={[{ label: live ? "SAP ZALR (live)" : "ZALR report API", kind: "api" }, live ? { label: "Budget: SAP", kind: "api" } : { label: "Budget: manual", kind: "manual" }]}>
        <div className="flex flex-wrap gap-2">
          {live && <Segmented label="Amounts" value={gst} onChange={setGst} items={[{ id: "with", label: "With GST" }, { id: "basic", label: "Excl GST" }]} />}
          <Segmented label="Usage includes" value={mode} onChange={setMode} items={[{ id: "actual", label: "Actual only" }, { id: "both", label: "Actual + committed" }]} />
        </div>
      </PageHeader>

      {feed?.enabled && (
        <LiveStrip items={ticker}
          status={(now: number) => {
            const next = feed.lastCheck ? Math.max(0, ts(feed.lastCheck) + feed.everyMinutes * 60_000 - now) : null;
            return <>
              <b>SAP ZALR</b> via VendorGlobe API · {live ? <>{col.rows.length} IT WBS · {txns.rows.length.toLocaleString("en-IN")} PO lines &amp; postings</> : "waiting for the first load"}
              {feed.asOn && <> · SAP data as on <b>{new Date(feed.asOn).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })}</b></>}
              {feed.lastCheck && <> · checked {ago(now - ts(feed.lastCheck))}</>}
              {feed.syncing ? <> · <b>loading…</b></> : next !== null ? <> · next check in <span className="tabular-nums">{mmss(next)}</span></> : null}
              {feed.error && <span className="text-bad"> · {feed.error}</span>}
            </>;
          }}
          actions={<div className="flex gap-2">
            <button type="button" className="btn btn-sm" onClick={checkNow} disabled={!!busy}><RefreshCw size={14} className={busy === "check" ? "animate-spin" : ""} /> {busy === "check" ? "Checking…" : "Check now"}</button>
            {edit && <button type="button" className="btn btn-sm btn-ghost" onClick={fromSap} disabled={!!busy} title="Ask the VendorGlobe API to load ZALR from SAP now">Load from SAP now</button>}
          </div>} />
      )}
      {feed?.enabled && !live && <Notice tone="warn">Showing sample figures until the first ZALR load arrives{feed.error ? `: ${feed.error}` : "."} SAP is loaded into the VendorGlobe API at 13:00 and 17:00; the scorecard picks it up within {feed.everyMinutes} minutes.</Notice>}

      {!live && <EditTools name="Budget" fields={fields} rows={col.rows} onImport={(r, m) => col.importRows(r.map((x) => ({ ...x, monthly: x.monthly ?? [] })), m)} onReset={() => { col.reset(); txns.reset(); }}
        onSync={() => api.sync("zalr-budget").then((r) => toast(`Synced ${r.count} lines from ZALR`)).catch(() => toast("ZALR sync needs the API server (see backend/README)"))} />}
      <FilterBar active={[cat, owner].filter((x) => x !== "All").length + (range !== "ytd" ? 1 : 0)} onClear={() => { setCat("All"); setOwner("All"); setRange("ytd"); }}>
        <Select label="Period" value={range} onChange={(v) => setRange(v as Range)} options={RANGES} />
        <Select label={live ? "WBS" : "Budget head"} value={cat} onChange={setCat} options={[{ value: "All", label: live ? "All IT WBS" : "All budget heads" }, ...[...new Set(all.filter((b) => owner === "All" || b.owner === owner).map((b) => b.category))]]} />
        <Select label={live ? "Company" : "Owner"} value={owner} onChange={setOwner} options={owners.filter((o) => o === "All" || cat === "All" || all.some((b) => b.owner === o && b.category === cat)).map((o) => ({ value: o, label: o === "All" ? (live ? "All companies" : "All owners") : o }))} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Wallet} label="Annual budget" value={totBudget} format={(n) => inr(n)} sub={`${inr(totBudgetIn)} for this period`} onClick={() => setDrill({ title: live ? "All IT WBS" : "All budget heads", rows })} />
        <KpiTile tone="mint" icon={Activity} label="Actual spend" value={spent} format={(n) => inr(n)} sub={`${pct((spent / Math.max(1, totBudgetIn)) * 100)} of period budget`} onClick={() => setTdrill({ title: "Actual postings", rows: rowTx.filter((t) => t.type === "Invoice" || t.type === "Non-PO actual") })} />
        <KpiTile tone="lemon" icon={Package} label="Committed (open PO)" value={committed} format={(n) => inr(n)} sub="not yet invoiced" onClick={() => setTdrill({ title: "Open POs", rows: rowTx.filter((t) => t.type === "PO") })} />
        <KpiTile tone="sky" icon={Layers} label="Available balance" value={totBudget - totalActual - committed} format={(n) => inr(n)} sub="annual, after POs" onClick={() => setDrill({ title: "Lowest balance first", rows: [...rows].sort((a, b) => (a.budget - a.actual - a.committed) - (b.budget - b.actual - b.committed)) })} />
        <KpiTile tone="lilac" icon={Activity} label="Utilisation" value={(used / Math.max(1, totBudgetIn)) * 100} format={(n) => pct(n, 1)} sub={mode === "both" ? "incl. committed" : "actual only"} onClick={() => setDrill({ title: "Highest utilisation first", rows: [...rows].sort((a, b) => (spentIn(b) + b.committed) / Math.max(1, budgetIn(b)) - (spentIn(a) + a.committed) / Math.max(1, budgetIn(a))) })} />
        <KpiTile tone={over.length ? "alert" : "coral"} icon={Alert} label={live ? "WBS over budget" : "Heads over budget"} value={over.length} sub="for the period" onClick={() => setDrill({ title: "Over budget for the period", rows: over })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title={live ? "Budget vs usage by WBS" : "Budget vs usage by head"} sub={`${RANGES.find((r) => r.value === range)!.label} · click a bar for its POs and invoices`}>
          <Bars height={330} series={mode === "both" ? ["Budget", "Actual", "Committed"] : ["Budget", "Actual"]} format={(n) => inr(n)} colors={["var(--line-2)", "var(--accent-700)", "#e0a030"]}
            data={rows.slice(0, 24).map((b) => ({ label: short(b.category), values: mode === "both" ? [budgetIn(b), spentIn(b), b.committed] : [budgetIn(b), spentIn(b)], note: `${b.category}${b.wbs ? ` · ${b.wbs}` : ""}` }))}
            onBar={(d) => setLine(rows.find((b) => short(b.category) === d.label) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-4" title={live ? "Utilisation by WBS" : "Utilisation by head"} sub="Against period budget" bodyClass="scroll-thin max-h-[380px] overflow-y-auto pr-1">
          <HBars data={rows.filter((b) => b.budget).map((b) => ({ label: b.category, value: ((spentIn(b) + (mode === "both" ? b.committed : 0)) / budgetIn(b)) * 100 })).sort((a, b) => b.value - a.value)}
            format={(n) => pct(n)} max={Math.max(120, ...rows.filter((b) => b.budget).map((b) => ((spentIn(b) + b.committed) / budgetIn(b)) * 100))} tone={(v) => (v > 100 ? "#d0644f" : v > 90 ? "#e0a030" : "var(--accent-700)")}
            onRow={(c) => setLine(rows.find((b) => b.category === c) ?? null)} />
        </Panel>
        <Panel className="xl:col-span-12" title="Monthly burn" sub="Actual postings per month vs monthly budget">
          <Bars height={180} series={["Monthly budget", "Actual"]} format={(n) => inr(n)} colors={["var(--line-2)", "var(--accent-700)"]}
            data={FY_MONTHS.map((m, i) => ({ label: m, values: [totBudget / 12, rows.reduce((a, b) => a + (b.monthly?.[i] ?? 0), 0)] }))} />
        </Panel>
      </div>
      <Panel title={live ? "IT WBS" : "Budget heads"} sub={live ? `${rows.length} WBS under the IT budget head · ${gst === "with" ? "with GST" : "excluding GST"}` : `${rows.length} heads · cost centre IT-HO`}>
        <DataTable fields={fields} rows={rows} onRow={setLine} edit={edit && !live} onEdit={setEditing} search={live} />
      </Panel>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} ${live ? "WBS" : "heads"}`} wide>{drill && <DataTable fields={fields} rows={drill.rows} onRow={(b) => { setDrill(null); setLine(b); }} dense search={live} />}</Sheet>
      <Sheet open={!!tdrill} onClose={() => setTdrill(null)} title={tdrill?.title ?? ""} sub={tdrill && `${tdrill.rows.length} lines · ${inr(tdrill.rows.reduce((a, t) => a + amt(t), 0), false)}`} wide>
        {tdrill && <DataTable fields={[{ key: "category", label: live ? "WBS" : "Head" }, ...txnFields.map((f) => (f.key === "amount" ? { ...f, render: (t: Txn) => inr(amt(t), false) } : f))]} rows={[...tdrill.rows].sort((a, b) => b.date.localeCompare(a.date))} dense />}
      </Sheet>
      <Sheet open={!!line} onClose={() => setLine(null)} title={line?.category ?? ""} sub={line && (live ? `WBS ${line.wbs} · ${line.owner}${line.costCenter ? ` · ${line.costCenter}` : ""}` : `GL ${line.glCode} · ${line.owner}`)} wide
        footer={edit && line && !live ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(line); setLine(null); }}>Edit budget</button> : undefined}>
        {line && (() => {
          const t = txOf(line).sort((a, b) => b.date.localeCompare(a.date));
          return (
            <>
              <Facts items={[["Annual budget", inr(line.budget, false)], ["Actual", inr(line.actual, false)], ["Committed", inr(line.committed, false)], ["Balance", inr(line.budget - line.actual - line.committed, false)],
                ["Utilised", pct(line.budget ? (line.actual / line.budget) * 100 : 0, 1)], ["Expected by now", pct(((FY_NOW + 1) / 12) * 100)],
                ...(live ? [["Budget head", line.budgetHead ?? "—"], ["Purchasing group", line.purchasingGroup || "—"], ["SAP available", inr((gst === "with" ? line.available : undefined) ?? line.budget - line.actual - line.committed, false)]] as [string, string][] : [])]} />
              <Bars height={150} series={["Actual"]} format={(n) => inr(n)} data={FY_MONTHS.map((m, i) => ({ label: m, values: [line.monthly?.[i] ?? 0] }))} />
              <h3 className="text-[14px] font-semibold">POs and invoices ({t.length})</h3>
              <DataTable fields={txnFields.map((f) => (f.key === "amount" ? { ...f, render: (x: Txn) => inr(amt(x), false) } : f))} rows={t} dense search={t.length > 10} />
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editing} title="Edit budget head" fields={fields} row={editing} onClose={() => setEditing(null)}
        onSave={(b) => { col.upsert({ ...b, monthly: editing?.monthly ?? [] }); setEditing(null); toast("Budget saved"); }} onDelete={(id) => { col.remove(id); setEditing(null); }} />
      <p className="text-[12px] text-faint">{live
        ? <>Budget, actuals, commitments and PO lines come from SAP ZALR (Non-Project, IT budget head) through the VendorGlobe API. SAP is loaded at 13:00 and 17:00; this page checks every {feed?.everyMinutes} minutes and refreshes on its own. Last load: {feed?.asOn ? date(feed.asOn) : "—"}.</>
        : <>Budgets are entered here; actuals and POs come from SAP via the ZALR report once the live feed is connected.</>}</p>
    </>
  );
}
