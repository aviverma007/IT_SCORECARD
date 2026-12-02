import { useMemo, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { Bars, Donut, Gauge, HBars } from "@/components/ui/charts";
import { FilterBar, PeriodPicker, inPeriod, periodRange, type Period } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { isOverdue, seedTickets, SLA_HOURS, slaMet, type Ticket } from "@/data/tickets";
import { TECHNICIANS } from "@/data/common";
import type { Field } from "@/lib/fields";
import { addDays, dateShort, iso, pct } from "@/lib/format";
import { useApp, useCollection, useSetting } from "@/lib/store";
import { api } from "@/lib/api";
import { Alert, CircleCheck, Clock, Ticket as TicketIcon, Timer } from "@/lib/icons";

type StatusTab = "all" | "closed" | "overdue" | "open";
const PRI_TONE: Record<string, Tone> = { Urgent: "bad", High: "warn", Medium: "info", Low: "muted" };

const fields: Field<Ticket>[] = [
  { key: "id", label: "Ticket #", aliases: ["Ticket Id", "Request ID"], readOnly: false, required: true },
  { key: "subject", label: "Subject", required: true },
  { key: "technician", label: "Technician", type: "select", options: TECHNICIANS, aliases: ["Ticket Owner", "Agent"] },
  { key: "category", label: "Category" },
  { key: "priority", label: "Priority", type: "select", options: ["Urgent", "High", "Medium", "Low"], render: (t) => <Pill tone={PRI_TONE[t.priority]}>{t.priority}</Pill> },
  { key: "status", label: "Status", type: "select", options: ["Open", "On Hold", "Closed"],
    render: (t) => (isOverdue(t) ? <Pill tone="bad" dot>{t.status === "Closed" ? "Closed late" : "Overdue"}</Pill> : <Pill tone={t.status === "Closed" ? "ok" : "info"} dot>{t.status}</Pill>) },
  { key: "requester", label: "Requester", aliases: ["Contact Name"] },
  { key: "department", label: "Department", hide: true },
  { key: "channel", label: "Channel", hide: true },
  { key: "createdAt", label: "Created", aliases: ["Created Time"], render: (t) => dateShort(t.createdAt) },
  { key: "dueBy", label: "Due by", aliases: ["Due Date"], render: (t) => dateShort(t.dueBy) },
  { key: "closedAt", label: "Closed", aliases: ["Closed Time"], render: (t) => dateShort(t.closedAt) },
  { key: "firstResponseHrs", label: "First response (h)", type: "number", hide: true },
  { key: "resolutionHrs", label: "Resolution (h)", type: "number", render: (t) => (t.resolutionHrs ? t.resolutionHrs.toFixed(1) : "—") },
];

export default function SlaView() {
  const { edit, toast } = useApp();
  const col = useCollection<Ticket>("tickets", seedTickets);
  const [target, setTarget] = useSetting("sla-target", 90);
  const [tech, setTech] = useState("All");
  const [prio, setPrio] = useState("All");
  const [cat, setCat] = useState("All");
  const [status, setStatus] = useState<StatusTab>("all");
  const [period, setPeriod] = useState<Period>(() => periodRange("30d"));
  const [drill, setDrill] = useState<{ title: string; rows: Ticket[] } | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [editing, setEditing] = useState<Ticket | null>(null);
  const [adding, setAdding] = useState(false);

  const cats = useMemo(() => ["All", ...new Set(col.rows.map((t) => t.category))], [col.rows]);
  const scoped = useMemo(() => col.rows.filter((t) =>
    inPeriod(t.createdAt, period) && (tech === "All" || t.technician === tech) && (prio === "All" || t.priority === prio) && (cat === "All" || t.category === cat)), [col.rows, period, tech, prio, cat]);
  const byStatus = (s: StatusTab, rows = scoped) =>
    rows.filter((t) => s === "all" || (s === "closed" ? t.status === "Closed" : s === "overdue" ? isOverdue(t) : t.status !== "Closed"));
  const shown = byStatus(status);
  const closed = scoped.filter((t) => t.status === "Closed");
  const met = closed.filter(slaMet);
  const overdue = scoped.filter(isOverdue);
  const open = scoped.filter((t) => t.status !== "Closed");
  const openOverdue = open.filter(isOverdue);
  const slaPct = closed.length ? (met.length / closed.length) * 100 : 0;
  const avgRes = closed.length ? closed.reduce((a, t) => a + t.resolutionHrs, 0) / closed.length : 0;
  const avgFr = scoped.length ? scoped.reduce((a, t) => a + t.firstResponseHrs, 0) / scoped.length : 0;

  // previous equal-length window for the trend delta
  const len = Math.max(1, Math.round((new Date(period.to).getTime() - new Date(period.from).getTime()) / 86400000) + 1);
  const prevP: Period = { key: "custom", from: iso(addDays(-len, new Date(`${period.from}T12:00`))), to: iso(addDays(-1, new Date(`${period.from}T12:00`))) };
  const prevClosed = col.rows.filter((t) => inPeriod(t.createdAt, prevP) && t.status === "Closed" && (tech === "All" || t.technician === tech));
  const prevSla = prevClosed.length ? (prevClosed.filter(slaMet).length / prevClosed.length) * 100 : slaPct;

  const techRows = TECHNICIANS.map((name) => {
    const c = scoped.filter((t) => t.technician === name && t.status === "Closed");
    const all = scoped.filter((t) => t.technician === name);
    return { label: name, value: c.length ? (c.filter(slaMet).length / c.length) * 100 : 0, sub: `${all.length} tickets · ${all.filter(isOverdue).length} overdue · avg ${(c.reduce((a, t) => a + t.resolutionHrs, 0) / Math.max(1, c.length)).toFixed(1)} h` };
  }).filter((r) => r.sub[0] !== "0").sort((a, b) => b.value - a.value);

  // weekly trend: created vs closed, max 12 buckets
  const weeks = Math.min(12, Math.max(1, Math.ceil(len / 7)));
  const trend = Array.from({ length: weeks }, (_, i) => {
    const end = addDays(-(weeks - 1 - i) * 7, new Date(`${period.to}T12:00`)), start = addDays(-6, end);
    const p: Period = { key: "custom", from: iso(start), to: iso(end) };
    const inW = scoped.filter((t) => inPeriod(t.createdAt, p));
    const c = inW.filter((t) => t.status === "Closed");
    return { label: dateShort(iso(start)), values: [inW.length, c.length], note: `SLA ${pct(c.length ? (c.filter(slaMet).length / c.length) * 100 : 0)}`, rows: inW };
  });
  const donut = (key: "priority" | "category") => Object.entries(scoped.reduce<Record<string, number>>((m, t) => ((m[t[key]] = (m[t[key]] ?? 0) + 1), m), {}))
    .map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const active = [tech !== "All", prio !== "All", cat !== "All", period.key !== "30d"].filter(Boolean).length;
  const open$ = (title: string, rows: Ticket[]) => setDrill({ title, rows });

  return (
    <>
      <PageHeader title="SLA %age" sub="Helpdesk tickets from Zoho Desk: resolution within SLA, by technician and period."
        sources={[{ label: "Zoho Desk API", kind: "api" }, { label: "Excel export", kind: "excel" }]}>
        <Segmented label="Ticket status" value={status} onChange={setStatus}
          items={[{ id: "all", label: "All" }, { id: "closed", label: "Closed" }, { id: "overdue", label: "Overdue" }, { id: "open", label: "Open" }]}
          counts={{ all: scoped.length, closed: closed.length, overdue: overdue.length, open: open.length }} />
      </PageHeader>
      <EditTools name="Tickets" fields={fields} rows={col.rows} onAdd={() => setAdding(true)} addLabel="Add ticket" onImport={col.importRows} onReset={col.reset} idKey="id"
        onSync={() => api.sync("zoho").then((r) => toast(`Synced ${r.count} tickets from Zoho Desk`)).catch(() => toast("Zoho sync needs the API server (see backend/README)"))} />
      <FilterBar active={active} onClear={() => { setTech("All"); setPrio("All"); setCat("All"); setPeriod(periodRange("30d")); }}>
        <Select label="Technician" value={tech} onChange={setTech} options={[{ value: "All", label: "All technicians" }, ...TECHNICIANS.map((t) => ({ value: t, label: t }))]} />
        <PeriodPicker value={period} onChange={setPeriod} />
        <Select label="Priority" value={prio} onChange={setPrio} options={[{ value: "All", label: "All priorities" }, "Urgent", "High", "Medium", "Low"]} />
        <Select label="Category" value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: c === "All" ? "All categories" : c }))} />
      </FilterBar>

      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={CircleCheck} label="SLA compliance" value={slaPct} format={(n) => pct(n, 1)} delta={slaPct - prevSla} sub={`target ${target}%`} onClick={() => open$("Closed within SLA", met)} />
        <KpiTile tone="sky" icon={TicketIcon} label="Total tickets" value={scoped.length} sub="in period" onClick={() => open$("All tickets", scoped)} />
        <KpiTile tone="mint" icon={CircleCheck} label="Closed" value={closed.length} sub={`${met.length} within SLA`} onClick={() => open$("Closed tickets", closed)} />
        <KpiTile tone="coral" icon={Alert} label="Overdue" value={overdue.length} sub={`${openOverdue.length} still open`} onClick={() => open$("Overdue (SLA breached)", overdue)} />
        <KpiTile tone="lemon" icon={Clock} label="Avg resolution" value={avgRes} format={(n) => `${n.toFixed(1)} h`} sub="closed tickets" onClick={() => open$("Closed tickets by resolution time", [...closed].sort((a, b) => b.resolutionHrs - a.resolutionHrs))} />
        <KpiTile tone="lilac" icon={Timer} label="First response" value={avgFr} format={(n) => `${n.toFixed(1)} h`} sub={`${open.length} open now`} onClick={() => open$("Open & on hold", open)} />
      </KpiRow>

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="SLA vs target" sub={`${met.length} of ${closed.length} closed tickets resolved in time`}
          action={edit ? <label className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">Target % <input type="number" className="input h-8 w-[70px]" value={target} onChange={(e) => setTarget(Number(e.target.value) || 0)} /></label> : undefined}>
          <Gauge value={slaPct} target={target} label="Resolved within SLA" />
          <ul className="mt-4 grid grid-cols-4 gap-1.5 text-center text-[11.5px]">
            {(Object.keys(SLA_HOURS) as (keyof typeof SLA_HOURS)[]).map((p) => {
              const c = closed.filter((t) => t.priority === p);
              return (
                <li key={p} className="rounded-xl bg-surface p-2">
                  <b className="block text-[14px]">{pct(c.length ? (c.filter(slaMet).length / c.length) * 100 : 0)}</b>
                  <span className="text-faint">{p} · {SLA_HOURS[p]}h</span>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel className="xl:col-span-8" title="Tickets per week" sub="Created vs closed. Hover for the week's SLA.">
          <Bars data={trend} series={["Created", "Closed"]} onBar={(d) => open$(`Week of ${d.label}`, trend.find((w) => w.label === d.label)?.rows ?? [])} />
        </Panel>
        <Panel className="xl:col-span-5" title="SLA % by technician" sub="Click a technician to see their tickets">
          <HBars data={techRows} format={(n) => pct(n, 1)} max={100} tone={(v) => (v >= target ? "var(--accent-700)" : v >= target - 10 ? "#e0a030" : "#d0644f")}
            onRow={(name) => open$(`${name}: tickets`, scoped.filter((t) => t.technician === name))} />
        </Panel>
        <Panel className="xl:col-span-3" title="By priority">
          <Donut data={donut("priority")} center="Tickets" onSlice={(s) => open$(`${s.label} priority`, scoped.filter((t) => t.priority === s.label))} />
        </Panel>
        <Panel className="xl:col-span-4" title="By category">
          <Donut data={donut("category").reduce<{ label: string; value: number }[]>((acc, d, i) => (i < 6 ? [...acc, d] : i === 6 ? [...acc, { label: "Other", value: d.value }] : (acc[6]!.value += d.value, acc)), [])} center="Tickets" onSlice={(s) => open$(s.label, scoped.filter((t) => t.category === s.label))} />
        </Panel>
      </div>

      <Panel title={`${status === "all" ? "All" : status[0]!.toUpperCase() + status.slice(1)} tickets`} sub={`${shown.length} tickets · click a row for details`}>
        <DataTable fields={fields} rows={shown} onRow={setTicket} edit={edit} onEdit={setEditing} rowClass={(t) => (isOverdue(t) && t.status !== "Closed" ? "bg-bad-soft/40" : "")} />
      </Panel>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} tickets · SLA ${pct(drill.rows.filter((t) => t.status === "Closed").length ? (drill.rows.filter(slaMet).length / drill.rows.filter((t) => t.status === "Closed").length) * 100 : 0, 1)}`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={setTicket} dense pageSize={40} />}
      </Sheet>
      <Sheet open={!!ticket} onClose={() => setTicket(null)} title={ticket ? `${ticket.id} · ${ticket.subject}` : ""} sub={ticket && `${ticket.category} · raised by ${ticket.requester} (${ticket.department})`}
        footer={edit && ticket ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(ticket); setTicket(null); }}>Edit ticket</button> : undefined}>
        {ticket && (
          <>
            <div className="flex flex-wrap gap-2">
              <Pill tone={PRI_TONE[ticket.priority]}>{ticket.priority} · SLA {SLA_HOURS[ticket.priority]}h</Pill>
              {isOverdue(ticket) ? <Pill tone="bad" dot>SLA breached</Pill> : ticket.status === "Closed" ? <Pill tone="ok" dot>Within SLA</Pill> : <Pill tone="info" dot>{ticket.status}</Pill>}
            </div>
            <Facts items={[["Technician", ticket.technician], ["Channel", ticket.channel], ["Created", ticket.createdAt.replace("T", " ")], ["Due by", ticket.dueBy.replace("T", " ")],
              ["Closed", ticket.closedAt ? ticket.closedAt.replace("T", " ") : "—"], ["First response", `${ticket.firstResponseHrs} h`], ["Resolution", ticket.resolutionHrs ? `${ticket.resolutionHrs} h` : "—"],
              ["Department", ticket.department], ["Requester", ticket.requester]]} />
            <p className="text-[12.5px] text-faint">Tickets sync from Zoho Desk every 15 minutes. Manual edits here are kept as overrides.</p>
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add ticket" : `Edit ${editing?.id}`} fields={fields} row={editing ?? (adding ? blank() : null)}
        onClose={() => { setEditing(null); setAdding(false); }} onSave={(t) => { col.upsert(t); setEditing(null); setAdding(false); toast("Ticket saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); toast("Ticket deleted"); }} />
    </>
  );
}
function blank(): Ticket {
  const now = `${iso(addDays(0))}T10:00`;
  return { id: `ZD-M${Date.now().toString().slice(-5)}`, subject: "", technician: TECHNICIANS[0]!, requester: "", department: "", category: "Hardware", priority: "Medium", status: "Open", channel: "Portal", createdAt: now, dueBy: `${iso(addDays(1))}T10:00`, closedAt: "", firstResponseHrs: 0, resolutionHrs: 0 };
}
