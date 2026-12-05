import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { Bars, Donut, Gauge, HBars } from "@/components/ui/charts";
import { FilterBar, PeriodPicker, inPeriod, periodRange, type Period } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { LiveStrip, type LiveItem } from "@/components/ui/live-strip";
import { Notice } from "@/components/ui/notice";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { hasSla, isClosed, isOpen, isOverdue, seedTickets, slaMet, type Ticket } from "@/data/tickets";
import { STREAM_TAG, streamOf, type Stream } from "@/data/ticket-stream";
import type { Field } from "@/lib/fields";
import { addDays, dateShort, iso, pct } from "@/lib/format";
import { useApp, useCollection, useSetting } from "@/lib/store";
import { api, type TicketFeedStatus } from "@/lib/api";
import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import { Alert, ArrowUpRight, CircleCheck, Clock, RefreshCw, Ticket as TicketIcon, UserRound } from "@/lib/icons";

type StatusTab = "all" | "closed" | "overdue" | "open" | "hold";
type StreamTab = "all" | Stream;
type Facet = "stream" | "tech" | "prio" | "cat" | "group" | "app";
const STATUS_LABEL: Record<StatusTab, string> = { all: "All tickets", closed: "Closed tickets", overdue: "Overdue tickets", open: "Open tickets", hold: "On hold tickets" };
const PRI_ORDER = ["Urgent", "High", "Medium", "Low"];
const PRI_TONE: Record<string, Tone> = { Urgent: "bad", High: "warn", Medium: "info", Low: "muted" };

