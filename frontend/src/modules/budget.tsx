import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { LiveStrip, type LiveItem } from "@/components/ui/live-strip";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page";
import { itemV, Panel, Pill, Progress, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { FY_LABEL, seedBudget, seedTxns, type BudgetLine, type Txn } from "@/data/zalr";
import type { Field } from "@/lib/fields";
import { dateShort, inr } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { api, type ZalrStatus } from "@/lib/api";
import { cn } from "@/lib/utils";
import { RefreshCw, Search } from "@/lib/icons";

/* IT budget control: same KPIs and rules as DASHBOARD_SWD → Cost → Non-Project, Department = IT.
   Utilisation = assigned ÷ budget · critical > 95% · actual = PO + non-PO · PO position from PO lines. */
const NAVY = "#14213D", TEAL = "#0E7490", GOLD = "#B8893C", GREEN = "#1BAF7A", RED = "#c0392b", AMBER = "#EDA100", VIOLET = "#6b4fa0";
const ST_COL: Record<string, string> = { healthy: GREEN, watch: AMBER, critical: RED, nobudget: "#8a94a6" };
const ST_LBL: Record<string, string> = { healthy: "Healthy (<80%)", watch: "Watch (80–95%)", critical: "Critical (>95%)", nobudget: "No budget" };
const statusOf = (b: number, u: number) => (b <= 0 ? "nobudget" : u / b > 0.95 ? "critical" : u / b > 0.8 ? "watch" : "healthy");
const pctOf = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const fM = (n: number) => inr(n);
const ts = (s?: string | null) => (s ? new Date(s).getTime() : 0);
const ago = (ms: number) => (ms < 60_000 ? "just now" : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min ago` : ms < 86_400_000 ? `${Math.round(ms / 3_600_000)} h ago` : `${Math.round(ms / 86_400_000)} d ago`);
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const FY_START = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04`; })();
const monKey = (iso: string) => (iso.slice(0, 7) < FY_START ? "0000" : iso.slice(0, 7));
const monLbl = (k: string) => (k === "0000" ? "Prior" : new Date(`${k}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" }));
const isPoLine = (t: Txn) => t.ord !== undefined || t.type === "PO" || t.type === "PO delivered";
const TXN_TONE: Record<string, Tone> = { PO: "warn", "PO delivered": "ok", Invoice: "ok", "Non-PO actual": "info" };
const TXN_LABEL: Record<string, string> = { PO: "Open PO", "PO delivered": "PO delivered", Invoice: "Actual (PO)", "Non-PO actual": "Actual (non-PO)" };

interface Vals { budget: number; assigned: number; actual: number; commit: number; avail: number; po: number; nonpo: number }
const ZERO: Vals = { budget: 0, assigned: 0, actual: 0, commit: 0, avail: 0, po: 0, nonpo: 0 };
/** one WBS in the chosen GST view (sample data has no basic columns: falls back sensibly) */
function vals(l: BudgetLine, gst: boolean): Vals {
  const budget = (gst ? l.budget : l.budgetBasic ?? l.budget) || 0;
  const actual = (gst ? l.actual : l.actualBasic ?? l.actual) || 0;
  const commit = (gst ? l.committed : l.committedBasic ?? l.committed) || 0;
  const assigned = (gst ? l.assigned : l.assignedBasic ?? l.assigned) ?? actual + commit;
  const avail = (gst ? l.available : l.availableBasic ?? l.available) ?? budget - assigned;
  const po = (gst ? l.po : l.poBasic ?? l.po) ?? actual;
  return { budget, assigned, actual, commit, avail, po, nonpo: actual - po };
}
const sumV = (list: Vals[]) => list.reduce((s, v) => ({ budget: s.budget + v.budget, assigned: s.assigned + v.assigned, actual: s.actual + v.actual, commit: s.commit + v.commit, avail: s.avail + v.avail, po: s.po + v.po, nonpo: s.nonpo + v.nonpo }), { ...ZERO });
const ordOf = (t: Txn, gst: boolean) => (t.ord !== undefined ? (gst ? t.ordGst ?? t.ord : t.ord) : t.amount);
const delOf = (t: Txn, gst: boolean) => (t.ord !== undefined ? (gst ? t.delGst ?? t.del ?? 0 : t.del ?? 0) : t.type === "PO" ? 0 : t.amount);
const amtOf = (t: Txn, gst: boolean) => (gst ? t.amount : t.amountBasic ?? t.amount);

function UtilPill({ p, has }: { p: number; has: boolean }) {
  const st = has ? statusOf(100, p) : "nobudget";
  return <span className="inline-block min-w-[46px] rounded-md px-2 py-0.5 text-center text-[11px] font-extrabold" style={{ background: `${ST_COL[st]}22`, color: ST_COL[st] }}>{has ? `${p.toFixed(0)}%` : "—"}</span>;
}

function GlassKpi({ k, v, sub, c, onClick, i }: { k: string; v: string; sub: string; c: [string, string]; onClick: () => void; i: number }) {
  return (
    <motion.button type="button" onClick={onClick} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.5 }} whileHover={{ y: -3 }}
      className="relative overflow-hidden rounded-[16px] p-4 text-left text-white" title={`${k}: ${v} · ${sub}`}
      style={{ background: `linear-gradient(150deg, ${c[0]} 0%, ${c[1]} 100%)`, boxShadow: "inset 0 1px 0 rgba(255,255,255,.45), 0 10px 24px rgba(20,33,61,.28), 0 2px 6px rgba(20,33,61,.18)", border: "1px solid rgba(255,255,255,.3)" }}>
      <span aria-hidden className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10 blur-[2px]" />
      <span className="block text-[10px] font-extrabold uppercase tracking-[1.4px] text-white/85">{k}</span>
      <span className="mt-1.5 block whitespace-nowrap font-serif text-[27px] font-bold leading-tight [text-shadow:0_2px_4px_rgba(0,0,0,.25)]">{v}</span>
      <span className="mt-1.5 block truncate text-[10.5px] font-semibold text-white/80">{sub}</span>
    </motion.button>
  );
}
function LineKpi({ k, v, s, col, onClick }: { k: string; v: string; s: string; col: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="card p-3.5 text-left transition-transform enabled:hover:-translate-y-0.5" style={{ borderLeft: `6px solid ${col}` }} title={`${k}: ${v} · ${s}`}>
      <span className="block whitespace-nowrap font-serif text-[21px] font-bold leading-none">{v}</span>
      <span className="mt-1.5 block text-[9.5px] font-extrabold uppercase tracking-[1.1px] text-muted">{k}</span>
      <span className="mt-0.5 block truncate text-[10.5px] text-faint">{s}</span>
    </button>
  );
}

/** Stacked monthly bars (actual PO · actual non-PO · open commitment) with the cumulative line on the right axis. */
function TrendChart({ data, onMonth }: { data: [string, { po: number; np: number; cm: number }][]; onMonth: (k: string) => void }) {
  const W = 760, H = 270, L = 48, Rr = 54, T = 14, B = 30, iw = W - L - Rr, ih = H - T - B;
  if (!data.length) return <p className="py-10 text-center text-[13px] text-faint">No postings or open POs in this selection.</p>;
  const mx = Math.max(...data.map(([, e]) => Math.max(0, e.po) + Math.max(0, e.np) + e.cm), 1);
  let run = 0; const cum = data.map(([, e]) => (run += e.po + e.np + e.cm));
  const mc = Math.max(...cum, 1);
  const bw = Math.min(46, (iw / data.length) * 0.62), x = (i: number) => L + (iw / data.length) * (i + 0.5);
  const y = (v: number) => T + ih - (Math.max(0, v) / mx) * ih, yc = (v: number) => T + ih - (Math.max(0, v) / mc) * ih;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Actual and commitment by month">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}><line x1={L} x2={W - Rr} y1={T + ih * (1 - f)} y2={T + ih * (1 - f)} stroke="var(--line)" strokeDasharray={f ? "3 4" : ""} />
          <text x={L - 6} y={T + ih * (1 - f) + 3} textAnchor="end" className="fill-[var(--fg-faint)] text-[9px]">{fM(mx * f).replace("₹", "")}</text>
          <text x={W - Rr + 6} y={T + ih * (1 - f) + 3} className="fill-[var(--fg-faint)] text-[9px]">{fM(mc * f).replace("₹", "")}</text></g>
      ))}
      {data.map(([k, e], i) => {
        const p = Math.max(0, e.po), n = Math.max(0, e.np);
        return (
          <g key={k} className="cursor-pointer" onClick={() => onMonth(k)}>
            <title>{`${monLbl(k)}\nActual PO ${fM(e.po)}\nActual non-PO ${fM(e.np)}\nOpen commitment ${fM(e.cm)}`}</title>
            <rect x={x(i) - bw / 2 - 4} y={T} width={bw + 8} height={ih} fill="transparent" />
            <motion.rect initial={{ height: 0, y: T + ih }} animate={{ height: y(0) - y(p), y: y(p) }} transition={{ duration: 0.7, delay: i * 0.03 }} x={x(i) - bw / 2} width={bw} fill={TEAL} rx={2} />
            <motion.rect initial={{ height: 0, y: T + ih }} animate={{ height: y(0) - y(n), y: y(p + n) }} transition={{ duration: 0.7, delay: i * 0.03 }} x={x(i) - bw / 2} width={bw} fill={VIOLET} />
            <motion.rect initial={{ height: 0, y: T + ih }} animate={{ height: y(0) - y(e.cm), y: y(p + n + e.cm) }} transition={{ duration: 0.7, delay: i * 0.03 }} x={x(i) - bw / 2} width={bw} fill={AMBER} rx={2} />
            <text x={x(i)} y={H - 10} textAnchor="middle" className="fill-[var(--fg-muted)] text-[10px] font-semibold">{monLbl(k)}</text>
          </g>
        );
      })}
      <motion.polyline initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1 }} fill="none" stroke={NAVY} strokeWidth={2} points={cum.map((c, i) => `${x(i)},${yc(c)}`).join(" ")} className="dark:stroke-white" />
      {cum.map((c, i) => <circle key={i} cx={x(i)} cy={yc(c)} r={3.5} fill="var(--card)" stroke={NAVY} strokeWidth={1.6} className="dark:stroke-white" />)}
    </svg>
  );
}

function Donut({ segs, center, sub, size = 190, stroke = 30, onSeg }: { segs: [string, number, string][]; center: string; sub: string; size?: number; stroke?: number; onSeg?: (k: string) => void }) {
  const R = (size - stroke) / 2 - 4, C = 2 * Math.PI * R, tot = Math.max(segs.reduce((s, x) => s + Math.max(0, x[1]), 0), 1);
  let off = 0;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }} className="flex-none">
      {segs.map(([k, v, c]) => { const d = (Math.max(0, v) / tot) * C, o = off; off += d;
        return <motion.circle key={k} cx={size / 2} cy={size / 2} r={R} fill="none" stroke={c} strokeWidth={stroke} transform={`rotate(-90 ${size / 2} ${size / 2})`} className={onSeg ? "cursor-pointer" : ""}
          initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${d} ${C - d}` }} strokeDashoffset={-o} transition={{ duration: 0.9 }} onClick={() => onSeg?.(k)}><title>{`${k}: ${Math.round((Math.max(0, v) / tot) * 100)}%`}</title></motion.circle>; })}
      <text x={size / 2} y={size / 2 - 2} textAnchor="middle" className="fill-[var(--fg)] font-serif text-[19px] font-bold">{center}</text>
      <text x={size / 2} y={size / 2 + 14} textAnchor="middle" className="fill-[var(--fg-faint)] text-[7.5px] tracking-[0.6px]">{sub}</text>
    </svg>
  );
}

