import { useMemo, useState } from "react";
import { Bars, Donut, HBars } from "@/components/ui/charts";
import { DataTable } from "@/components/ui/data-table";
import { EditDialog } from "@/components/ui/edit-dialog";
import { FilterBar, PeriodPicker, inPeriod, periodRange, type Period } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { EditTools, PageHeader } from "@/components/ui/page";
import { Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { seedMeetings, seedRequirements, type Meeting, type Requirement, type ReqStatus } from "@/data/stakeholders";
import { APPS, DEPARTMENTS } from "@/data/common";
import type { Field } from "@/lib/fields";
import { date, daysTo, isoIn, pct, TODAY } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { uid } from "@/lib/utils";
import { CircleCheck, Clock, Handshake, Activity, Plus, Users } from "@/lib/icons";

const RS: ReqStatus[] = ["Open", "In progress", "Done", "Rejected"];
const RT: Record<ReqStatus, Tone> = { Open: "bad", "In progress": "warn", Done: "ok", Rejected: "muted" };
const took = (r: Requirement) => (r.closedOn ? Math.max(0, daysTo(r.closedOn) - daysTo(r.raisedOn)) : NaN);

const mFields: Field<Meeting>[] = [
  { key: "date", label: "Date", type: "date", required: true }, { key: "application", label: "Application", type: "select", options: APPS },
  { key: "department", label: "Department", type: "select", options: DEPARTMENTS }, { key: "stakeholders", label: "Stakeholders" },
  { key: "mode", label: "Mode", type: "select", options: ["In person", "Teams", "Site visit"] }, { key: "agenda", label: "Agenda" }, { key: "notes", label: "Minutes / notes", type: "textarea", hide: true },
];
const rFields: Field<Requirement>[] = [
  { key: "text", label: "Requirement", required: true }, { key: "application", label: "Application", type: "select", options: APPS }, { key: "raisedBy", label: "Raised by" },
  { key: "priority", label: "Priority", type: "select", options: ["High", "Medium", "Low"] },
  { key: "status", label: "Status", type: "select", options: RS, render: (r) => <Pill tone={RT[r.status]} dot>{r.status}</Pill> },
  { key: "raisedOn", label: "Raised on", type: "date" }, { key: "closedOn", label: "Sorted on", type: "date" },
  { key: "days" as keyof Requirement & string, label: "Days taken", readOnly: true, align: "right", render: (r) => (Number.isFinite(took(r)) ? `${took(r)} d` : <span className="text-faint">{-daysTo(r.raisedOn)} d open</span>) },
  { key: "resolution", label: "How it was sorted", type: "textarea" }, { key: "meetingId", label: "Meeting ID", hide: true },
];

export default function StakeholdersView() {
  const { edit, toast } = useApp();
  const meetings = useCollection<Meeting>("meetings", seedMeetings);
  const reqs = useCollection<Requirement>("requirements", seedRequirements);
  const [tab, setTab] = useState<"meetings" | "requirements">("meetings");
  const [app, setApp] = useState("All");
  const [dept, setDept] = useState("All");
  const [status, setStatus] = useState("All");
  const [period, setPeriod] = useState<Period>(() => periodRange("fytd"));
  const [selId, setSelId] = useState<string | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: Requirement[] } | null>(null);
  const [mDrill, setMDrill] = useState<{ title: string; rows: Meeting[]; byDept?: boolean } | null>(null);
  const [editM, setEditM] = useState<Meeting | null>(null);
  const [addM, setAddM] = useState(false);
  const [editR, setEditR] = useState<Requirement | null>(null);

  const apps = useMemo(() => ["All", ...new Set(meetings.rows.map((m) => m.application))], [meetings.rows]);
  const ms = meetings.rows.filter((m) => inPeriod(m.date, period) && (app === "All" || m.application === app) && (dept === "All" || m.department === dept)).sort((a, b) => b.date.localeCompare(a.date));
  const mIds = new Set(ms.map((m) => m.id));
  const rs = reqs.rows.filter((r) => mIds.has(r.meetingId) && (status === "All" || r.status === status));
  const allR = reqs.rows.filter((r) => mIds.has(r.meetingId));
  const done = allR.filter((r) => r.status === "Done");
  const pending = allR.filter((r) => r.status === "Open" || r.status === "In progress");
  const avgDays = done.length ? done.reduce((a, r) => a + took(r), 0) / done.length : 0;
  const sel = meetings.rows.find((m) => m.id === selId) ?? null;
  const byApp = [...new Set(ms.map((m) => m.application))].map((a) => { const x = allR.filter((r) => r.application === a); return { label: a, value: x.length, secondary: x.filter((r) => r.status === "Done").length, sub: `${ms.filter((m) => m.application === a).length} meetings · ${x.filter((r) => r.status === "Done").length} sorted · ${x.filter((r) => r.status === "Open" || r.status === "In progress").length} pending` }; }).sort((a, b) => b.value - a.value);
  const months = Array.from({ length: 6 }, (_, i) => new Date(TODAY.getFullYear(), TODAY.getMonth() - 5 + i, 1, 12));

  return (
    <>
      <PageHeader title="Stakeholder management" sub="Meetings with application stakeholders, the requirements they raised, and how fast we sorted them." sources={[{ label: "Manual entry", kind: "manual" }, { label: "Excel", kind: "excel" }]}>
        <Segmented label="View" value={tab} onChange={setTab} items={[{ id: "meetings", label: "Meetings" }, { id: "requirements", label: "Requirements" }]} counts={{ meetings: ms.length, requirements: allR.length }} />
      </PageHeader>
      {tab === "meetings"
        ? <EditTools name="Meetings" fields={mFields} rows={meetings.rows} onAdd={() => setAddM(true)} addLabel="Log meeting" onImport={meetings.importRows} onReset={() => { meetings.reset(); reqs.reset(); }} />
        : <EditTools name="Requirements" fields={rFields} rows={reqs.rows} onImport={reqs.importRows} onReset={() => { meetings.reset(); reqs.reset(); }} />}
      <FilterBar active={[app, dept, status].filter((x) => x !== "All").length + (period.key !== "fytd" ? 1 : 0)} onClear={() => { setApp("All"); setDept("All"); setStatus("All"); setPeriod(periodRange("fytd")); }}>
        <Select label="Application" value={app} onChange={setApp} options={apps.map((a) => ({ value: a, label: a === "All" ? "All applications" : a }))} />
        <Select label="Department" value={dept} onChange={setDept} options={[{ value: "All", label: "All departments" }, ...DEPARTMENTS]} />
        <PeriodPicker value={period} onChange={setPeriod} keys={["30d", "90d", "qtd", "fytd", "all", "custom"]} />
        <Select label="Requirement status" value={status} onChange={setStatus} options={[{ value: "All", label: "All requirement statuses" }, ...RS]} />
      </FilterBar>
      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={Handshake} label="Meetings held" value={ms.length} sub={`${new Set(ms.map((m) => m.application)).size} applications`} onClick={() => setMDrill({ title: "Meetings held", rows: ms })} />
        <KpiTile tone="sky" icon={Users} label="Departments met" value={new Set(ms.map((m) => m.department)).size} sub={`${new Set(ms.map((m) => m.stakeholders)).size} stakeholder groups`} onClick={() => setMDrill({ title: "Meetings by department", rows: [...ms].sort((a, b) => a.department.localeCompare(b.department)), byDept: true })} />
        <KpiTile tone="lilac" icon={Activity} label="Requirements raised" value={allR.length} sub={`${(allR.length / Math.max(1, ms.length)).toFixed(1)} per meeting`} onClick={() => setDrill({ title: "All requirements", rows: allR })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Sorted" value={(done.length / Math.max(1, allR.length)) * 100} format={(n) => pct(n)} sub={`${done.length} of ${allR.length} done`} onClick={() => setDrill({ title: "Sorted requirements", rows: done })} />
        <KpiTile tone="coral" icon={Clock} label="Pending" value={pending.length} sub={`${pending.filter((r) => -daysTo(r.raisedOn) > 30).length} older than 30 days`} onClick={() => setDrill({ title: "Pending requirements", rows: [...pending].sort((a, b) => a.raisedOn.localeCompare(b.raisedOn)) })} />
        <KpiTile tone="lemon" icon={Clock} label="Avg time to sort" value={avgDays} format={(n) => `${n.toFixed(1)} d`} sub="raised → done" onClick={() => setDrill({ title: "Sorted, slowest first", rows: [...done].sort((a, b) => took(b) - took(a)) })} />
      </KpiRow>
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-6" title="Requirements by application" sub="Pale bar = raised, dark = sorted">
          <HBars data={byApp} onRow={(a) => setDrill({ title: a, rows: allR.filter((r) => r.application === a) })} />
        </Panel>
        <Panel className="xl:col-span-3" title="Requirement status">
          <Donut center="Raised" data={RS.map((s) => ({ label: s, value: allR.filter((r) => r.status === s).length, color: { Open: "#d0644f", "In progress": "#e0a030", Done: "var(--accent-700)", Rejected: "#8d9a92" }[s] })).filter((d) => d.value)}
            onSlice={(s) => setDrill({ title: s.label, rows: allR.filter((r) => r.status === s.label) })} />
        </Panel>
        <Panel className="xl:col-span-3" title="Meetings per month">
          <Bars height={170} series={["Meetings"]} data={months.map((d) => ({ label: new Intl.DateTimeFormat("en-IN", { month: "short" }).format(d), values: [meetings.rows.filter((m) => { const x = new Date(m.date); return x.getMonth() === d.getMonth() && x.getFullYear() === d.getFullYear() && (app === "All" || m.application === app); }).length] }))} />
        </Panel>
      </div>
      {tab === "meetings" ? (
        <Panel title="Meetings" sub="Click a meeting to see its requirements">
          <ul className="grid gap-2.5 md:grid-cols-2">
            {ms.map((m) => {
              const x = reqs.rows.filter((r) => r.meetingId === m.id);
              const d = x.filter((r) => r.status === "Done").length;
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => setSelId(m.id)} className="row-hover flex w-full items-center gap-3 rounded-2xl p-3.5 text-left shadow-[inset_0_0_0_1px_var(--line)]">
                    <span className="grid h-12 w-12 flex-none place-content-center rounded-xl bg-accent-soft text-center leading-none text-accent-ink"><b className="text-[16px]">{new Date(m.date).getDate()}</b><small className="text-[10px] font-bold uppercase">{new Intl.DateTimeFormat("en-IN", { month: "short" }).format(new Date(m.date))}</small></span>
                    <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{m.application} · {m.agenda}</b><span className="block truncate text-[12px] text-faint">{m.stakeholders} · {m.department} · {m.mode}</span></span>
                    <span className="grid justify-items-end gap-1"><Pill tone={d === x.length && x.length ? "ok" : "warn"}>{d}/{x.length} sorted</Pill></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : (
        <Panel title="Requirements" sub={`${rs.length} requirements`}><DataTable fields={rFields} rows={rs} edit={edit} onEdit={setEditR} onRow={(r) => setSelId(r.meetingId)} /></Panel>
      )}
      <Sheet open={!!mDrill} onClose={() => setMDrill(null)} title={mDrill?.title ?? ""} sub={mDrill && `${mDrill.rows.length} meetings`} wide>
        {mDrill && (mDrill.byDept
          ? Object.entries(mDrill.rows.reduce<Record<string, Meeting[]>>((g, m) => ((g[m.department] ??= []).push(m), g), {})).map(([d, list]) => (
              <section key={d} className="grid gap-2">
                <h3 className="text-[14px] font-semibold">{d} <span className="font-normal text-faint">· {list.length} meetings · {reqs.rows.filter((r) => list.some((m) => m.id === r.meetingId)).length} requirements</span></h3>
                <DataTable fields={mFields} rows={list} dense search={false} onRow={(m) => { setMDrill(null); setSelId(m.id); }} />
              </section>
            ))
          : <DataTable fields={mFields} rows={mDrill.rows} dense onRow={(m) => { setMDrill(null); setSelId(m.id); }} />)}
      </Sheet>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} requirements`} wide>
        {drill && <DataTable fields={rFields} rows={drill.rows} dense onRow={(r) => { setDrill(null); setSelId(r.meetingId); }} />}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSelId(null)} title={sel ? `${sel.application} · ${date(sel.date)}` : ""} sub={sel && `${sel.agenda}`} wide
        footer={edit && sel ? (
          <>
            <button type="button" className="btn" onClick={() => setEditR({ id: uid("RQ"), meetingId: sel.id, application: sel.application, text: "", raisedBy: sel.stakeholders.split(",")[0] ?? "", priority: "Medium", status: "Open", raisedOn: sel.date, closedOn: "", resolution: "" })}><Plus size={15} /> Add requirement</button>
            <button type="button" className="btn btn-primary" onClick={() => setEditM(sel)}>Edit meeting</button>
          </>
        ) : undefined}>
        {sel && (() => {
          const x = reqs.rows.filter((r) => r.meetingId === sel.id);
          return (
            <>
              <Facts items={[["Stakeholders", sel.stakeholders], ["Department", sel.department], ["Mode", sel.mode], ["Requirements", String(x.length)], ["Sorted", `${x.filter((r) => r.status === "Done").length}`], ["Pending", `${x.filter((r) => r.status === "Open" || r.status === "In progress").length}`]]} />
              {sel.notes && <p className="rounded-2xl bg-surface p-3.5 text-[13px]">{sel.notes}</p>}
              <ul className="grid gap-2.5">
                {x.map((r) => (
                  <li key={r.id} className="rounded-2xl p-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
                    <div className="flex flex-wrap items-center gap-2"><b className="flex-1 font-semibold">{r.text}</b><Pill tone={RT[r.status]} dot>{r.status}</Pill><Pill>{r.priority}</Pill>
                      {edit && <button type="button" className="btn btn-sm" onClick={() => setEditR(r)}>Edit</button>}</div>
                    <p className="mt-1.5 text-[12.5px] text-muted">Raised by {r.raisedBy} on {date(r.raisedOn)}{r.closedOn ? ` · sorted on ${date(r.closedOn)} (${took(r)} days)` : ` · open for ${-daysTo(r.raisedOn)} days`}</p>
                    {r.resolution && <p className="mt-1.5 rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] text-accent-ink"><b>How:</b> {r.resolution}</p>}
                  </li>
                ))}
              </ul>
            </>
          );
        })()}
      </Sheet>
      <EditDialog open={!!editM || addM} title={addM ? "Log meeting" : "Edit meeting"} fields={mFields}
        row={editM ?? (addM ? { id: uid("MT"), date: isoIn(0), application: app === "All" ? APPS[0]! : app, department: "", stakeholders: "", mode: "In person", agenda: "", notes: "" } : null)}
        onClose={() => { setEditM(null); setAddM(false); }} onSave={(m) => { meetings.upsert(m); setEditM(null); setAddM(false); toast("Meeting saved"); }} onDelete={(id) => { meetings.remove(id); setEditM(null); setSelId(null); }} />
      <EditDialog open={!!editR} title="Requirement" fields={rFields} row={editR} onClose={() => setEditR(null)}
        onSave={(r) => { reqs.upsert({ ...r, closedOn: (r.status === "Done" || r.status === "Rejected") && !r.closedOn ? isoIn(0) : r.closedOn }); setEditR(null); toast("Requirement saved"); }} onDelete={(id) => { reqs.remove(id); setEditR(null); }} />
    </>
  );
}
