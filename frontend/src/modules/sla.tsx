import { useEffect, useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { Bars, Donut, Gauge, HBars } from "@/components/ui/charts";
import { FilterBar, PeriodPicker, inPeriod, periodRange, type Period } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { Notice } from "@/components/ui/notice";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { hasSla, isClosed, isOpen, isOverdue, seedTickets, slaMet, type Ticket } from "@/data/tickets";
import type { Field } from "@/lib/fields";
import { addDays, dateShort, iso, pct } from "@/lib/format";
import { useApp, useCollection, useSetting } from "@/lib/store";
import { api, type TicketFeedStatus } from "@/lib/api";
import { Alert, ArrowUpRight, CircleCheck, Clock, RefreshCw, Ticket as TicketIcon, UserRound } from "@/lib/icons";

type StatusTab = "all" | "closed" | "overdue" | "open";
const PRI_ORDER = ["Urgent", "High", "Medium", "Low"];
const PRI_TONE: Record<string, Tone> = { Urgent: "bad", High: "warn", Medium: "info", Low: "muted" };
const ago = (s: string | null | undefined) => {
  if (!s) return "never";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const measured = (rows: Ticket[]) => rows.filter((t) => isClosed(t) && hasSla(t)).length;
const rateText = (rows: Ticket[], d = 0) => (measured(rows) ? pct(rate(rows), d) : "—");
const rate = (rows: Ticket[]) => { const c = rows.filter((t) => isClosed(t) && hasSla(t)); return c.length ? (c.filter(slaMet).length / c.length) * 100 : 0; };
const uniq = (rows: Ticket[], k: (t: Ticket) => string | undefined) => [...new Set(rows.map(k).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
const countBy = (rows: Ticket[], k: (t: Ticket) => string) =>
  Object.entries(rows.reduce<Record<string, number>>((m, t) => ((m[k(t)] = (m[k(t)] ?? 0) + 1), m), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
const top = (d: { label: string; value: number }[], n = 6) => d.reduce<{ label: string; value: number }[]>((acc, x, i) => (i < n ? [...acc, x] : i === n ? [...acc, { label: "Other", value: x.value }] : ((acc[n]!.value += x.value), acc)), []);

export default function SlaView() {
  const { edit, toast } = useApp();
  const col = useCollection<Ticket>("tickets", seedTickets);
  const live = col.source === "sql" || col.source === "live";
  const [feed, setFeed] = useState<TicketFeedStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [target, setTarget] = useSetting("sla-target", 90);
  const [tech, setTech] = useState("All");
  const [prio, setPrio] = useState("All");
  const [cat, setCat] = useState("All");
  const [appF, setAppF] = useState("All");
  const [status, setStatus] = useState<StatusTab>("all");
  const [period, setPeriod] = useState<Period>(() => periodRange("30d"));
  const [drill, setDrill] = useState<{ title: string; rows: Ticket[] } | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [editing, setEditing] = useState<Ticket | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { if (live) api.ticketStatus().then(setFeed).catch(() => setFeed(null)); }, [live, col.rows]);
  const syncNow = async () => {
    setSyncing(true);
    try { const r = await api.sync("tickets"); toast(`Synced ${r.count.toLocaleString("en-IN")} tickets`); window.location.reload(); }
    catch (e) { toast(String((e as Error).message).includes("409") ? "Read-only" : "Sync failed: check IT Manager link in backend/.env"); }
    finally { setSyncing(false); }
  };

  const technicians = useMemo(() => uniq(col.rows, (t) => t.technician), [col.rows]);
  const priorities = useMemo(() => { const p = uniq(col.rows, (t) => t.priority); return [...PRI_ORDER.filter((x) => p.includes(x)), ...p.filter((x) => !PRI_ORDER.includes(x))]; }, [col.rows]);
  const categories = useMemo(() => uniq(col.rows, (t) => t.category), [col.rows]);
  const applications = useMemo(() => uniq(col.rows, (t) => t.application), [col.rows]);
  const tagged = applications.some((a) => a !== "Untagged");

  const fields: Field<Ticket>[] = useMemo(() => [
    { key: "id", label: "Request ID", aliases: ["Ticket #", "Request ID", "Ticket Id"], required: true },
    { key: "subject", label: "Subject", required: true },
    { key: "technician", label: "Technician", type: "select", options: technicians, aliases: ["Ticket Owner", "Agent"] },
    { key: "application", label: "Application" },
    { key: "category", label: "Category" },
    { key: "priority", label: "Priority", type: "select", options: priorities, render: (t) => <Pill tone={PRI_TONE[t.priority] ?? "muted"}>{t.priority}</Pill> },
    { key: "status", label: "Status", type: "select", options: ["Open", "On Hold", "Closed"],
      render: (t) => (isOverdue(t) ? <Pill tone="bad" dot>{t.status === "Closed" ? "Closed late" : "Overdue"}</Pill> : <Pill tone={t.status === "Closed" ? "ok" : t.status === "On Hold" ? "warn" : t.status === "Cancelled" ? "muted" : "info"} dot>{t.sdpStatus || t.status}</Pill>) },
    { key: "requester", label: "Requester", aliases: ["Requester Name"] },
    { key: "department", label: "Department", hide: true },
    { key: "group", label: "Group", hide: true },
    { key: "site", label: "Site", hide: true },
    { key: "createdAt", label: "Created", aliases: ["Created Time", "Created Date"], render: (t) => dateShort(t.createdAt) },
    { key: "dueBy", label: "Due by", aliases: ["DueBy Time", "Due By Date"], render: (t) => (t.dueBy ? dateShort(t.dueBy) : <span className="text-faint">No SLA</span>) },
    { key: "closedAt", label: "Closed", aliases: ["Resolved Time", "Completed Time"], render: (t) => dateShort(t.closedAt) },
    { key: "resolutionHrs", label: "Resolution (h)", type: "number", render: (t) => (t.resolutionHrs ? t.resolutionHrs.toFixed(1) : "—") },
  ], [technicians, priorities]);

  const scoped = useMemo(() => col.rows.filter((t) =>
    inPeriod(t.createdAt, period) && (tech === "All" || t.technician === tech) && (prio === "All" || t.priority === prio) &&
    (cat === "All" || t.category === cat) && (appF === "All" || t.application === appF)), [col.rows, period, tech, prio, cat, appF]);
  const byStatus = (s: StatusTab, rows = scoped) =>
    rows.filter((t) => s === "all" || (s === "closed" ? t.status === "Closed" : s === "overdue" ? isOverdue(t) : isOpen(t)));
  const shown = byStatus(status);
  const closed = scoped.filter((t) => isClosed(t));
  const closedSla = closed.filter(hasSla);
  const met = closedSla.filter(slaMet);
  const overdue = scoped.filter(isOverdue);
  const open = scoped.filter((t) => isOpen(t));
  const openOverdue = open.filter(isOverdue);
  const unassigned = open.filter((t) => t.technician === "Unassigned");
  const noSla = scoped.filter((t) => !t.dueBy);
  const cancelled = scoped.filter((t) => t.status === "Cancelled");
  const slaPct = rate(scoped);
  const avgRes = closed.length ? closed.reduce((a, t) => a + t.resolutionHrs, 0) / closed.length : 0;
  const median = (() => { const xs = closed.map((t) => t.resolutionHrs).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)]! : 0; })();

  // previous equal-length window for the trend delta
  const len = Math.max(1, Math.round((new Date(period.to).getTime() - new Date(period.from).getTime()) / 86400000) + 1);
  const prevP: Period = { key: "custom", from: iso(addDays(-len, new Date(`${period.from}T12:00`))), to: iso(addDays(-1, new Date(`${period.from}T12:00`))) };
  const prevRows = col.rows.filter((t) => inPeriod(t.createdAt, prevP) && (tech === "All" || t.technician === tech) && (appF === "All" || t.application === appF));
  const prevSla = prevRows.some((t) => isClosed(t) && hasSla(t)) ? rate(prevRows) : slaPct;

  const techRows = uniq(scoped, (t) => t.technician).map((name) => {
    const all = scoped.filter((t) => t.technician === name);
    const c = all.filter((t) => isClosed(t));
    return { label: name, value: rate(all), n: all.length, m: measured(all), sub: measured(all) ? "" : "nothing closed to measure · ", sub2: `${all.length} tickets · ${all.filter(isOverdue).length} overdue · ${all.filter((t) => isOpen(t)).length} open · avg ${(c.reduce((a, t) => a + t.resolutionHrs, 0) / Math.max(1, c.length)).toFixed(1)} h` };
  }).map(({ sub, sub2, ...x }) => ({ ...x, sub: sub + sub2 })).sort((a, b) => Number(b.m > 0) - Number(a.m > 0) || b.n - a.n).slice(0, 12);
  const groupKey = (t: Ticket) => (tagged ? t.application : t.group) || "—";
  const appRows = uniq(scoped, groupKey).map((a) => {
    const all = scoped.filter((t) => groupKey(t) === a);
    return { label: a, value: all.length, secondary: all.filter((t) => isClosed(t)).length, sub: `${all.filter((t) => isOpen(t)).length} open · SLA ${rateText(all)} · ${all.filter(isOverdue).length} overdue` };
  }).sort((a, b) => b.value - a.value).slice(0, 12);

  // weekly trend: created vs closed, max 12 buckets
  const weeks = Math.min(12, Math.max(1, Math.ceil(len / 7)));
  const trend = Array.from({ length: weeks }, (_, i) => {
    const end = addDays(-(weeks - 1 - i) * 7, new Date(`${period.to}T12:00`)), start = addDays(-6, end);
    const p: Period = { key: "custom", from: iso(start), to: iso(end) };
    const inW = scoped.filter((t) => inPeriod(t.createdAt, p));
    return { label: dateShort(iso(start)), values: [inW.length, inW.filter((t) => isClosed(t)).length], note: `SLA ${rateText(inW)}`, rows: inW };
  });
  const active = [tech, prio, cat, appF].filter((x) => x !== "All").length + (period.key !== "30d" ? 1 : 0);
  const open$ = (title: string, rows: Ticket[]) => setDrill({ title, rows });
  const sources = live
    ? [{ label: "ServiceDesk Plus API", kind: "api" as const }, ...(tagged ? [{ label: "app tags: IT Manager", kind: "api" as const }] : [])]
    : [{ label: "Sample data", kind: "pending" as const }, { label: "Excel export", kind: "excel" as const }];

  return (
    <>
      <PageHeader title="SLA %age" sub="Helpdesk tickets from ServiceDesk Plus: resolved within SLA, by technician, application and period." sources={sources}>
        <Segmented label="Ticket status" value={status} onChange={setStatus}
          items={[{ id: "all", label: "All" }, { id: "closed", label: "Closed" }, { id: "overdue", label: "Overdue" }, { id: "open", label: "Open" }]}
          counts={{ all: scoped.length, closed: closed.length, overdue: overdue.length, open: open.length }} />
      </PageHeader>

      {live ? (
        <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-[13px]">
          <span className={`h-2 w-2 rounded-full ${feed?.error ? "bg-bad" : "bg-ok"}`} />
          <span>
            {feed?.source ?? "ServiceDesk Plus"} · <b>{col.rows.length.toLocaleString("en-IN")}</b> tickets · scorecard updated <b>{ago(feed?.lastOk)}</b>
            {feed?.total ? <> · {feed.total.toLocaleString("en-IN")} in the helpdesk</> : null}
          </span>
          {feed?.error && <span className="text-bad">Last attempt failed: {feed.error}</span>}
          <button type="button" className="btn btn-sm ml-auto" onClick={syncNow} disabled={syncing}><RefreshCw size={14} className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing…" : "Sync now"}</button>
        </div>
      ) : (
        <Notice tone="warn">Showing sample tickets. To show real ServiceDesk Plus tickets, add the SDP_* keys (same as IT Manager) to backend/.env and restart with npm start. The terminal shows which settings file it read.</Notice>
      )}

      {!live && <EditTools name="Tickets" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add ticket" onImport={col.importRows} onReset={col.reset} idKey="id" />}
      <FilterBar active={active} onClear={() => { setTech("All"); setPrio("All"); setCat("All"); setAppF("All"); setPeriod(periodRange("30d")); }}>
        <Select label="Technician" value={tech} onChange={setTech} options={[{ value: "All", label: "All technicians" }, ...technicians]} />
        <PeriodPicker value={period} onChange={setPeriod} />
        {tagged && <Select label="Application" value={appF} onChange={setAppF} options={[{ value: "All", label: "All applications" }, ...applications]} />}
        <Select label="Priority" value={prio} onChange={setPrio} options={[{ value: "All", label: "All priorities" }, ...priorities]} />
        <Select label="Category" value={cat} onChange={setCat} options={[{ value: "All", label: "All categories" }, ...categories]} />
      </FilterBar>

      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={CircleCheck} label="SLA compliance" value={slaPct} format={(n) => pct(n, 1)} delta={slaPct - prevSla} sub={closedSla.length ? `target ${target}%` : "no SLA due times in this period"} onClick={() => open$("Closed within SLA", met)} />
        <KpiTile tone="sky" icon={TicketIcon} label="Tickets raised" value={scoped.length} sub={`${cancelled.length.toLocaleString("en-IN")} cancelled${noSla.length ? ` · ${noSla.length} without SLA` : ""}`} onClick={() => open$("All tickets in period", scoped)} />
        <KpiTile tone="mint" icon={CircleCheck} label="Closed" value={closed.length} sub={`${met.length} of ${closedSla.length} within SLA`} onClick={() => open$("Closed tickets", closed)} />
        <KpiTile tone="coral" icon={Alert} label="Overdue" value={overdue.length} sub={`${openOverdue.length} still open`} onClick={() => open$("Overdue (SLA breached)", overdue)} />
        <KpiTile tone="lemon" icon={Clock} label="Avg resolution" value={avgRes} format={(n) => `${n.toFixed(1)} h`} sub={`median ${median.toFixed(1)} h`} onClick={() => open$("Closed tickets, slowest first", [...closed].sort((a, b) => b.resolutionHrs - a.resolutionHrs))} />
        <KpiTile tone="lilac" icon={UserRound} label="Open now" value={open.length} sub={`${unassigned.length} unassigned`} onClick={() => open$("Open & on hold", [...open].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))} />
      </KpiRow>

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="SLA vs target" sub={`${met.length} of ${closedSla.length} closed tickets with an SLA were resolved in time`}
          action={edit ? <label className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">Target % <input type="number" className="input h-8 w-[70px]" value={target} onChange={(e) => setTarget(Number(e.target.value) || 0)} /></label> : undefined}>
          {closedSla.length ? <Gauge value={slaPct} target={target} label="Resolved within SLA" />
            : <p className="rounded-2xl bg-warn-soft p-4 text-[13px] text-warn">None of the closed tickets in this period has an SLA due time in ServiceDesk Plus, so SLA % can't be measured. Check that SLA policies are applied to requests in ServiceDesk Plus, or widen the period.</p>}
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
        <Panel className="xl:col-span-8" title="Tickets per week" sub="Raised vs closed. Hover for the week's SLA, click to see the tickets.">
          <Bars data={trend} series={["Raised", "Closed"]} onBar={(d) => open$(`Week of ${d.label}`, trend.find((w) => w.label === d.label)?.rows ?? [])} />
        </Panel>
        <Panel className="xl:col-span-6" title="SLA % by technician" sub="Busiest first. Click a technician for their tickets.">
          <HBars data={techRows} format={(n) => pct(n, 1)} max={100} tone={(v) => (v >= target ? "var(--accent-700)" : v >= target - 10 ? "#e0a030" : "#d0644f")}
            onRow={(name) => open$(`${name}: tickets`, scoped.filter((t) => t.technician === name))} />
        </Panel>
        <Panel className="xl:col-span-6" title={tagged ? "Tickets by application" : "Tickets by group"} sub={tagged ? "Tagged in IT Manager. Pale = raised, dark = closed." : "ServiceDesk Plus support group. Pale = raised, dark = closed."}>
          <HBars data={appRows} onRow={(a) => open$(`${a}: tickets`, scoped.filter((t) => groupKey(t) === a))} />
        </Panel>
        <Panel className="xl:col-span-6" title="By category">
          <Donut data={top(countBy(scoped, (t) => t.category))} center="Tickets" onSlice={(s) => open$(s.label, s.label === "Other" ? scoped.filter((t) => !top(countBy(scoped, (x) => x.category)).slice(0, 6).some((x) => x.label === t.category)) : scoped.filter((t) => t.category === s.label))} />
        </Panel>
        <Panel className="xl:col-span-6" title="By status in ServiceDesk">
          <Donut data={top(countBy(scoped, (t) => t.sdpStatus || t.status))} center="Tickets" onSlice={(s) => open$(`Status: ${s.label}`, scoped.filter((t) => (t.sdpStatus || t.status) === s.label))} />
        </Panel>
      </div>

      <Panel title={`${status === "all" ? "All" : status[0]!.toUpperCase() + status.slice(1)} tickets`} sub={`${shown.length.toLocaleString("en-IN")} tickets · click a row for details`}>
        <DataTable fields={fields} rows={shown} onRow={setTicket} edit={edit && !live} onEdit={setEditing} rowClass={(t) => (isOverdue(t) && isOpen(t) ? "bg-bad-soft/40" : "")} />
      </Panel>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} wide
        sub={drill && `${drill.rows.length.toLocaleString("en-IN")} tickets · SLA ${rateText(drill.rows, 1)} · ${drill.rows.filter(isOverdue).length} overdue · ${drill.rows.filter((t) => isOpen(t)).length} open`}>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={setTicket} dense pageSize={50} />}
      </Sheet>
      <Sheet open={!!ticket} onClose={() => setTicket(null)} title={ticket ? `#${ticket.id} · ${ticket.subject}` : ""} sub={ticket && `${ticket.category}${ticket.subcategory ? ` › ${ticket.subcategory}` : ""} · raised by ${ticket.requester || "—"}${ticket.department ? ` (${ticket.department})` : ""}`}
        footer={ticket?.url ? <a className="btn btn-primary" href={ticket.url} target="_blank" rel="noreferrer">Open in ServiceDesk Plus <ArrowUpRight size={15} /></a>
          : edit && ticket && !live ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(ticket); setTicket(null); }}>Edit ticket</button> : undefined}>
        {ticket && (
          <>
            <div className="flex flex-wrap gap-2">
              <Pill tone={PRI_TONE[ticket.priority] ?? "muted"}>{ticket.priority}</Pill>
              {!hasSla(ticket) ? <Pill>No SLA due time</Pill> : isOverdue(ticket) ? <Pill tone="bad" dot>SLA breached</Pill> : ticket.status === "Closed" ? <Pill tone="ok" dot>Within SLA</Pill> : <Pill tone="info" dot>Within SLA so far</Pill>}
              {ticket.sdpStatus && <Pill tone="muted">{ticket.sdpStatus}</Pill>}
            </div>
            <Facts items={[["Technician", ticket.technician], ["Application", ticket.application || "—"], ["Group", ticket.group || "—"], ["Created", ticket.createdAt.replace("T", " ")],
              ["Due by", ticket.dueBy ? ticket.dueBy.replace("T", " ") : "—"], ["Closed", ticket.closedAt ? ticket.closedAt.replace("T", " ") : "—"], ["Resolution", ticket.resolutionHrs ? `${ticket.resolutionHrs} h` : "—"],
              ["Site", ticket.site || "—"], ["Requester", ticket.requester || "—"]]} />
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
  return { id: `M${Date.now().toString().slice(-6)}`, subject: "", technician: tech, requester: "", department: "", category: "Hardware", priority: "Medium", status: "Open", channel: "", createdAt: `${iso(addDays(0))}T10:00`, dueBy: `${iso(addDays(1))}T10:00`, closedAt: "", firstResponseHrs: 0, resolutionHrs: 0 };
}
