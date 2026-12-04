import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { motion } from "motion/react";
import { DataTable } from "@/components/ui/data-table";
import { Donut, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { exportXlsx } from "@/components/ui/excel-import";
import { FilterBar } from "@/components/ui/filter-bar";
import { KpiRow, KpiTile } from "@/components/ui/kpi-tile";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page";
import { CALM, Empty, itemV, Panel, Pill, Progress, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { APP_STATUSES, HOSTINGS, IN_PROGRESS, PRIORITIES, seedApps, STATUS_LABEL, ticketMatcher, USER_APP_ALIASES, type AppRec, type AppStatus, type AppUser } from "@/data/apps";
import { isOpen, seedTickets, type Ticket } from "@/data/tickets";
import type { Field } from "@/lib/fields";
import { coerce } from "@/lib/fields";
import { date, dateShort, num, pct, TODAY } from "@/lib/format";
import { useApp, useCollection } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AppLogo, uploadLogos, useLogos } from "@/lib/logos";
import { Activity, AppWindow, ArrowUpRight, CircleCheck, Download, FileSpreadsheet, Image as ImageIcon, Pencil, Plus, RotateCcw, Ticket as TicketIcon, Users, Wrench } from "@/lib/icons";

const TONE: Record<AppStatus, Tone> = { live: "ok", uat: "info", testing: "info", development: "accent", planning: "muted", maintenance: "warn", "on-hold": "warn", retired: "muted" };
const COLOR: Record<AppStatus, string> = { live: "var(--accent-700)", uat: "#3b6fd6", testing: "#6f8fe0", development: "var(--accent-400)", planning: "#8d9a92", maintenance: "#e0a030", "on-hold": "#d0644f", retired: "#b8c0bb" };
type Side = "all" | "in-house" | "vendor";
type Facet = "side" | "status" | "cat" | "dept" | "owner" | "hosting";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
const utilPct = (a: AppRec) => (a.seats ? (a.activeUsers / a.seats) * 100 : 0);
const d30 = new Date(TODAY.getTime() - 29 * 864e5).toISOString().slice(0, 10);

/* Workbook columns (IT Manager "Application details") → fields. Header matching ignores case and punctuation. */
const fields: Field<AppRec>[] = [
  { key: "name", label: "Name", required: true },
  { key: "code", label: "Code" },
  { key: "source", label: "In-house / vendor", type: "select", options: ["in-house", "vendor"] },
  { key: "status", label: "Status", type: "select", options: [...APP_STATUSES], render: (a) => <Pill tone={TONE[a.status] ?? "muted"} dot>{STATUS_LABEL[a.status] ?? a.status}</Pill> },
  { key: "category", label: "Category" },
  { key: "department", label: "Department" },
  { key: "owner", label: "Owner" },
  { key: "priority", label: "Priority", type: "select", options: [...PRIORITIES], hide: true },
  { key: "tagline", label: "Tagline", hide: true },
  { key: "description", label: "Description", type: "textarea", hide: true },
  { key: "url", label: "Link / URL", aliases: ["URL", "Link"], hide: true },
  { key: "hosting", label: "Hosting", type: "select", options: HOSTINGS.filter(Boolean), hide: true },
  { key: "vendor", label: "Vendor", hide: true },
  { key: "seats", label: "Licensed seats", type: "number", aliases: ["Seats"] },
  { key: "activeUsers", label: "Active users", type: "number" },
  { key: "version", label: "Version", hide: true },
  { key: "techStack", label: "Tech stack", hide: true },
  { key: "startDate", label: "Start date", type: "date", hide: true },
  { key: "goLiveDate", label: "Go-live date", type: "date", aliases: ["Go live date"] },
  { key: "ticketKeywords", label: "Ticket keywords", hide: true },
];

/** Reads the IT Manager workbook (.xlsb / .xlsx / .csv): the Applications sheet and, if present, the App users sheet. */
function readWorkbook(buf: ArrayBuffer) {
  const wb = XLSX.read(buf, { cellDates: true });
  const sheets = wb.SheetNames.map((n) => ({ n, rows: XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[n]!, { defval: "" }) }));
  const headers = (rows: Record<string, unknown>[]) => new Set(Object.keys(rows[0] ?? {}).map(norm));
  const appsSheet = sheets.find((s) => { const h = headers(s.rows); return h.has("name") && (h.has("inhousevendor") || h.has("status")); });
  const usersSheet = sheets.find((s) => { const h = headers(s.rows); return h.has("application") && (h.has("email") || h.has("name")); });
  const apps: AppRec[] = (appsSheet?.rows ?? []).map((r) => {
    const o: Record<string, unknown> = {};
    for (const [h, v] of Object.entries(r)) {
      const f = fields.find((x) => [x.key, x.label, ...(x.aliases ?? [])].some((k) => norm(k) === norm(h)));
      if (f) o[f.key] = coerce(f.type, v);
    }
    const name = String(o.name ?? "").trim();
    const src = String(o.source ?? "").toLowerCase().includes("vendor") ? "vendor" : "in-house";
    const st = String(o.status ?? "").toLowerCase().replace(/\s+/g, "-");
    return {
      ...seedApps()[0]!, ...o, name, source: src,
      status: (APP_STATUSES as readonly string[]).includes(st) ? st : "live",
      code: String(o.code || slug(name)), id: String(o.code || slug(name)),
      seats: Number(o.seats) || 0, activeUsers: Number(o.activeUsers) || 0,
    } as AppRec;
  }).filter((a) => a.name);
  const users: AppUser[] = [];
  for (const r of usersSheet?.rows ?? []) {
    const get = (k: string) => String(Object.entries(r).find(([h]) => norm(h) === k)?.[1] ?? "").trim();
    for (const appName of get("application").split(/[,;]+/).map((x) => x.trim()).filter(Boolean)) {
      const application = USER_APP_ALIASES[appName.toLowerCase()] ?? appName;
      const email = get("email");
      users.push({ id: `${slug(application)}|${(email || get("name")).toLowerCase()}`, application, name: get("name"), email, department: get("department"), role: get("licencerole") || appName });
    }
  }
  return { apps, users, appsSheet: appsSheet?.n, usersSheet: usersSheet?.n };
}