function GroupTable({ title, sub, label, data, onRow }: { title: string; sub: string; label: string; data: { k: string; n: number; v: Vals }[]; onRow: (k: string) => void }) {
  const tot = sumV(data.map((d) => d.v));
  const th = "sticky top-0 z-[1] whitespace-nowrap bg-surface px-2 py-2 text-[10px] font-bold uppercase tracking-[.8px] text-muted";
  return (
    <Panel title={<>{title} <span className="text-[11px] font-semibold text-muted">{sub}</span></>} sub={`${data.length} ${label.toLowerCase()} · click a row to filter`}>
      <div className="scroll-thin max-h-[330px] overflow-auto">
        <table className="w-full min-w-[620px] border-collapse text-[12.5px]">
          <thead><tr><th className={cn(th, "text-left")}>#</th><th className={cn(th, "text-left")}>{label}</th>{["Budget", "Actual cost", "Commitment", "Assigned", "Available", "Utilization"].map((h) => <th key={h} className={cn(th, "text-right")}>{h}</th>)}</tr></thead>
          <tbody>{data.map((d, i) => (
            <tr key={d.k} onClick={() => onRow(d.k)} className="row-hover cursor-pointer border-b border-[var(--line)]">
              <td className="px-2 py-1.5 text-faint">{i + 1}</td>
              <td className="max-w-[220px] truncate px-2 py-1.5 font-bold" title={d.k}>{d.k}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fM(d.v.budget)}</td><td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fM(d.v.actual)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums" style={{ color: AMBER }}>{fM(d.v.commit)}</td><td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fM(d.v.assigned)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: d.v.avail < 0 ? RED : GREEN }}>{fM(d.v.avail)}</td>
              <td className="px-2 py-1.5 text-right"><UtilPill p={pctOf(d.v.assigned, d.v.budget)} has={d.v.budget > 0} /></td>
            </tr>))}</tbody>
          <tfoot><tr className="sticky bottom-0 bg-surface font-extrabold">
            <td className="border-t-2 border-[var(--line)] px-2 py-2" /><td className="border-t-2 border-[var(--line)] px-2 py-2">Total</td>
            {[tot.budget, tot.actual, tot.commit, tot.assigned, tot.avail].map((v, i) => <td key={i} className="whitespace-nowrap border-t-2 border-[var(--line)] px-2 py-2 text-right tabular-nums">{fM(v)}</td>)}
            <td className="border-t-2 border-[var(--line)] px-2 py-2 text-right"><UtilPill p={pctOf(tot.assigned, tot.budget)} has={tot.budget > 0} /></td>
          </tr></tfoot>
        </table>
      </div>
    </Panel>
  );
}