const ts = (s: string) => (s ? new Date(s.length > 10 ? s : `${s}T12:00`).getTime() : 0);
const agoMs = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const measured = (rows: Ticket[]) => rows.filter((t) => isClosed(t) && hasSla(t)).length;
const rate = (rows: Ticket[]) => { const c = rows.filter((t) => isClosed(t) && hasSla(t)); return c.length ? (c.filter(slaMet).length / c.length) * 100 : 0; };
const rateText = (rows: Ticket[], d = 0) => (measured(rows) ? pct(rate(rows), d) : "—");
const uniq = (rows: Ticket[], k: (t: Ticket) => string | undefined) => [...new Set(rows.map(k).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
const countBy = (rows: Ticket[], k: (t: Ticket) => string) =>
  Object.entries(rows.reduce<Record<string, number>>((m, t) => ((m[k(t)] = (m[k(t)] ?? 0) + 1), m), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
const top = (d: { label: string; value: number }[], n = 6) => d.reduce<{ label: string; value: number }[]>((acc, x, i) => (i < n ? [...acc, x] : i === n ? [...acc, { label: "Other", value: x.value }] : ((acc[n]!.value += x.value), acc)), []);
function StreamTag({ t }: { t: Ticket }) {
  const tag = STREAM_TAG[streamOf(t)];
  return <span className={`mr-1.5 inline-block rounded-[5px] px-1.5 py-px align-[1px] text-[10px] font-bold tracking-[0.04em] ${tag.cls}`}>{tag.text}</span>;
}
const onHold = (t: Ticket) => t.status === "On Hold";
const byStatus = (s: StatusTab, rows: Ticket[]) => rows.filter((t) => s === "all" || (s === "closed" ? isClosed(t) : s === "overdue" ? isOverdue(t) : s === "hold" ? onHold(t) : isOpen(t)));

export default function SlaView() {
  const { edit, toast } = useApp();
  const col = useCollection<Ticket>("tickets", seedTickets);
  const live = col.source === "sql" || col.source === "live";
  const [feed, setFeed] = useState<TicketFeedStatus | null>(null);
  const [minuteNow, setMinuteNow] = useState(Date.now());
  const [syncing, setSyncing] = useState(false);
  const [target, setTarget] = useSetting("sla-target", 90);
  const [stream, setStream] = useSetting<StreamTab>("sla-stream", "all");
  const [tech, setTech] = useState("All");
  const [prio, setPrio] = useState("All");
  const [cat, setCat] = useState("All");
  const [appF, setAppF] = useState("All");
  const [grp, setGrp] = useState("All");
  const [status, setStatus] = useState<StatusTab>("all");
  const [period, setPeriod] = useState<Period>(() => periodRange("30d"));
  const [drill, setDrill] = useState<{ title: string; rows: Ticket[] } | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [editing, setEditing] = useState<Ticket | null>(null);
  const [adding, setAdding] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  /* live: poll the server's sync status; when a new sync has landed, reload tickets in place */
  const lastOk = useRef<string | null>(null);
  const refresh = col.refresh;
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const poll = async () => {
      try {
        const f = await api.ticketStatus();
        if (!alive) return;
        setFeed(f);
        if (lastOk.current && f.lastOk && f.lastOk !== lastOk.current) await refresh();
        lastOk.current = f.lastOk;
      } catch { /* server restarting: keep what we have */ }
    };
    void poll();
    const id = window.setInterval(poll, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [live, refresh]);
  useEffect(() => { const id = window.setInterval(() => setMinuteNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);

  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await api.sync("tickets");
      await refresh();
      const f = await api.ticketStatus();
      setFeed(f);
      lastOk.current = f.lastOk;
      toast(`Synced · ${r.count.toLocaleString("en-IN")} tickets`);
    } catch { toast("Sync failed: check the terminal running npm start"); }
    finally { setSyncing(false); }
  };

  const withStream = useMemo(() => col.rows.map((t) => ({ t, s: streamOf(t) })), [col.rows]);
  const technicians = useMemo(() => uniq(col.rows, (t) => t.technician), [col.rows]);
  const priorities = useMemo(() => { const p = uniq(col.rows, (t) => t.priority); return [...PRI_ORDER.filter((x) => p.includes(x)), ...p.filter((x) => !PRI_ORDER.includes(x))]; }, [col.rows]);
  const applications = useMemo(() => uniq(col.rows, (t) => t.application), [col.rows]);
  const tagged = applications.some((a) => a !== "Untagged");

  const fields: Field<Ticket>[] = useMemo(() => [
    { key: "id", label: "Request ID", aliases: ["Ticket #", "Request ID", "Ticket Id"], required: true },
    { key: "subject", label: "Subject", required: true, render: (t) => <span className="inline-block max-w-[420px] truncate align-middle"><StreamTag t={t} />{t.subject}</span> },
    { key: "technician", label: "Technician", type: "select", options: technicians, aliases: ["Ticket Owner", "Agent"] },
    { key: "group", label: "Group" },
    { key: "category", label: "Category" },
    { key: "priority", label: "Priority", type: "select", options: priorities, render: (t) => <Pill tone={PRI_TONE[t.priority] ?? "muted"}>{t.priority}</Pill> },
    { key: "status", label: "Status", type: "select", options: ["Open", "On Hold", "Closed", "Cancelled"],
      render: (t) => (isOverdue(t) ? <Pill tone="bad" dot>{isClosed(t) ? "Closed late" : "Overdue"}</Pill> : <Pill tone={isClosed(t) ? "ok" : t.status === "On Hold" ? "warn" : t.status === "Cancelled" ? "muted" : "info"} dot>{t.sdpStatus || t.status}</Pill>) },
    { key: "requester", label: "Requester", aliases: ["Requester Name"] },
    { key: "application", label: "Application", hide: !tagged },
    { key: "department", label: "Department", hide: true },
    { key: "site", label: "Site", hide: true },
    { key: "createdAt", label: "Created", aliases: ["Created Time", "Created Date"], render: (t) => dateShort(t.createdAt) },
    { key: "dueBy", label: "Due by", aliases: ["DueBy Time", "Due By Date"], render: (t) => (t.dueBy ? dateShort(t.dueBy) : <span className="text-faint">No SLA</span>) },
    { key: "closedAt", label: "Closed", aliases: ["Resolved Time", "Completed Time"], render: (t) => dateShort(t.closedAt) },
    { key: "resolutionHrs", label: "Resolution (h)", type: "number", render: (t) => (t.resolutionHrs ? t.resolutionHrs.toFixed(1) : "—") },
  ], [technicians, priorities, tagged]);

  /* 1. period → base   2. type toggle + filters → scoped (drives KPIs)   3. status toggle → view (drives charts + list)
     Filters cascade: each dropdown lists only values that exist under the OTHER selections, with counts,
     and is built from the live data, so new groups/categories from ServiceDesk appear on their own. */
  const base = useMemo(() => withStream.filter(({ t }) => inPeriod(t.createdAt, period)), [withStream, period]);
  const pass = (x: { t: Ticket; s: Stream }, except?: Facet) =>
    (except === "stream" || stream === "all" || x.s === stream) && (except === "tech" || tech === "All" || x.t.technician === tech) &&
    (except === "prio" || prio === "All" || x.t.priority === prio) && (except === "cat" || cat === "All" || x.t.category === cat) &&
    (except === "group" || grp === "All" || x.t.group === grp) && (except === "app" || appF === "All" || x.t.application === appF);
  const scoped = useMemo(() => base.filter((x) => pass(x)).map(({ t }) => t), [base, stream, tech, prio, cat, grp, appF]); // eslint-disable-line react-hooks/exhaustive-deps
  /* open tickets are a backlog: count every ticket open right now, whatever its created date (other filters still apply) */
  const backlog = useMemo(() => withStream.filter((x) => isOpen(x.t) && pass(x)).map(({ t }) => t), [withStream, stream, tech, prio, cat, grp, appF]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = useMemo(() => (status === "open" ? backlog : status === "hold" ? backlog.filter(onHold) : byStatus(status, scoped)), [status, scoped, backlog]);
  /* the status toggle narrows the dropdowns and type counts too: Open = every open ticket (any date), others = in period */
  const statusOk = (t: Ticket) => status === "all" || (status === "closed" ? isClosed(t) : status === "overdue" ? isOverdue(t) : status === "hold" ? onHold(t) : isOpen(t));
  const domain = useMemo(() => (status === "open" || status === "hold" ? withStream : base).filter((x) => statusOk(x.t)), [status, withStream, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const facet = (f: Facet, key: (t: Ticket) => string, current: string, all: string, order?: string[]) => {
    const n = new Map<string, number>();
    for (const x of domain) if (pass(x, f)) { const k = key(x.t) || "—"; n.set(k, (n.get(k) ?? 0) + 1); }
    if (current !== "All" && !n.has(current)) n.set(current, 0);
    const keys = [...n.keys()].sort((a, b) => (order ? (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) : 0) || (n.get(b)! - n.get(a)!) || a.localeCompare(b));
    const total = [...n.values()].reduce((a, b) => a + b, 0);
    return [{ value: "All", label: `${all} · ${total.toLocaleString("en-IN")}` }, ...keys.map((k) => ({ value: k, label: `${k} · ${n.get(k)!.toLocaleString("en-IN")}` }))];
  };
  const streamCounts = useMemo(() => {
    const rows = domain.filter((x) => pass(x, "stream"));
    return { all: rows.length, Application: rows.filter((x) => x.s === "Application").length, Infra: rows.filter((x) => x.s === "Infra").length, Unclassified: rows.filter((x) => x.s === "Unclassified").length };
  }, [domain, tech, prio, cat, grp, appF]); // eslint-disable-line react-hooks/exhaustive-deps

  const closed = scoped.filter(isClosed);
  const closedSla = closed.filter(hasSla);
  const met = closedSla.filter(slaMet);
  const overdue = scoped.filter(isOverdue);
  const open = backlog;
  const olderOpen = backlog.filter((t) => !inPeriod(t.createdAt, period)).length;
  const openOverdue = open.filter(isOverdue);
  const unassigned = open.filter((t) => t.technician === "Unassigned");
  const held = open.filter(onHold);
  const cancelled = scoped.filter((t) => t.status === "Cancelled");
  const slaPct = rate(scoped);
  const avgRes = closed.length ? closed.reduce((a, t) => a + t.resolutionHrs, 0) / closed.length : 0;
  const median = (() => { const xs = closed.map((t) => t.resolutionHrs).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)]! : 0; })();

  const len = Math.max(1, Math.round((new Date(period.to).getTime() - new Date(period.from).getTime()) / 86400000) + 1);
  const prevP: Period = { key: "custom", from: iso(addDays(-len, new Date(`${period.from}T12:00`))), to: iso(addDays(-1, new Date(`${period.from}T12:00`))) };
  const prevRows = withStream.filter((x) => inPeriod(x.t.createdAt, prevP) && pass(x)).map(({ t }) => t);
  const prevSla = measured(prevRows) ? rate(prevRows) : slaPct;

  /* charts follow the status toggle: SLA % for all/closed, counts for open/overdue */
  const countMode = status === "open" || status === "overdue" || status === "hold";
  const techRows = uniq(view, (t) => t.technician).map((name) => {
    const all = view.filter((t) => t.technician === name);
    const c = all.filter(isClosed);
    const m = measured(all);
    return {
      label: name, n: all.length, m, value: countMode ? all.length : rate(all), sla: m ? rate(all) : null,
      closed: c.length, open: all.filter((t) => isOpen(t) && !onHold(t)).length, hold: all.filter(onHold).length, overdue: all.filter(isOverdue).length,
      avg: c.length ? c.reduce((a, t) => a + t.resolutionHrs, 0) / c.length : null,
      sub: `${all.length} tickets${countMode ? "" : ` · ${all.filter(isOverdue).length} overdue`} · ${all.filter(isOpen).length} open${c.length ? ` · avg ${(c.reduce((a, t) => a + t.resolutionHrs, 0) / c.length).toFixed(1)} h` : ""}${!countMode && !m ? " · nothing closed to measure" : ""}`,
    };
  }).sort((a, b) => (countMode ? b.n - a.n : Number(b.m > 0) - Number(a.m > 0) || b.n - a.n));
  const groupKey = (t: Ticket) => (tagged ? t.application : t.group) || "—";
  const appRows = uniq(view, groupKey).map((a) => {
    const all = view.filter((t) => groupKey(t) === a);
    return { label: a, value: all.length, secondary: countMode ? undefined : all.filter(isClosed).length, sub: `${all.filter(isOpen).length} open · SLA ${rateText(all)} · ${all.filter(isOverdue).length} overdue` };
  }).sort((a, b) => b.value - a.value);
  const weeks = Math.min(12, Math.max(1, Math.ceil(len / 7)));
  const trend = Array.from({ length: weeks }, (_, i) => {
    const end = addDays(-(weeks - 1 - i) * 7, new Date(`${period.to}T12:00`)), start = addDays(-6, end);
    const p: Period = { key: "custom", from: iso(start), to: iso(end) };
    const inW = view.filter((t) => inPeriod(t.createdAt, p));
    return { label: dateShort(iso(start)), values: [inW.length, inW.filter(isClosed).length], note: `SLA ${rateText(inW)}`, rows: inW };
  });

  /* live ticker: newest events (raised / closed) in the current ticket type */
  const minute = Math.floor(minuteNow / 60000);
  const ticker: LiveItem[] = useMemo(() => {
    const at = minute * 60000;
    const pool = withStream.filter(({ s }) => stream === "all" || s === stream).map(({ t }) => t);
    const ev = pool.flatMap((t) => {
      const out: { at: number; item: LiveItem }[] = [];
      if (t.createdAt) out.push({ at: ts(t.createdAt), item: { key: `r${t.id}`, tone: isOverdue(t) && !isClosed(t) ? "late" : t.status === "On Hold" ? "hold" : "new", text: <><StreamTag t={t} /><b>#{t.id}</b> raised {agoMs(at - ts(t.createdAt))} · {t.group} · {t.subject.slice(0, 60)}</>, onClick: () => setTicket(t) } });
      if (t.closedAt && isClosed(t)) out.push({ at: ts(t.closedAt), item: { key: `c${t.id}`, tone: isOverdue(t) ? "late" : "done", text: <><StreamTag t={t} /><b>#{t.id}</b> closed by {t.technician} {agoMs(at - ts(t.closedAt))}{isOverdue(t) ? " · late" : " · within SLA"}</>, onClick: () => setTicket(t) } });
      return out;
    }).sort((a, b) => b.at - a.at).slice(0, 14);
    return ev.map((e) => e.item);
  }, [withStream, stream, minute]);

  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
  const active = [tech, prio, cat, grp, appF].filter((x) => x !== "All").length + (period.key !== "30d" ? 1 : 0);
  const open$ = (title: string, rows: Ticket[]) => setDrill({ title, rows });
  const pickStatus = (s: StatusTab) => setStatus(s);
  const ring = (s: StatusTab) => (status === s ? "ring-[3px] ring-accent ring-offset-2 ring-offset-bg" : "");
  const label = `${STATUS_LABEL[status]}${stream !== "all" ? ` · ${stream}` : ""}`;
  const sources = live ? [{ label: "ServiceDesk Plus API", kind: "api" as const }, ...(tagged ? [{ label: "app tags: IT Manager", kind: "api" as const }] : [])]
    : [{ label: "Sample data", kind: "pending" as const }, { label: "Excel export", kind: "excel" as const }];

  return (
    <>
      <PageHeader title="SLA %age" sub="Helpdesk tickets from ServiceDesk Plus: resolved within SLA, by technician, group and period." sources={sources}>
        <Segmented label="Ticket type" value={stream} onChange={setStream} counts={streamCounts}
          items={[{ id: "all", label: "All tickets" }, { id: "Application", label: "Application" }, { id: "Infra", label: "Infra" },
            ...(streamCounts.Unclassified || stream === "Unclassified" ? [{ id: "Unclassified" as const, label: "Unclassified" }] : [])]} />
      </PageHeader>

      {live ? (
        <LiveStrip items={ticker}
          status={(now: number) => { const nextIn = feed?.lastOk && feed.everyMinutes ? Math.max(0, ts(feed.lastOk) + feed.everyMinutes * 60000 - now) : null; return <>
            <b>{feed?.source ?? "ServiceDesk Plus"}</b> · {col.rows.length.toLocaleString("en-IN")} tickets
            {feed?.total ? <> of {feed.total.toLocaleString("en-IN")} in the helpdesk</> : null}
            {" · "}updated <b>{feed?.lastOk ? agoMs(now - ts(feed.lastOk)) : "…"}</b>
            {feed?.syncing ? <> · <b>syncing… {feed.syncing.tickets.toLocaleString("en-IN")}</b></> : nextIn !== null ? <> · next refresh in <span className="tabular-nums">{mmss(nextIn)}</span></> : null}
            {feed?.error && <span className="text-bad"> · last attempt failed: {feed.error}</span>}
          </>; }}
          actions={<button type="button" className="btn btn-sm" onClick={syncNow} disabled={syncing}><RefreshCw size={14} className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing…" : "Sync now"}</button>} />
      ) : (
        <Notice tone="warn">Showing sample tickets. To show real ServiceDesk Plus tickets, add the SDP_* keys (same as IT Manager) to backend/.env and restart with npm start. The terminal shows which settings file it read.</Notice>
      )}

      {!live && <EditTools name="Tickets" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add ticket" onImport={col.importRows} onReset={col.reset} idKey="id" />}
      <FilterBar active={active} onClear={() => { setTech("All"); setPrio("All"); setCat("All"); setGrp("All"); setAppF("All"); setPeriod(periodRange("30d")); }}>
        <PeriodPicker value={period} onChange={setPeriod} />
        <Select label="Technician" value={tech} onChange={setTech} options={facet("tech", (t) => t.technician, tech, "All technicians")} />
        <Select label="Group" value={grp} onChange={setGrp} options={facet("group", (t) => t.group ?? "", grp, "All groups")} />
        <Select label="Category" value={cat} onChange={setCat} options={facet("cat", (t) => t.category, cat, "All categories")} />
        <Select label="Priority" value={prio} onChange={setPrio} options={facet("prio", (t) => t.priority, prio, "All priorities", PRI_ORDER)} />
        {tagged && <Select label="Application" value={appF} onChange={setAppF} options={facet("app", (t) => t.application ?? "", appF, "All applications")} />}
      </FilterBar>

      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={CircleCheck} label="SLA compliance" value={slaPct} format={(n) => pct(n, 1)} delta={slaPct - prevSla} sub={closedSla.length ? `target ${target}%` : "nothing closed to measure"} onClick={() => open$("Closed within SLA", met)} />
        <KpiTile tone="sky" icon={TicketIcon} label="Tickets raised" value={scoped.length} sub={`${cancelled.length.toLocaleString("en-IN")} cancelled`} onClick={() => open$("All tickets in period", scoped)} />
        <div className={cn("grid rounded-[20px]", ring("closed"))}><KpiTile tone="mint" icon={CircleCheck} label="Closed" value={closed.length} sub={`${met.length} of ${closedSla.length} within SLA`} onClick={() => open$("Closed tickets", closed)} /></div>
        <div className={cn("grid rounded-[20px]", ring("overdue"))}><KpiTile tone="coral" icon={Alert} label="Overdue" value={overdue.length} sub={`${openOverdue.length} still open`} onClick={() => open$("Overdue (SLA breached)", overdue)} /></div>
        <KpiTile tone="lemon" icon={Clock} label="Avg resolution" value={avgRes} format={(n) => `${n.toFixed(1)} h`} sub={`median ${median.toFixed(1)} h`} onClick={() => open$("Closed tickets, slowest first", [...closed].sort((a, b) => b.resolutionHrs - a.resolutionHrs))} />
        <div className={cn("grid rounded-[20px]", ring(status === "hold" ? "hold" : "open"))}><KpiTile tone="lilac" icon={UserRound} label="Open now" value={open.length} sub={`${held.length} on hold · ${unassigned.length} unassigned${olderOpen ? ` · ${olderOpen} raised earlier` : ""}`} onClick={() => open$("Open & on hold (any date)", [...open].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))} /></div>
      </KpiRow>

      <div className="card sticky top-[60px] z-30 flex flex-wrap items-center gap-3 px-3 py-2.5">
        <span className="px-1 text-[12.5px] font-semibold text-muted">Charts and list show</span>
        <Segmented label="Ticket status" value={status} onChange={pickStatus}
          items={[{ id: "all", label: "All" }, { id: "closed", label: "Closed" }, { id: "overdue", label: "Overdue" }, { id: "open", label: "Open" }, { id: "hold", label: "On hold" }]}
          counts={{ all: scoped.length, closed: closed.length, overdue: overdue.length, open: open.length, hold: held.length }} />
        <span className="text-[12.5px] text-faint">{view.length.toLocaleString("en-IN")} {STATUS_LABEL[status].toLowerCase()}{stream !== "all" ? ` · ${stream}` : ""}</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="SLA vs target" sub={`${met.length} of ${closedSla.length} closed tickets with an SLA were resolved in time${stream !== "all" ? ` · ${stream}` : ""}`}
          action={edit ? <label className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">Target % <input type="number" className="input h-8 w-[70px]" value={target} onChange={(e) => setTarget(Number(e.target.value) || 0)} /></label> : undefined}>
          {closedSla.length ? <Gauge value={slaPct} target={target} label="Resolved within SLA" />
            : <p className="rounded-2xl bg-warn-soft p-4 text-[13px] text-warn">No closed tickets with an SLA due time in this selection, so SLA % can't be measured. Widen the period or clear filters.</p>}
          <ul className="mt-4 grid grid-cols-2 gap-1.5 text-center text-[11.5px] sm:grid-cols-4">
            {priorities.slice(0, 4).map((p) => {
              const rows = scoped.filter((t) => t.priority === p);
              return (
                <li key={p}>
                  <button type="button" onClick={() => open$(`${p} priority`, rows)} className="w-full rounded-xl bg-surface p-2 hover:bg-accent-soft">
                    <b className="block text-[14px]">{rateText(rows)}</b>
                    <span className="text-faint">{p} · {rows.length}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel className="xl:col-span-8" title={`Tickets per week · ${label}`} sub="Raised vs closed. Hover for the week's SLA, click to see the tickets.">
          <Bars data={trend} series={["Raised", "Closed"]} onBar={(d) => open$(`Week of ${d.label} · ${label}`, trend.find((w) => w.label === d.label)?.rows ?? [])} />
        </Panel>
        <Panel className="xl:col-span-6" title={countMode ? `${STATUS_LABEL[status]} by technician` : "SLA % by technician"} sub={`${techRows.length} technicians · ${label} · click a name for their tickets`} bodyClass="scroll-thin max-h-[560px] overflow-y-auto pr-1">
          {techRows.length ? (
            <ol className="grid gap-1">
              {techRows.map((r, i) => {
                const col = r.sla === null ? "var(--fg-faint)" : r.sla >= target ? "var(--accent-700)" : r.sla >= target - 10 ? "#e0a030" : "#d0644f";
                const maxN = techRows[0] ? Math.max(...techRows.map((x) => x.n)) : 1;
                const bar = countMode ? (r.n / Math.max(1, maxN)) * 100 : r.sla ?? 0;
                const chip = (label: string, v: number | string, cls: string, title: string) => <span title={title} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums", cls)}>{v}<span className="font-medium opacity-80">{label}</span></span>;
                return (
                  <li key={r.label}>
                    <button type="button" onClick={() => open$(`${r.label} · ${label}`, view.filter((t) => t.technician === r.label))} className="row-hover grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-2.5 text-left">
                      <span className="text-[12px] font-semibold text-faint">{i + 1}</span>
                      <span className="truncate text-[15.5px] font-semibold tracking-[-0.01em]">{r.label}</span>
                      <span className="rounded-lg px-2 py-0.5 text-[15px] font-bold tabular-nums" style={{ color: col, background: `color-mix(in oklab, ${col} 12%, transparent)` }} title="SLA % (closed within SLA ÷ closed with an SLA)">
                        {r.sla === null ? "—" : pct(r.sla, 1)}{countMode && <span className="ml-1 text-[11px] font-semibold text-muted">SLA</span>}
                      </span>
                      <span />
                      <span className="col-span-2 grid gap-1.5">
                        <span className="h-[5px] overflow-hidden rounded-full bg-[var(--line)]"><motion.span className="block h-full rounded-full" style={{ background: countMode ? (status === "overdue" ? "#d0644f" : "var(--accent-700)") : col }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, bar)}%` }} transition={{ duration: 0.7, delay: Math.min(i, 15) * 0.02 }} /></span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          {chip("total", r.n.toLocaleString("en-IN"), "bg-surface text-fg", "Tickets in this selection")}
                          {chip("closed", r.closed, "bg-emerald-500/12 text-emerald-700", "Closed")}
                          {chip("open", r.open, "bg-sky-500/12 text-sky-700", "Open (not on hold)")}
                          {chip("on hold", r.hold, "bg-amber-500/15 text-amber-700", "On hold / waiting")}
                          {r.overdue > 0 && chip("overdue", r.overdue, "bg-rose-500/12 text-rose-700", "SLA breached")}
                          {r.avg !== null && <span className="text-[11px] text-faint">avg {r.avg.toFixed(1)} h</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : <p className="text-[13px] text-faint">No {STATUS_LABEL[status].toLowerCase()} in this selection.</p>}
        </Panel>
        <Panel className="xl:col-span-6" title={`${tagged ? "By application" : "By group"} · ${label}`} sub={`${appRows.length} ${tagged ? "applications" : "groups"}${countMode ? "" : " · pale = raised, dark = closed"}`} bodyClass="scroll-thin max-h-[560px] overflow-y-auto pr-1">
          {appRows.length ? <HBars data={appRows} onRow={(a) => open$(`${a} · ${label}`, view.filter((t) => groupKey(t) === a))} /> : <p className="text-[13px] text-faint">Nothing to show.</p>}
        </Panel>
        <Panel className="xl:col-span-6" title={`By category · ${label}`}>
          <Donut data={top(countBy(view, (t) => t.category))} center="Tickets" onSlice={(s) => open$(`${s.label} · ${label}`, s.label === "Other" ? view.filter((t) => !top(countBy(view, (x) => x.category)).slice(0, 6).some((x) => x.label === t.category)) : view.filter((t) => t.category === s.label))} />
        </Panel>
        <Panel className="xl:col-span-6" title={`By status in ServiceDesk · ${label}`}>
          <Donut data={top(countBy(view, (t) => t.sdpStatus || t.status))} center="Tickets" onSlice={(s) => open$(`Status: ${s.label}`, view.filter((t) => (t.sdpStatus || t.status) === s.label))} />
        </Panel>
      </div>

      <div ref={listRef} className="scroll-mt-28">
        <Panel title={label} sub={`${view.length.toLocaleString("en-IN")} tickets · click a row for details`}>
          <DataTable fields={fields} rows={view} onRow={setTicket} edit={edit && !live} onEdit={setEditing} rowClass={(t) => (isOverdue(t) && isOpen(t) ? "bg-bad-soft/40" : "")} />
        </Panel>
      </div>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} wide
        sub={drill && `${drill.rows.length.toLocaleString("en-IN")} tickets · SLA ${rateText(drill.rows, 1)} · ${drill.rows.filter(isOverdue).length} overdue · ${drill.rows.filter(isOpen).length} open`}>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={setTicket} dense pageSize={50} />}
      </Sheet>
      <Sheet open={!!ticket} onClose={() => setTicket(null)} title={ticket ? <><StreamTag t={ticket} />#{ticket.id} · {ticket.subject}</> : ""} sub={ticket && `${streamOf(ticket)} · ${ticket.group} · ${ticket.category}${ticket.subcategory ? ` › ${ticket.subcategory}` : ""}`}
        footer={ticket?.url ? <a className="btn btn-primary" href={ticket.url} target="_blank" rel="noreferrer">Open in ServiceDesk Plus <ArrowUpRight size={15} /></a>
          : edit && ticket && !live ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(ticket); setTicket(null); }}>Edit ticket</button> : undefined}>
        {ticket && (
          <>
            <div className="flex flex-wrap gap-2">
              <Pill tone={PRI_TONE[ticket.priority] ?? "muted"}>{ticket.priority}</Pill>
              {!hasSla(ticket) ? <Pill>{ticket.status === "Cancelled" ? "Cancelled · not counted for SLA" : "No SLA due time"}</Pill> : isOverdue(ticket) ? <Pill tone="bad" dot>SLA breached</Pill> : isClosed(ticket) ? <Pill tone="ok" dot>Within SLA</Pill> : <Pill tone="info" dot>Within SLA so far</Pill>}
              {ticket.sdpStatus && <Pill tone="muted">{ticket.sdpStatus}</Pill>}
            </div>
            <Facts items={[["Technician", ticket.technician], ["Group", ticket.group || "—"], ["Requester", ticket.requester || "—"], ["Created", ticket.createdAt.replace("T", " ")],
              ["Due by", ticket.dueBy ? ticket.dueBy.replace("T", " ") : "—"], ["Closed", ticket.closedAt ? ticket.closedAt.replace("T", " ") : "—"], ["Resolution", ticket.resolutionHrs ? `${ticket.resolutionHrs} h` : "—"],
              ["Site", ticket.site || "—"], ["Department", ticket.department || "—"]]} />
            <p className="text-[12.5px] text-faint">{live ? "Read-only here: change tickets in ServiceDesk Plus; the scorecard picks it up on the next sync." : "Sample ticket."}</p>
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add ticket" : `Edit ${editing?.id}`} fields={fields} row={editing ?? (adding ? blank(technicians[0] ?? "") : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(t) => { col.upsert(t); setEditing(null); setAdding(false); toast("Ticket saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); toast("Ticket deleted"); }} />
    </>
  );
}
function blank(tech: string): Ticket {
  return { id: `M${Date.now().toString().slice(-6)}`, subject: "", technician: tech, requester: "", department: "", category: "Hardware", priority: "Medium", status: "Open", channel: "", createdAt: `${iso(addDays(0))}T10:00`, dueBy: `${iso(addDays(1))}T10:00`, closedAt: "", firstResponseHrs: 0, resolutionHrs: 0, group: "IT Support Team" };
}