export default function AppsView() {
  const { edit, toast } = useApp();
  const col = useCollection<AppRec>("applications", seedApps);
  const users = useCollection<AppUser>("app_users", () => []);
  const tickets = useCollection<Ticket>("tickets", seedTickets);
  const sample = col.source === "sample" || (col.rows.length > 0 && col.rows.every((a) => seedApps().some((s) => s.id === a.id)));
  const [side, setSide] = useState<Side>("all");
  const [status, setStatus] = useState("All");
  const [cat, setCat] = useState("All");
  const [dept, setDept] = useState("All");
  const [owner, setOwner] = useState("All");
  const [hosting, setHosting] = useState("All");
  const [sel, setSel] = useState<AppRec | null>(null);
  const [drill, setDrill] = useState<{ title: string; rows: AppRec[] } | null>(null);
  const [editing, setEditing] = useState<AppRec | null>(null);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof readWorkbook> & { file: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const logos = useLogos();
  const onLogos = async (files: File[]) => {
    try { const n = await uploadLogos(files); toast(`Saved ${n} logos`); }
    catch (e) { toast((e as Error).message); }
  };

  /* helpdesk tickets per application (same idea as IT Manager's tagging: app name + ticket keywords) */
  const perApp = useMemo(() => {
    const match = ticketMatcher(col.rows);
    const m = new Map<string, Ticket[]>();
    for (const t of tickets.rows) { const id = match(t); if (id) (m.get(id) ?? m.set(id, []).get(id)!).push(t); }
    return m;
  }, [col.rows, tickets.rows]);
  const tk = (a: AppRec) => { const all = perApp.get(a.id) ?? []; return { all, open: all.filter(isOpen), last30: all.filter((t) => t.createdAt.slice(0, 10) >= d30) }; };
  const usersOf = useMemo(() => {
    const m = new Map<string, AppUser[]>();
    for (const u of users.rows) { const k = norm(u.application); (m.get(k) ?? m.set(k, []).get(k)!).push(u); }
    return m;
  }, [users.rows]);
  const licUsers = (a: AppRec) => usersOf.get(norm(a.name)) ?? [];
  const otherLicences = useMemo(() => {
    const names = new Set(col.rows.map((a) => norm(a.name)));
    return [...usersOf.entries()].filter(([k]) => !names.has(k)).map(([, list]) => ({ label: list[0]!.application, value: list.length })).sort((a, b) => b.value - a.value);
  }, [usersOf, col.rows]);

  /* cascading filters: every list only shows values present under the other selections */
  const pass = (a: AppRec, except?: Facet) =>
    (except === "side" || side === "all" || a.source === side) && (except === "status" || status === "All" || a.status === status) &&
    (except === "cat" || cat === "All" || a.category === cat) && (except === "dept" || dept === "All" || a.department === dept) &&
    (except === "owner" || owner === "All" || (a.owner || "—") === owner) && (except === "hosting" || hosting === "All" || (a.hosting || "—") === hosting);
  const rows = col.rows.filter((a) => pass(a));
  const facet = (f: Facet, key: (a: AppRec) => string, current: string, all: string, label?: (v: string) => string) => {
    const n = new Map<string, number>();
    for (const a of col.rows) if (pass(a, f)) { const k = key(a) || "—"; n.set(k, (n.get(k) ?? 0) + 1); }
    if (current !== "All" && !n.has(current)) n.set(current, 0);
    const total = [...n.values()].reduce((x, y) => x + y, 0);
    return [{ value: "All", label: `${all} · ${total}` }, ...[...n.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([k, c]) => ({ value: k, label: `${label ? label(k) : k} · ${c}` }))];
  };
  const sideCounts = { all: col.rows.filter((a) => pass(a, "side")).length, "in-house": col.rows.filter((a) => pass(a, "side") && a.source === "in-house").length, vendor: col.rows.filter((a) => pass(a, "side") && a.source === "vendor").length };

  const mine = rows.filter((a) => a.source === "in-house").sort((a, b) => APP_STATUSES.indexOf(a.status) - APP_STATUSES.indexOf(b.status) || a.name.localeCompare(b.name));
  const vendor = rows.filter((a) => a.source === "vendor");
  const byCat = Object.entries(vendor.reduce<Record<string, AppRec[]>>((g, a) => ((g[a.category || "Other"] ??= []).push(a), g), {})).sort((a, b) => b[1].length - a[1].length);
  const st = (s: AppStatus | AppStatus[]) => rows.filter((a) => (Array.isArray(s) ? s.includes(a.status) : a.status === s));
  const seats = rows.reduce((x, a) => x + a.seats, 0), active = rows.reduce((x, a) => x + a.activeUsers, 0);
  const openTickets = rows.reduce((x, a) => x + tk(a).open.length, 0);
  const active$ = [status, cat, dept, owner, hosting].filter((x) => x !== "All").length;

  const importFile = async (f: File) => {
    try { setPreview({ ...readWorkbook(await f.arrayBuffer()), file: f.name }); }
    catch (e) { toast(`Couldn't read ${f.name}: ${(e as Error).message}`); }
  };
  const doImport = (mode: "append" | "replace") => {
    if (!preview) return;
    col.importRows(preview.apps, mode);
    if (preview.users.length) users.importRows(preview.users, mode);
    toast(`Imported ${preview.apps.length} applications${preview.users.length ? ` and ${preview.users.length} licensed users` : ""}`);
    setPreview(null);
  };

  const Card = ({ a }: { a: AppRec }) => {
    const t = tk(a);
    return (
      <motion.article layout whileHover={{ y: -3 }} transition={{ duration: 0.3, ease: CALM }} onClick={() => setSel(a)}
        className="card flex cursor-pointer flex-col gap-2.5 p-4 shadow-[inset_0_0_0_1px_var(--line),var(--shadow)]">
        <div className="flex items-start gap-2">
          <AppLogo name={a.name} code={a.code} size={42} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[15px] font-semibold leading-tight">{a.name}</h3>
            <p className="truncate text-[12px] text-faint">{a.tagline || a.category}</p>
          </div>
          {edit && <button type="button" aria-label={`Edit ${a.name}`} className="btn btn-ghost h-8 w-8 flex-none p-0" onClick={(e) => { e.stopPropagation(); setEditing(a); }}><Pencil size={14} /></button>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone={TONE[a.status]} dot>{STATUS_LABEL[a.status]}</Pill>
          {a.version && <Pill>v{a.version}</Pill>}
          {a.priority === "critical" && <Pill tone="bad">Critical</Pill>}
          {t.open.length > 0 && <Pill tone="warn"><TicketIcon size={11} /> {t.open.length} open</Pill>}
        </div>
        {a.seats > 0 && (
          <div className="grid gap-1 text-[11.5px] text-muted">
            <span className="flex justify-between"><span>Active users</span><b className="text-fg">{num(a.activeUsers)} / {num(a.seats)}</b></span>
            <Progress value={utilPct(a)} className="h-1" />
          </div>
        )}
        <p className="mt-auto flex items-center gap-2 text-[11.5px] text-faint">
          <span className="truncate">{a.owner || "No owner"}{a.goLiveDate ? ` · live ${dateShort(a.goLiveDate)}` : ""}</span>
          {a.url && /^https?:/i.test(a.url) && <a href={a.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="ml-auto inline-flex flex-none items-center gap-0.5 font-semibold text-accent-ink hover:underline">Open <ArrowUpRight size={12} /></a>}
        </p>
      </motion.article>
    );
  };

  return (
    <>
      <PageHeader title="Application status" sub="Every application: status, owner, licences in use and open helpdesk tickets. Your own apps are kept in their own box."
        sources={[{ label: sample ? "Sample: import the workbook" : "IT Manager workbook", kind: sample ? "pending" : "excel" }, { label: "Tickets: ServiceDesk Plus", kind: "api" }]}>
        <Segmented label="Application type" value={side} onChange={setSide} counts={sideCounts}
          items={[{ id: "all", label: "All" }, { id: "in-house", label: "My applications" }, { id: "vendor", label: "ERP / SaaS / vendor" }]} />
      </PageHeader>

      <input ref={fileRef} type="file" accept=".xlsb,.xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      <input ref={logoRef} type="file" multiple accept=".zip,.png,.svg,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void onLogos(f); e.target.value = ""; }} />
      {sample ? (
        <motion.div variants={itemV} className="card flex flex-wrap items-center gap-3 border-[1.5px] border-dashed border-accent-400 bg-accent-soft/50 p-4">
          <FileSpreadsheet size={22} className="text-accent-ink" />
          <p className="min-w-0 flex-1 text-[13.5px]"><b>Showing a short sample.</b> Import <b>IT_Manager_Application_Details</b> (.xlsb or .xlsx) to load all your applications and their licensed users. It's saved on the server for everyone.</p>
          <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}><FileSpreadsheet size={15} /> Import workbook</button>
          <button type="button" className="btn" onClick={() => logoRef.current?.click()}><ImageIcon size={15} /> Upload logos</button>
        </motion.div>
      ) : edit ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-accent-400 bg-accent-soft/60 p-2.5">
          <span className="px-1.5 text-[12.5px] font-semibold text-accent-ink">Editing applications</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><Plus size={15} /> Add application</button>
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}><FileSpreadsheet size={15} /> Import workbook</button>
          <button type="button" className="btn btn-sm" onClick={() => logoRef.current?.click()}><ImageIcon size={15} /> Upload logos (.zip)</button>
          <span className="text-[11.5px] text-muted">{logos.size ? `${rows.filter((a) => logos.has(a.name.toLowerCase().replace(/[^a-z0-9]/g, ""))).length} of ${rows.length} apps have a logo` : "No logos yet"}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportXlsx("Applications", fields, col.rows)}><Download size={15} /> Export</button>
          <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => { col.reset(); users.reset(); }}><RotateCcw size={14} /> Reset to sample</button>
        </div>
      ) : null}
      {st("maintenance").length > 0 && <Notice tone="warn">In maintenance: {st("maintenance").map((a) => a.name).join(", ")}.</Notice>}

      <FilterBar active={active$} onClear={() => { setStatus("All"); setCat("All"); setDept("All"); setOwner("All"); setHosting("All"); }}>
        <Select label="Status" value={status} onChange={setStatus} options={facet("status", (a) => a.status, status, "All statuses", (v) => STATUS_LABEL[v as AppStatus] ?? v)} />
        <Select label="Category" value={cat} onChange={setCat} options={facet("cat", (a) => a.category, cat, "All categories")} />
        <Select label="Department" value={dept} onChange={setDept} options={facet("dept", (a) => a.department, dept, "All departments")} />
        <Select label="Owner" value={owner} onChange={setOwner} options={facet("owner", (a) => a.owner, owner, "All owners")} />
        <Select label="Hosting" value={hosting} onChange={setHosting} options={facet("hosting", (a) => a.hosting, hosting, "All hosting")} />
      </FilterBar>

      <KpiRow cols={6}>
        <KpiTile tone="hero" icon={AppWindow} label="Applications" value={rows.length} sub={`${mine.length} mine · ${vendor.length} vendor`} onClick={() => setDrill({ title: "All applications", rows })} />
        <KpiTile tone="mint" icon={CircleCheck} label="Live" value={st("live").length} onClick={() => setDrill({ title: "Live", rows: st("live") })} />
        <KpiTile tone="sky" icon={Activity} label="In progress" value={st(IN_PROGRESS).length} sub="planning → UAT" onClick={() => setDrill({ title: "Planning, development, testing & UAT", rows: st(IN_PROGRESS) })} />
        <KpiTile tone="coral" icon={Wrench} label="Maintenance / on hold" value={st(["maintenance", "on-hold"]).length} onClick={() => setDrill({ title: "Maintenance & on hold", rows: st(["maintenance", "on-hold"]) })} />
        <KpiTile tone="lemon" icon={Users} label="Licence use" value={seats ? (active / seats) * 100 : 0} format={(n) => pct(n, 1)} sub={`${num(active)} of ${num(seats)} seats`} onClick={() => setDrill({ title: "Lowest licence use first", rows: rows.filter((a) => a.seats).sort((a, b) => utilPct(a) - utilPct(b)) })} />
        <KpiTile tone="lilac" icon={TicketIcon} label="Open tickets" value={openTickets} sub="ServiceDesk, matched to apps" onClick={() => setDrill({ title: "Apps with open tickets", rows: rows.filter((a) => tk(a).open.length).sort((a, b) => tk(b).open.length - tk(a).open.length) })} />
      </KpiRow>

      {(side === "all" || side === "in-house") && (
        <motion.section variants={itemV} className="rounded-[24px] bg-accent-soft/60 p-4 shadow-[inset_0_0_0_1.5px_var(--accent-400)] sm:p-5" aria-label="My applications">
          <header className="mb-3.5 flex flex-wrap items-end gap-x-3 gap-y-1">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em]">My applications</h2>
            <span className="text-[12.5px] text-muted">Built and run by IT · {mine.length} apps · {mine.filter((a) => a.status === "live").length} live · {mine.reduce((x, a) => x + tk(a).open.length, 0)} open tickets</span>
          </header>
          {mine.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{mine.map((a) => <Card key={a.id} a={a} />)}</div> : <Empty title="No in-house apps match" />}
        </motion.section>
      )}

      {(side === "all" || side === "vendor") && (
        <motion.section variants={itemV} className="card p-4 sm:p-5" aria-label="ERP, SaaS and vendor applications">
          <header className="mb-3.5 flex flex-wrap items-end gap-x-3 gap-y-1">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em]">ERP / SaaS / vendor applications</h2>
            <span className="text-[12.5px] text-muted">{vendor.length} apps · {num(vendor.reduce((x, a) => x + a.activeUsers, 0))} of {num(vendor.reduce((x, a) => x + a.seats, 0))} seats in use</span>
          </header>
          <div className="grid gap-4 lg:grid-cols-2">
            {byCat.map(([c, list]) => (
              <section key={c} className="rounded-2xl p-3 shadow-[inset_0_0_0_1px_var(--line)]">
                <h3 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted">{c} <span className="text-faint">· {list.length}</span></h3>
                <ul className="grid gap-1">
                  {list.sort((a, b) => b.seats - a.seats).map((a) => {
                    const t = tk(a), lu = licUsers(a).length;
                    return (
                      <li key={a.id}>
                        <button type="button" onClick={() => setSel(a)} className="row-hover grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2 text-left">
                          <span className="flex min-w-0 items-center gap-2">
                            <AppLogo name={a.name} code={a.code} size={26} />
                            <b className="truncate text-[13.5px] font-semibold">{a.name}</b>
                            <span className="truncate text-[11.5px] text-faint">{[a.vendor, a.hosting].filter(Boolean).join(" · ")}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            {t.open.length > 0 && <Pill tone="warn" className="px-2 py-0"><TicketIcon size={10} /> {t.open.length}</Pill>}
                            {lu > 0 && <Pill className="px-2 py-0"><Users size={10} /> {lu}</Pill>}
                            {a.status !== "live" && <Pill tone={TONE[a.status]} className="px-2 py-0">{STATUS_LABEL[a.status]}</Pill>}
                          </span>
                          {a.seats > 0 && (
                            <span className="col-span-2 flex items-center gap-2 pl-[34px] text-[11px] text-faint">
                              <Progress value={utilPct(a)} className="h-1 flex-1" tone={utilPct(a) < 50 ? "warn" : undefined} />
                              <span className="w-[92px] text-right">{num(a.activeUsers)} / {num(a.seats)} seats</span>
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          {!vendor.length && <Empty title="No vendor apps match" />}
          {otherLicences.length > 0 && (
            <p className="mt-3 text-[12px] text-faint">Licences in the users sheet that aren't in the app list: {otherLicences.map((o) => `${o.label} (${o.value})`).join(", ")}.</p>
          )}
        </motion.section>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="Status mix">
          <Donut center="Apps" data={APP_STATUSES.map((s) => ({ label: STATUS_LABEL[s], value: st(s).length, color: COLOR[s] })).filter((d) => d.value)}
            onSlice={(s) => setDrill({ title: s.label, rows: rows.filter((a) => STATUS_LABEL[a.status] === s.label) })} />
        </Panel>
        <Panel className="xl:col-span-4" title="Open tickets by application" sub="ServiceDesk Plus, matched by app name and ticket keywords" bodyClass="scroll-thin max-h-[420px] overflow-y-auto pr-1">
          {rows.some((a) => tk(a).open.length) ? (
            <HBars data={rows.map((a) => ({ label: a.name, value: tk(a).open.length, sub: `${tk(a).last30.length} raised in 30 days` })).filter((d) => d.value).sort((a, b) => b.value - a.value)}
              onRow={(n) => setSel(rows.find((a) => a.name === n) ?? null)} tone={() => "#e0a030"} />
          ) : <p className="text-[13px] text-faint">No open tickets matched to these apps.</p>}
        </Panel>
        <Panel className="xl:col-span-4" title="Licence use, lowest first" sub="Active users ÷ licensed seats" bodyClass="scroll-thin max-h-[420px] overflow-y-auto pr-1">
          <HBars data={rows.filter((a) => a.seats).sort((a, b) => utilPct(a) - utilPct(b)).map((a) => ({ label: a.name, value: utilPct(a), sub: `${num(a.activeUsers)} of ${num(a.seats)} · ${num(a.seats - a.activeUsers)} unused` }))}
            format={(n) => pct(n)} max={100} tone={(v) => (v < 50 ? "#d0644f" : v < 75 ? "#e0a030" : "var(--accent-700)")} onRow={(n) => setSel(rows.find((a) => a.name === n) ?? null)} />
        </Panel>
      </div>

      <Panel title="Application register" sub={`${rows.length} applications · click a row for details`}>
        <DataTable fields={[...fields.slice(0, 7), { key: "open" as keyof AppRec & string, label: "Open tickets", readOnly: true, align: "right", render: (a) => tk(a).open.length || "—" }, ...fields.slice(13, 15), fields[18]!]} rows={rows} onRow={setSel} edit={edit && !sample} onEdit={setEditing} />
      </Panel>

      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} applications`} wide>
        {drill && <DataTable fields={fields} rows={drill.rows} onRow={(a) => { setDrill(null); setSel(a); }} dense />}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""} sub={sel && `${sel.source === "in-house" ? "My application" : sel.vendor || "Vendor app"} · ${sel.category}${sel.code ? ` · ${sel.code}` : ""}`} wide
        footer={sel && (
          <>
            {sel.url && /^https?:/i.test(sel.url) && <a className="btn" href={sel.url} target="_blank" rel="noreferrer">Open app <ArrowUpRight size={15} /></a>}
            {edit && <button type="button" className="btn btn-primary" onClick={() => { setEditing(sel); setSel(null); }}><Pencil size={14} /> Edit</button>}
          </>
        )}>
        {sel && (() => {
          const t = tk(sel), lu = licUsers(sel);
          return (
            <>
              <div className="flex flex-wrap items-center gap-2"><AppLogo name={sel.name} code={sel.code} size={52} className="mr-1" /><Pill tone={TONE[sel.status]} dot>{STATUS_LABEL[sel.status]}</Pill><Pill>{sel.priority} priority</Pill>{sel.hosting && <Pill>{sel.hosting}</Pill>}</div>
              {(sel.tagline || sel.description) && <p className="whitespace-pre-line text-[13.5px] text-muted"><b className="text-fg">{sel.tagline}</b>{sel.tagline && sel.description ? "\n" : ""}{sel.description}</p>}
              <Facts items={[["Owner", sel.owner || "—"], ["Department", sel.department || "—"], ["Licensed seats", sel.seats ? num(sel.seats) : "—"], ["Active users", sel.activeUsers ? `${num(sel.activeUsers)} (${pct(utilPct(sel))})` : "—"],
                ["Version", sel.version || "—"], ["Go-live", date(sel.goLiveDate)], ["Tech stack", sel.techStack || "—"], ["Open tickets", String(t.open.length)], ["Tickets, 30 days", String(t.last30.length)]]} />
              {sel.ticketKeywords && <p className="text-[12px] text-faint">Ticket keywords: {sel.ticketKeywords}</p>}
              <section className="grid gap-2">
                <h3 className="text-[14px] font-semibold">Helpdesk tickets ({t.all.length}, {t.open.length} open)</h3>
                {t.all.length ? (
                  <DataTable dense pageSize={10} rows={[...t.all].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.createdAt.localeCompare(a.createdAt))}
                    fields={[{ key: "id", label: "#" }, { key: "subject", label: "Subject", render: (x) => <span className="inline-block max-w-[360px] truncate align-middle">{x.subject}</span> },
                      { key: "technician", label: "Technician" }, { key: "sdpStatus", label: "Status", render: (x) => <Pill tone={isOpen(x) ? "warn" : "ok"}>{x.sdpStatus || x.status}</Pill> },
                      { key: "createdAt", label: "Raised", render: (x) => dateShort(x.createdAt) }]}
                    onRow={(x) => x.url && window.open(x.url, "_blank", "noopener")} />
                ) : <p className="text-[13px] text-faint">No helpdesk tickets matched to this app. Add ticket keywords (Edit) to catch more.</p>}
              </section>
              <section className="grid gap-2">
                <h3 className="text-[14px] font-semibold">Licensed users ({lu.length})</h3>
                {lu.length ? <DataTable dense pageSize={15} rows={lu} fields={[{ key: "name", label: "Name" }, { key: "email", label: "E-mail" }, { key: "role", label: "Licence / role" }]} />
                  : <p className="text-[13px] text-faint">No named users for this app in the App users sheet.</p>}
              </section>
            </>
          );
        })()}
      </Sheet>

      <Sheet open={!!preview} onClose={() => setPreview(null)} title="Import applications" sub={preview?.file}
        footer={preview && (
          <>
            <button type="button" className="btn" onClick={() => setPreview(null)}>Cancel</button>
            <button type="button" className="btn" disabled={!preview.apps.length} onClick={() => doImport("append")}>Add / update</button>
            <button type="button" className="btn btn-primary" disabled={!preview.apps.length} onClick={() => doImport("replace")}>Replace all with this file</button>
          </>
        )}>
        {preview && (
          <>
            <Facts items={[["Applications", `${preview.apps.length}${preview.appsSheet ? ` (sheet "${preview.appsSheet}")` : ""}`], ["Mine (in-house)", String(preview.apps.filter((a) => a.source === "in-house").length)],
              ["Vendor", String(preview.apps.filter((a) => a.source === "vendor").length)], ["Licensed users", `${preview.users.length}${preview.usersSheet ? ` (sheet "${preview.usersSheet}")` : ""}`]]} />
            {!preview.apps.length && <p className="rounded-xl bg-warn-soft p-3 text-[13px] text-warn">No Applications sheet found. It needs a "Name" column and "Status" or "In-house / vendor".</p>}
            <p className="text-[12.5px] text-muted"><b>Replace all</b> makes the scorecard match this file exactly (recommended). <b>Add / update</b> keeps apps that aren't in the file.</p>
            <ul className="grid max-h-[340px] gap-1 overflow-y-auto text-[12.5px] scroll-thin">
              {preview.apps.map((a) => <li key={a.id} className={cn("flex items-center gap-2 rounded-lg px-2 py-1", a.source === "in-house" && "bg-accent-soft")}><AppLogo name={a.name} code={a.code} size={22} /><b className="flex-1 truncate">{a.name}</b><span className="text-faint">{a.source} · {STATUS_LABEL[a.status]}</span></li>)}
            </ul>
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add application" : `Edit ${editing?.name}`} fields={fields}
        row={editing ?? (adding ? { ...seedApps()[0]!, id: `APP_${Date.now().toString(36).toUpperCase()}`, name: "", code: "", source: side === "vendor" ? "vendor" : "in-house", status: "planning", tagline: "", description: "", owner: "", url: "", seats: 0, activeUsers: 0, version: "", techStack: "", goLiveDate: "", ticketKeywords: "" } : null)}
        onClose={() => { setEditing(null); setAdding(false); }}
        onSave={(a) => { const id = a.id || slug(a.code || a.name); col.upsert({ ...a, id, code: a.code || slug(a.name) }); setEditing(null); setAdding(false); toast("Application saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); toast("Application deleted"); }} />
    </>
  );
}