export default function BudgetView() {
  const { toast, edit } = useApp();
  const col = useCollection<BudgetLine>("budget", seedBudget);
  const txns = useCollection<Txn>("budget_txn", seedTxns);
  const [feed, setFeed] = useState<ZalrStatus | null>(null);
  const live = !!feed?.live;
  const [gstMode, setGstMode] = useState<"basic" | "with">("basic");
  const gst = gstMode === "with";
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("All");
  const [plant, setPlant] = useState("All");
  const [head, setHead] = useState("All");
  const [line, setLine] = useState<BudgetLine | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: BudgetLine[] } | null>(null);
  const [tdrill, setTdrill] = useState<{ title: string; rows: Txn[] } | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "sap">("");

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
      } catch { /* API offline */ }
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

  /* filters (cascading, like the Cost banner) */
  const key = (l: BudgetLine) => l.wbs ?? l.category;
  const companyOf = (l: BudgetLine) => l.company || l.owner || "—";
  const plantOf = (l: BudgetLine) => l.plant || l.costCenter || "—";
  const headOf = (l: BudgetLine) => l.budgetHead || "IT budget";
  const hay = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of col.rows) m.set(key(l), `${l.wbs ?? ""} ${l.glCode} ${l.category} ${headOf(l)}`.toLowerCase());
    for (const t of txns.rows) { const k = t.wbs ?? t.category; m.set(k, `${m.get(k) ?? ""} ${t.vendor}`.toLowerCase()); }
    return m;
  }, [col.rows, txns.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  type F = "company" | "plant" | "head";
  const pass = (l: BudgetLine, except?: F) => (!q.trim() || (hay.get(key(l)) ?? "").includes(q.trim().toLowerCase())) &&
    (except === "company" || company === "All" || companyOf(l) === company) && (except === "plant" || plant === "All" || plantOf(l) === plant) && (except === "head" || head === "All" || headOf(l) === head);
  const opts = (f: F, get: (l: BudgetLine) => string, all: string) => {
    const n = new Map<string, number>();
    for (const l of col.rows) if (pass(l, f)) n.set(get(l), (n.get(get(l)) ?? 0) + 1);
    return [{ value: "All", label: all }, ...[...n.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ value: k, label: `${k} · ${c}` }))];
  };
  const wbsList = col.rows.filter((l) => pass(l));
  const scope = new Set(wbsList.map(key));
  const budgeted = wbsList.filter((l) => l.hasBudget !== false);
  const V = (l: BudgetLine) => vals(l, gst);
  const T = sumV(wbsList.map(V));
  const atRisk = budgeted.filter((l) => statusOf(V(l).budget, V(l).assigned) === "critical");
  const poRows = txns.rows.filter((t) => isPoLine(t) && scope.has(t.wbs ?? t.category));
  const posts = txns.rows.filter((t) => !isPoLine(t) && scope.has(t.wbs ?? t.category));
  const ord = poRows.reduce((s, t) => s + ordOf(t, gst), 0), del = poRows.reduce((s, t) => s + delOf(t, gst), 0), still = ord - del;
  const pos = new Set(poRows.map((t) => t.poNo)).size, vendN = new Set(poRows.map((t) => t.vendor).filter(Boolean)).size;
  const grp = (get: (l: BudgetLine) => string) => {
    const m = new Map<string, Vals[]>();
    for (const l of budgeted) (m.get(get(l)) ?? m.set(get(l), []).get(get(l))!).push(V(l));
    return [...m.entries()].map(([k, l]) => ({ k, n: l.length, v: sumV(l) })).sort((a, b) => b.v.assigned - a.v.assigned);
  };
  const byCompany = grp(companyOf), byHead = grp(headOf);
  const trend = useMemo(() => {
    const m = new Map<string, { po: number; np: number; cm: number }>();
    const g = (k: string) => m.get(k) ?? m.set(k, { po: 0, np: 0, cm: 0 }).get(k)!;
    for (const t of posts) if (t.date) { const e = g(monKey(t.date)); if (t.type === "Invoice") e.po += amtOf(t, gst); else e.np += amtOf(t, gst); }
    for (const t of poRows) if (t.date) { const s = ordOf(t, gst) - delOf(t, gst); if (s > 0) g(monKey(t.date)).cm += s; }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [posts, poRows, gst]); // eslint-disable-line react-hooks/exhaustive-deps
  const byStatus = new Map<string, BudgetLine[]>();
  for (const l of wbsList) { const st = l.hasBudget === false ? "nobudget" : statusOf(V(l).budget, V(l).assigned); (byStatus.get(st) ?? byStatus.set(st, []).get(st)!).push(l); }
  const top10 = [...budgeted].sort((a, b) => V(b).assigned - V(a).assigned).slice(0, 10);
  const mxU = Math.max(...top10.map((l) => Math.max(V(l).assigned, V(l).budget)), 1);
  const txFor = (l: BudgetLine) => txns.rows.filter((t) => (t.wbs ?? t.category) === key(l));
  const gl = gst ? "with GST" : "excl GST";
  const asOn = feed?.asOn ? new Date(feed.asOn).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : null;

  const fields: Field<BudgetLine>[] = [
    { key: "category", label: "WBS description" }, { key: "glCode", label: "WBS" }, { key: "owner", label: "Company", render: (l) => companyOf(l) },
    { key: "budget", label: "Budget", align: "right", render: (l) => fM(V(l).budget) }, { key: "actual", label: "Actual cost", align: "right", render: (l) => fM(V(l).actual) },
    { key: "committed", label: "Commitment", align: "right", render: (l) => <span style={{ color: AMBER }}>{fM(V(l).commit)}</span> },
    { key: "assigned", label: "Assigned", align: "right", render: (l) => fM(V(l).assigned) },
    { key: "available", label: "Available", align: "right", render: (l) => <b style={{ color: V(l).avail < 0 ? RED : GREEN }}>{fM(V(l).avail)}</b> },
    { key: "util" as keyof BudgetLine & string, label: "Utilization", align: "right", render: (l) => <UtilPill p={pctOf(V(l).assigned, V(l).budget)} has={l.hasBudget !== false && V(l).budget > 0} /> },
  ];
  const txnFields: Field<Txn>[] = [
    { key: "category", label: "WBS" }, { key: "poNo", label: "PO / doc no." }, { key: "date", label: "Date", render: (t) => (t.date ? dateShort(t.date) : "—") }, { key: "vendor", label: "Vendor" },
    { key: "description", label: "Description", render: (t) => <span className="inline-block max-w-[300px] truncate align-middle">{t.description}</span> },
    { key: "type", label: "Type", render: (t) => <Pill tone={TXN_TONE[t.type] ?? "muted"}>{TXN_LABEL[t.type] ?? t.type}</Pill> },
    { key: "amount", label: "Amount", align: "right", render: (t) => fM(isPoLine(t) ? ordOf(t, gst) : amtOf(t, gst)) },
    { key: "stillToDeliver", label: "Still to deliver", align: "right", render: (t) => (isPoLine(t) ? fM(ordOf(t, gst) - delOf(t, gst)) : "—") },
  ];
  const ticker: LiveItem[] = useMemo(() => [...txns.rows].filter((t) => t.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18).map((t) => ({
    key: t.id, tone: t.type === "PO" ? "hold" : t.type === "Non-PO actual" ? "new" : "done",
    text: <><b>{TXN_LABEL[t.type] ?? t.type}</b> {fM(isPoLine(t) ? ordOf(t, gst) : amtOf(t, gst))} · {t.vendor || "—"} · {t.category} · {dateShort(t.date)}</>,
    onClick: () => { const l = col.rows.find((x) => key(x) === (t.wbs ?? t.category)); if (l) setLine(l); },
  })), [txns.rows, gst]); // eslint-disable-line react-hooks/exhaustive-deps

  const glass: [string, string, string, [string, string], () => void][] = [
    ["Approved budget", fM(T.budget), `across ${budgeted.length} WBS elements`, ["#1c3f6e", "#0f2547"], () => setDrill({ title: "All IT WBS", rows: budgeted })],
    ["Actual cost", fM(T.actual), `${pctOf(T.actual, T.budget).toFixed(0)}% of budget · PO ${fM(T.po)} + non-PO ${fM(T.nonpo)}`, ["#1a7f9c", "#0e5468"], () => setTdrill({ title: "Actual postings", rows: posts })],
    ["Open commitment", fM(T.commit), `${pctOf(T.commit, T.budget).toFixed(0)}% of budget`, ["#c99a3a", "#96691c"], () => setTdrill({ title: "Open POs (still to deliver)", rows: poRows.filter((t) => ordOf(t, gst) - delOf(t, gst) > 0.5) })],
    ["Available budget", fM(T.avail), `${pctOf(T.avail, T.budget).toFixed(0)}% of budget${asOn ? ` · as on ${asOn.split(",")[0]}` : ""}`, ["#1e9a6c", "#0f6647"], () => setDrill({ title: "Lowest available first", rows: [...budgeted].sort((a, b) => V(a).avail - V(b).avail) })],
    ["Utilization", `${pctOf(T.assigned, T.budget).toFixed(1)}%`, `${atRisk.length} WBS critical (>95%) · click → drill`, atRisk.length ? ["#c0392b", "#7e1f14"] : ["#6b4fa0", "#3f2a73"], () => setDrill({ title: "Critical WBS (>95% utilised)", rows: atRisk })],
  ];

  return (
    <>
      <PageHeader title="IT budget control" sub={`${FY_LABEL} · Department IT · ${budgeted.length} WBS · ${pos} POs · ${poRows.length} PO lines${asOn ? ` · data as on ${asOn}` : ""}`}
        sources={[{ label: live ? "Live from SAP (ZALR)" : "Sample data", kind: live ? "api" : "pending" }]}>
        <Segmented label="Values" value={gstMode} onChange={setGstMode} items={[{ id: "basic", label: "Excl GST" }, { id: "with", label: "With GST" }]} />
      </PageHeader>

      {feed?.enabled && (
        <LiveStrip items={ticker}
          status={(now: number) => {
            const next = feed.lastCheck ? Math.max(0, ts(feed.lastCheck) + feed.everyMinutes * 60_000 - now) : null;
            return <>
              <b>SAP ZALR</b> via VendorGlobe API · {live ? <>{col.rows.length} IT WBS · {txns.rows.length.toLocaleString("en-IN")} PO lines &amp; postings</> : "waiting for the first load"}
              {asOn && <> · SAP data as on <b>{asOn}</b></>}{feed.lastCheck && <> · checked {ago(now - ts(feed.lastCheck))}</>}
              {feed.syncing ? <> · <b>loading…</b></> : next !== null ? <> · next check in <span className="tabular-nums">{mmss(next)}</span></> : null}
              {feed.error && <span className="text-bad"> · {feed.error}</span>}
            </>;
          }}
          actions={<div className="flex gap-2">
            <button type="button" className="btn btn-sm" onClick={checkNow} disabled={!!busy}><RefreshCw size={14} className={busy === "check" ? "animate-spin" : ""} /> {busy === "check" ? "Checking…" : "Check now"}</button>
            {edit && <button type="button" className="btn btn-sm btn-ghost" onClick={fromSap} disabled={!!busy} title="Ask the VendorGlobe API to load ZALR from SAP now">Load from SAP now</button>}
          </div>} />
      )}
      {feed?.enabled && !live && <Notice tone="warn">Showing sample figures until the first ZALR load arrives{feed.error ? `: ${feed.error}` : "."}</Notice>}

      <FilterBar active={[company, plant, head].filter((x) => x !== "All").length + (q ? 1 : 0)} onClear={() => { setQ(""); setCompany("All"); setPlant("All"); setHead("All"); }}>
        <label className="relative w-[230px]"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="WBS code or vendor…" className="h-9 w-full rounded-full bg-surface pl-8 pr-3 text-[13px] outline-none focus:shadow-[0_0_0_2px_var(--accent-400)]" /></label>
        <Select label="Company" value={company} onChange={setCompany} options={opts("company", companyOf, "All companies")} />
        <Select label="Plant" value={plant} onChange={setPlant} options={opts("plant", plantOf, "All plants")} />
        <Select label="Cost head" value={head} onChange={setHead} options={opts("head", headOf, "All cost heads")} />
      </FilterBar>

      {/* Row 1 · budget control */}
      <motion.div variants={itemV} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {glass.map(([k, v, sub, c, go], i) => <GlassKpi key={k} k={k} v={v} sub={sub} c={c} onClick={go} i={i} />)}
      </motion.div>
      {/* Row 2 · PO vs non-PO actual and PO position */}
      <motion.div variants={itemV} className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <LineKpi k="Actual — PO" v={fM(T.po)} s={`${pctOf(T.po, T.actual).toFixed(0)}% · goods receipts against POs`} col={TEAL} onClick={() => setTdrill({ title: "Actual against POs (goods receipts)", rows: posts.filter((t) => t.type === "Invoice") })} />
        <LineKpi k="Actual — Non-PO" v={fM(T.nonpo)} s={`${pctOf(T.nonpo, T.actual).toFixed(0)}% · salaries, fees, reimbursements`} col={VIOLET} onClick={() => setTdrill({ title: "Actual without a PO", rows: posts.filter((t) => t.type !== "Invoice") })} />
        <LineKpi k={`PO ordered (${gl})`} v={fM(ord)} s={`${pos} POs · ${poRows.length} lines`} col={NAVY} onClick={() => setTdrill({ title: "All PO lines", rows: poRows })} />
        <LineKpi k="Delivered" v={fM(del)} s={`${ord > 0 ? ((del / ord) * 100).toFixed(1) : "—"}% of ordered`} col={GOLD} onClick={() => setTdrill({ title: "Delivered PO lines", rows: poRows.filter((t) => delOf(t, gst) > 0) })} />
        <LineKpi k="Still to deliver" v={fM(still)} s="open PO value" col={AMBER} onClick={() => setTdrill({ title: "Still to deliver", rows: poRows.filter((t) => ordOf(t, gst) - delOf(t, gst) > 0.5) })} />
        <LineKpi k="Vendors in scope" v={String(vendN)} s={`${wbsList.length} WBS in scope`} col={GREEN} onClick={() => setTdrill({ title: "PO lines by vendor", rows: [...poRows].sort((a, b) => a.vendor.localeCompare(b.vendor)) })} />
      </motion.div>

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-5" title={`Budget breakup (${gl})`} sub="Distribution of approved budget: actual cost, open commitment and available">
          <div className="flex flex-wrap items-center justify-center gap-6 py-2">
            <Donut center={fM(T.budget)} sub="APPROVED BUDGET" segs={[["Actual cost", T.actual, TEAL], ["Open commitment", T.commit, AMBER], ["Available budget", T.avail, GREEN]]}
              onSeg={(k) => (k === "Actual cost" ? setTdrill({ title: "Actual postings", rows: posts }) : k === "Open commitment" ? setTdrill({ title: "Open POs", rows: poRows.filter((t) => ordOf(t, gst) - delOf(t, gst) > 0.5) }) : setDrill({ title: "Available budget", rows: [...budgeted].sort((a, b) => V(b).avail - V(a).avail) }))} />
            <div className="grid grid-cols-[12px_auto_auto_auto] items-center gap-x-3 gap-y-2.5 text-[12.5px]">
              {([["Actual cost", T.actual, TEAL], ["Open commitment", T.commit, AMBER], ["Available budget", T.avail, GREEN]] as const).map(([k, v, c]) => (
                <span key={k} className="contents"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} /><span>{k}</span><b className="text-right tabular-nums">{fM(v)}</b>
                  <span className="rounded-md px-1.5 py-0.5 text-center text-[11px] font-bold" style={{ background: `${c}22`, color: c }}>{pctOf(v, T.budget).toFixed(1)}%</span></span>
              ))}
            </div>
          </div>
        </Panel>
        <Panel className="xl:col-span-7" title="Actual & commitment trend" sub={<><span style={{ color: TEAL }}>■</span> actual PO · <span style={{ color: VIOLET }}>■</span> actual non-PO (posting month) · <span style={{ color: AMBER }}>■</span> open commitment (PO month) · ━ cumulative (right axis) · click a month</>}>
          <TrendChart data={trend} onMonth={(k) => setTdrill({ title: `${monLbl(k)}: postings and open POs`, rows: [...posts.filter((t) => t.date && monKey(t.date) === k), ...poRows.filter((t) => t.date && monKey(t.date) === k && ordOf(t, gst) - delOf(t, gst) > 0.5)] })} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <GroupTable title="Company-wise budget overview" sub={`(${gl})`} label="Company" data={byCompany} onRow={(k) => setCompany(k)} />
        <GroupTable title="Cost head-wise analysis" sub={`(${gl})`} label="Cost head" data={byHead} onRow={(k) => setHead(k)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Budget health: WBS count by status" sub="Utilised ÷ approved budget per WBS · click a status">
          <div className="flex flex-wrap items-center justify-center gap-6 py-2">
            <Donut size={170} stroke={26} center={String(wbsList.length)} sub="WBS" segs={["healthy", "watch", "critical", "nobudget"].filter((k) => byStatus.get(k)?.length).map((k) => [ST_LBL[k]!, byStatus.get(k)!.length, ST_COL[k]!])}
              onSeg={(lbl) => { const k = Object.keys(ST_LBL).find((x) => ST_LBL[x] === lbl)!; setDrill({ title: lbl, rows: byStatus.get(k) ?? [] }); }} />
            <div className="grid grid-cols-[12px_auto_auto] items-center gap-x-3 gap-y-2 text-[12.5px]">
              {["healthy", "watch", "critical", "nobudget"].filter((k) => byStatus.get(k)?.length).map((k) => (
                <button key={k} type="button" onClick={() => setDrill({ title: ST_LBL[k]!, rows: byStatus.get(k)! })} className="contents text-left">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: ST_COL[k] }} /><span className="hover:underline">{ST_LBL[k]}</span><b className="text-right">{byStatus.get(k)!.length}</b>
                </button>
              ))}
            </div>
          </div>
        </Panel>
        <Panel title="Top 10 WBS by utilization" sub="Red = utilised · grey = approved budget · click a WBS" bodyClass="scroll-thin max-h-[300px] overflow-y-auto pr-1">
          <div className="grid gap-2">{top10.map((l) => { const v = V(l); return (
            <button key={key(l)} type="button" onClick={() => setLine(l)} className="row-hover grid gap-1 rounded-lg px-1 py-1 text-left">
              <span className="flex justify-between gap-2 text-[12px]"><b className="truncate">{l.wbs ?? l.glCode} <span className="font-normal text-muted">{l.category}</span></b><b className="flex-none text-muted">{fM(v.assigned)}</b></span>
              <span className="relative h-2 overflow-hidden rounded bg-[var(--line)]">
                <motion.span className="absolute inset-y-0 left-0 rounded bg-[#c9c5b8]" initial={{ width: 0 }} animate={{ width: `${(v.budget / mxU) * 100}%` }} transition={{ duration: 0.8 }} />
                <motion.span className="absolute inset-y-0 left-0 rounded" style={{ background: RED }} initial={{ width: 0 }} animate={{ width: `${(v.assigned / mxU) * 100}%` }} transition={{ duration: 0.8, delay: 0.1 }} />
              </span>
            </button>); })}</div>
        </Panel>
      </div>

      <Panel title="IT WBS" sub={`${wbsList.length} WBS · ${gl} · click a row for its POs and postings`}>
        <DataTable fields={fields} rows={[...wbsList].sort((a, b) => V(b).assigned - V(a).assigned)} onRow={setLine} />
      </Panel>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} WBS · ${fM(sumV(drill.rows.map(V)).budget)} budget`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(l) => { setDrill(null); setLine(l); }} dense />}
      </Sheet>
      <Sheet open={!!tdrill} onClose={() => setTdrill(null)} title={tdrill?.title ?? ""} sub={tdrill && `${tdrill.rows.length} lines · ${gl}`} wide>
        {tdrill && <DataTable fields={txnFields} rows={[...tdrill.rows].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} dense />}
      </Sheet>
      <Sheet open={!!line} onClose={() => setLine(null)} title={line?.category ?? ""} sub={line && `WBS ${line.wbs ?? line.glCode} · ${companyOf(line)} · ${plantOf(line)}`} wide>
        {line && (() => {
          const v = V(line), t = txFor(line), pl = t.filter(isPoLine), ac = t.filter((x) => !isPoLine(x));
          return (
            <>
              <Facts items={[["Budget", fM(v.budget)], ["Actual cost", fM(v.actual)], ["Commitment", fM(v.commit)], ["Assigned", fM(v.assigned)], ["Available", fM(v.avail)],
                ["Utilization", `${pctOf(v.assigned, v.budget).toFixed(1)}%`], ["Actual PO", fM(v.po)], ["Actual non-PO", fM(v.nonpo)], ["Cost head", headOf(line)]]} />
              <div className="flex items-center gap-3 text-[12px]"><span className="w-28 text-muted">Utilised</span><Progress value={pctOf(v.assigned, v.budget)} className="flex-1" tone={pctOf(v.assigned, v.budget) > 95 ? "bad" : pctOf(v.assigned, v.budget) > 80 ? "warn" : undefined} /><b>{pctOf(v.assigned, v.budget).toFixed(0)}%</b></div>
              <h3 className="text-[14px] font-semibold">PO lines ({pl.length})</h3>
              <DataTable fields={txnFields.filter((f) => f.key !== "category")} rows={[...pl].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} dense search={pl.length > 10} />
              <h3 className="text-[14px] font-semibold">Actual postings ({ac.length})</h3>
              <DataTable fields={txnFields.filter((f) => f.key !== "category" && f.key !== "stillToDeliver")} rows={[...ac].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} dense search={ac.length > 10} />
            </>
          );
        })()}
      </Sheet>
      <p className="text-[12px] text-faint">{live
        ? <>Same figures as the Smartworld dashboard's Cost → Non-Project page with Department = IT: SAP ZALR through the VendorGlobe API (loaded at 13:00 and 17:00). This page checks every {feed?.everyMinutes} minutes and updates itself. Utilization = assigned ÷ budget.</>
        : <>Sample figures. The live feed from SAP ZALR fills this page once the VendorGlobe API answers.</>}</p>
    </>
  );
}
