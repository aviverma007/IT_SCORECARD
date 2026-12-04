import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as XLSX from "xlsx";
import { AnimatePresence, motion } from "motion/react";
import { DataTable } from "@/components/ui/data-table";
import { Donut, HBars } from "@/components/ui/charts";
import { EditDialog } from "@/components/ui/edit-dialog";
import { exportXlsx } from "@/components/ui/excel-import";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page";
import { Empty, itemV, Panel, Pill, Segmented, Select, type Tone } from "@/components/ui/primitives";
import { Facts, Sheet } from "@/components/ui/sheet";
import { APP_STATUSES, HOSTINGS, IN_PROGRESS, PRIORITIES, seedApps, STATUS_LABEL, ticketMatcher, USER_APP_ALIASES, type AppRec, type AppStatus, type AppUser } from "@/data/apps";
import { isOpen, seedTickets, type Ticket } from "@/data/tickets";
import type { Field } from "@/lib/fields";
import { coerce } from "@/lib/fields";
import { date, dateShort, num, pct, TODAY } from "@/lib/format";
import { AppLogo, LogoFill, uploadLogos, useLogoColor } from "@/lib/logos";
import { useSubRoute } from "@/lib/route";
import { useApp, useCollection } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  Activity, ArrowLeft, ArrowUpRight, Building, ChevronDown, Database, Download, FileSpreadsheet, Gauge, Image as ImageIcon, LayoutDashboard, Monitor, Package,
  Pencil, Plus, Search, Server, Ticket as TicketIcon, Trash, Users, Wrench,
} from "@/lib/icons";

const blankApp = (): AppRec => ({ id: "", name: "", code: "", source: "vendor", tagline: "", description: "", department: "", category: "", status: "live", priority: "medium", owner: "", url: "",
  hosting: "", vendor: "", seats: 0, activeUsers: 0, version: "", techStack: "", startDate: "", goLiveDate: "", ticketKeywords: "" });
const TONE: Record<AppStatus, Tone> = { live: "ok", uat: "info", testing: "info", development: "accent", planning: "muted", maintenance: "warn", "on-hold": "warn", retired: "muted" };
const COLOR: Record<AppStatus, string> = { live: "var(--accent-700)", uat: "#3b6fd6", testing: "#6f8fe0", development: "var(--accent-400)", planning: "#8d9a92", maintenance: "#e0a030", "on-hold": "#d0644f", retired: "#b8c0bb" };
type Facet = "status" | "cat" | "dept" | "owner" | "hosting";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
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
      ...blankApp(), ...o, name, source: src,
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


/* ── landscape helpers (same rules as IT Manager) ───────────────────────── */
type GroupBy = "category" | "hosting" | "source";
type Layout = "groups" | "cards" | "list";
type Sort = "group" | "name" | "users" | "util" | "tickets";
const util = (a: AppRec): number | null => (a.seats > 0 ? Math.round((a.activeUsers / a.seats) * 100) : null);
const utilColor = (u: number | null) => (u === null ? "var(--fg-faint)" : u >= 85 ? "#10b981" : u >= 60 ? "#3b82f6" : u >= 45 ? "#f59e0b" : "#f43f5e");
function UsageTag({ a }: { a: AppRec }) {
  const u = util(a);
  const [label, cls] = u === null ? (a.activeUsers ? ["In use", "bg-sky-500/12 text-sky-700"] : ["No data", "bg-surface text-faint"])
    : u >= 85 ? ["Healthy", "bg-emerald-500/14 text-emerald-700"] : u >= 60 ? ["OK", "bg-blue-500/12 text-blue-700"]
      : u >= 45 ? ["Under-used", "bg-amber-500/16 text-amber-700"] : ["Review seats", "bg-rose-500/14 text-rose-700"];
  return <span className={cn("inline-flex flex-none rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", cls)}>{label}</span>;
}
const HOSTING_META: Record<string, { label: string; icon: typeof Server }> = {
  "on-prem": { label: "On-premises", icon: Server }, cloud: { label: "Cloud", icon: Database }, saas: { label: "SaaS", icon: Database }, desktop: { label: "Desktop", icon: Monitor }, "": { label: "Hosting not set", icon: Server },
};
const NAMED: Record<string, string> = {
  "My applications": "#a855f7", "ERP & Finance": "#10b981", "CRM & Sales": "#3b82f6", Marketing: "#ec4899", "Construction & Design": "#f59e0b", Productivity: "#8b5cf6", "AI Assistants": "#06b6d4",
  "HR & Compliance": "#f43f5e", "IT Ops & Analytics": "#6366f1", "On-premises": "#8b5cf6", Cloud: "#0ea5e9", SaaS: "#38bdf8", Desktop: "#f59e0b", "Hosting not set": "#64748b", "Vendor / licensed": "#0ea5e9", "Built in-house": "#a855f7",
};
const HASH = ["#14b8a6", "#e11d48", "#7c3aed", "#d97706", "#0284c7", "#16a34a", "#c026d3", "#ea580c", "#4f46e5", "#0891b2"];
const groupColor = (n: string) => { if (NAMED[n]) return NAMED[n]!; let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HASH[h % HASH.length]!; };
/* your own apps always form their own group ("My applications") when grouping by category */
const groupOf = (a: AppRec, by: GroupBy) => by === "hosting" ? HOSTING_META[a.hosting]?.label ?? a.hosting : by === "source" ? (a.source === "vendor" ? "Vendor / licensed" : "Built in-house") : a.source === "in-house" ? "My applications" : a.category || "Uncategorised";
const GROUP_ICON = (n: string, by: GroupBy) => by === "hosting" ? (Object.values(HOSTING_META).find((h) => h.label === n)?.icon ?? Server) : n === "My applications" || n === "Built in-house" ? LayoutDashboard : /construct|design/i.test(n) ? Building : /ai\b|assist/i.test(n) ? Activity : /it ops|analytic/i.test(n) ? Gauge : Package;
function totals(apps: AppRec[]) {
  const ws = apps.filter((a) => a.seats > 0);
  const seats = ws.reduce((s, a) => s + a.seats, 0);
  const onSeats = ws.reduce((s, a) => s + Math.min(a.activeUsers, a.seats * 5), 0);
  return { seats, active: apps.reduce((s, a) => s + a.activeUsers, 0), util: seats ? Math.round((onSeats / seats) * 100) : null, under: ws.filter((a) => (util(a) ?? 100) < 60) };
}
/** Row / band tint from the logo's main colour (lighter for black or grey logos). */
function useTint(a: AppRec, fallback: string) {
  const lc = useLogoColor(a.name, a.code);
  const c = lc ?? fallback;
  const grey = lc ? (() => { const n = parseInt(lc.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) < 30; })() : false;
  const k = grey ? 0.45 : 1;
  return { c, style: { background: `linear-gradient(90deg, color-mix(in oklab, ${c} ${30 * k}%, var(--card)) 0%, color-mix(in oklab, ${c} ${16 * k}%, var(--card)) 35%, color-mix(in oklab, ${c} ${8 * k}%, var(--card)) 100%)`, boxShadow: `inset 4px 0 0 ${c}, 0 0 0 1px color-mix(in oklab, ${c} 22%, transparent)` } };
}
function Ring({ value, size = 52, stroke = 5, color }: { value: number; size?: number; stroke?: number; color: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="relative grid flex-none place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(100, value) / 100) }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} /></svg>
      <b className="absolute text-[12px] tabular-nums">{Math.round(value)}%</b>
    </span>
  );
}
const STATUS_HEX: Record<AppStatus, string> = { live: "#10b981", uat: "#3b82f6", testing: "#6366f1", development: "#8b5cf6", planning: "#94a3b8", maintenance: "#f59e0b", "on-hold": "#f43f5e", retired: "#94a3b8" };
function StatusBadge({ s, className }: { s: AppStatus; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full bg-card/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-[0_0_0_1px_var(--line)]", className)} style={{ color: STATUS_HEX[s] }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_HEX[s] }} />{STATUS_LABEL[s]}</span>;
}

type Ctx = { tk: (a: AppRec) => { all: Ticket[]; open: Ticket[]; last30: Ticket[] }; lic: (a: AppRec) => AppUser[]; open: (a: AppRec) => void; drillTickets: (title: string, list: Ticket[]) => void; drillUsers: (a: AppRec) => void; edit: boolean; onEdit: (a: AppRec) => void };

/** Cards view: logo on top, name band below; hovering drops a details panel over the next row. */
function LogoCard({ a, group, tone, i, x }: { a: AppRec; group: string; tone: string; i: number; x: Ctx }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  const enter = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(true), 90); };
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), 140); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const u = util(a), t = x.tk(a);
  const Row = ({ label, color, bg, value, onClick }: { label: string; color: string; bg: string; value: ReactNode; onClick?: () => void }) => (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 whitespace-nowrap text-[13px] font-semibold" style={{ color }}><span className="h-0.5 w-2 rounded" style={{ background: color }} />{label}</span>
      <button type="button" disabled={!onClick} onClick={onClick} className="min-w-12 whitespace-nowrap rounded-md px-2.5 py-1 text-center text-[13px] font-semibold tabular-nums enabled:hover:brightness-95" style={{ background: bg, color }}>{value}</button>
    </div>
  );
  return (
    <motion.div onMouseEnter={enter} onMouseLeave={leave} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(i, 18) * 0.02 }} className={cn("relative", open && "z-30")}>
      <div className={cn("overflow-hidden border bg-card shadow-[0_10px_28px_-18px_rgb(0_0_0/0.45)] transition-[border-radius] duration-200", open ? "rounded-t-2xl" : "rounded-2xl")} style={{ borderColor: `color-mix(in oklab, ${tone} 30%, var(--line))` }}>
        <button type="button" onClick={() => x.open(a)} className="relative block aspect-[16/10] w-full overflow-hidden bg-white" aria-label={a.name}>
          <LogoFill name={a.name} code={a.code} className="absolute inset-[9%] h-[82%] w-[82%] transition-transform duration-500 hover:scale-105" />
          <span className="absolute right-2 top-2"><StatusBadge s={a.status} /></span>
          {t.open.length > 0 && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700"><TicketIcon size={10} />{t.open.length}</span>}
        </button>
        <button type="button" onClick={() => x.open(a)} className="relative flex min-h-14 w-full items-center px-4 py-2.5 text-left" style={{ background: `color-mix(in oklab, ${tone} 14%, var(--card))` }}>
          <span className="absolute inset-y-2 left-0 w-1 rounded-r" style={{ background: `color-mix(in oklab, ${tone} 70%, #111)` }} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 truncate text-[14.5px] font-bold leading-tight">{a.name}{a.source === "in-house" && <span className="rounded bg-accent-soft px-1 text-[9px] font-bold uppercase text-accent-ink">IT</span>}</span>
            <span className="block truncate text-[11px] text-muted">{group}</span>
          </span>
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="absolute inset-x-0 top-full overflow-hidden rounded-b-2xl border border-t-0 bg-card shadow-[0_24px_40px_-20px_rgb(0_0_0/0.5)]" style={{ borderColor: `color-mix(in oklab, ${tone} 30%, var(--line))` }}>
            <div className="flex flex-col gap-2.5 p-4">
              <Row label="Seats used" color={u === null ? "#64748b" : u >= 60 ? "#15803d" : u >= 45 ? "#b45309" : "#dc2626"} bg={u === null ? "#f1f5f9" : u >= 60 ? "#dcfce7" : u >= 45 ? "#fef3c7" : "#fee2e2"} value={u === null ? "—" : `${u}%`} />
              <Row label="Active users" color="#1d4ed8" bg="#dbeafe" value={<>{num(a.activeUsers)}{a.seats ? <span className="font-normal opacity-70"> / {num(a.seats)}</span> : null}</>} onClick={x.lic(a).length ? () => x.drillUsers(a) : undefined} />
              <Row label="Open tickets" color={t.open.length ? "#b45309" : "#15803d"} bg={t.open.length ? "#fef3c7" : "#dcfce7"} value={t.open.length} onClick={t.all.length ? () => x.drillTickets(a.name, t.all) : undefined} />
              <Row label="Tickets, 30 days" color="#475569" bg="#f1f5f9" value={t.last30.length} />
              <div className="mt-1 flex gap-2">
                <button type="button" className="btn btn-sm flex-1" onClick={() => x.open(a)}>App page</button>
                {a.url && /^https?:/i.test(a.url) && <a className="btn btn-primary btn-sm flex-1" href={a.url} target="_blank" rel="noreferrer">Open <ArrowUpRight size={13} /></a>}
                {x.edit && <button type="button" className="btn btn-sm px-2" aria-label={`Edit ${a.name}`} onClick={() => x.onEdit(a)}><Pencil size={13} /></button>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function GroupRow({ a, tone, x }: { a: AppRec; tone: string; x: Ctx }) {
  const { style } = useTint(a, tone);
  const u = util(a), t = x.tk(a);
  return (
    <motion.li layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} whileHover={{ x: 3 }} className="mb-1.5 overflow-hidden rounded-xl" style={style}>
      <button type="button" onClick={() => x.open(a)} className="grid w-full grid-cols-[36px_minmax(0,1fr)_96px] items-center gap-x-3 py-2.5 pl-3.5 pr-2.5 text-left">
        <AppLogo name={a.name} code={a.code} size={36} />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 truncate text-[14.5px] font-semibold">{a.name}{a.source === "in-house" && <span className="rounded bg-accent-soft px-1 text-[9px] font-bold uppercase text-accent-ink">IT</span>}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
            <span className="inline-flex items-center gap-1"><Users size={11} /> {num(a.activeUsers)}{a.seats ? ` / ${num(a.seats)}` : ""}</span>
            {t.open.length > 0 && <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><TicketIcon size={11} /> {t.open.length} open</span>}
          </span>
        </span>
        <span className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-1"><b className="text-[15px] tabular-nums" style={{ color: utilColor(u) }}>{u === null ? "—" : `${u}%`}</b><span className="text-[10px] text-faint">seats used</span></span>
          <span className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]"><motion.span className="block h-full rounded-full" style={{ background: utilColor(u) }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, u ?? 0)}%` }} transition={{ duration: 0.9 }} /></span>
          <span className="flex justify-end"><UsageTag a={a} /></span>
        </span>
      </button>
    </motion.li>
  );
}

function GroupCard({ title, by, apps, index, x }: { title: string; by: GroupBy; apps: AppRec[]; index: number; x: Ctx }) {
  const [all, setAll] = useState(false);
  const tone = groupColor(title), Icon = GROUP_ICON(title, by), t = totals(apps);
  const openT = apps.flatMap((a) => x.tk(a).open);
  const sorted = [...apps].sort((a, b) => b.activeUsers - a.activeUsers || a.name.localeCompare(b.name));
  return (
    <motion.section layout initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 240, damping: 26, delay: Math.min(index, 10) * 0.04 }}
      className={cn("card relative overflow-hidden", title === "My applications" && "shadow-[inset_0_0_0_1.5px_#a855f7]")}>
      <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-25 blur-2xl" style={{ background: tone }} />
      <header className="relative flex items-center gap-3 p-5 pb-3">
        <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl text-white" style={{ background: `linear-gradient(135deg, ${tone}, color-mix(in oklab, ${tone} 70%, black))`, boxShadow: `0 10px 24px -10px ${tone}` }}><Icon size={22} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-semibold tracking-[-0.01em]">{title}</h3>
          <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted">{apps.length} app{apps.length === 1 ? "" : "s"} · {num(t.active)} active{t.seats ? ` / ${num(t.seats)} seats` : ""}
            {openT.length > 0 && <button type="button" onClick={() => x.drillTickets(title, apps.flatMap((a) => x.tk(a).all))} className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline"><TicketIcon size={12} />{openT.length} open ticket{openT.length === 1 ? "" : "s"}, view</button>}
          </p>
        </div>
        {t.util !== null ? <Ring value={t.util} color={utilColor(t.util)} /> : <span className="text-[11px] text-faint">no seats</span>}
      </header>
      <ul className="relative px-3 pb-3">
        <AnimatePresence initial={false}>{(all ? sorted : sorted.slice(0, 6)).map((a) => <GroupRow key={a.id} a={a} tone={tone} x={x} />)}</AnimatePresence>
        {sorted.length > 6 && <li><button type="button" onClick={() => setAll((v) => !v)} className="mt-1 w-full rounded-xl py-1.5 text-[12px] font-medium text-muted hover:bg-surface hover:text-fg">{all ? "Show less" : `Show all ${sorted.length}`}</button></li>}
      </ul>
    </motion.section>
  );
}

const LIST_COLS = "grid grid-cols-[minmax(240px,2.2fr)_minmax(140px,1.2fr)_96px_minmax(110px,1fr)_minmax(220px,1.7fr)_minmax(90px,.8fr)_64px] items-center gap-3";
function ListRow({ a, group, tone, i, x }: { a: AppRec; group: string; tone: string; i: number; x: Ctx }) {
  const { style } = useTint(a, tone);
  const u = util(a), t = x.tk(a);
  return (
    <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 25) * 0.012 }} whileHover={{ x: 3 }} className={cn(LIST_COLS, "rounded-2xl px-4 py-2.5 text-[13px]")} style={style}>
      <button type="button" onClick={() => x.open(a)} className="flex min-w-0 items-center gap-3 text-left">
        <AppLogo name={a.name} code={a.code} size={46} />
        <span className="min-w-0"><span className="flex items-center gap-1.5 truncate font-semibold hover:underline">{a.name}{a.source === "in-house" && <span className="rounded bg-accent-soft px-1 text-[9px] font-bold uppercase text-accent-ink">IT</span>}</span>
          <span className="block truncate text-[11.5px] text-muted">{[a.vendor, HOSTING_META[a.hosting]?.label].filter(Boolean).join(" · ") || a.category}</span></span>
      </button>
      <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[12px] font-medium"><span className="h-2 w-2 flex-none rounded-full" style={{ background: tone }} />{group}</span>
      <span><StatusBadge s={a.status} /></span>
      <button type="button" disabled={!x.lic(a).length} onClick={() => x.drillUsers(a)} className="inline-flex items-center gap-1 text-left tabular-nums enabled:hover:underline"><Users size={13} /> {num(a.activeUsers)}{a.seats ? <span className="text-faint">/ {num(a.seats)}</span> : null}</button>
      <span className="flex items-center gap-2">
        <span className="h-1.5 w-20 flex-none overflow-hidden rounded-full bg-black/10"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, u ?? 0)}%`, background: utilColor(u) }} /></span>
        <b className="w-10 text-right tabular-nums" style={{ color: utilColor(u) }}>{u === null ? "—" : `${u}%`}</b><UsageTag a={a} />
      </span>
      <span>{t.all.length ? <button type="button" onClick={() => x.drillTickets(a.name, t.all)} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11.5px] font-semibold text-amber-700 hover:brightness-95"><TicketIcon size={11} />{t.open.length} open</button> : <span className="text-faint">—</span>}</span>
      <span className="text-right">{a.url && /^https?:/i.test(a.url) && <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium text-muted hover:bg-card hover:text-fg">Open <ArrowUpRight size={12} /></a>}</span>
    </motion.div>
  );
}

/* ── the app page (drill-down from any card / row) ───────────────────── */
function Reach({ url }: { url: string }) {
  const [s, setS] = useState<{ ok: boolean; ms: number } | null | "busy">("busy");
  const check = async () => {
    setS("busy"); const t0 = performance.now();
    try { await fetch(url, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(5000) }); setS({ ok: true, ms: Math.round(performance.now() - t0) }); } catch { setS({ ok: false, ms: 0 }); }
  };
  useEffect(() => { void check(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" onClick={check} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md",
      s === "busy" ? "border-white/20 bg-black/30 text-white/80" : s?.ok ? "border-emerald-400/30 bg-emerald-500/20 text-emerald-100" : "border-rose-400/30 bg-rose-500/25 text-rose-100")}>
      <span className={cn("h-2 w-2 rounded-full", s === "busy" ? "animate-ping bg-white" : s?.ok ? "bg-emerald-300" : "bg-rose-300")} />
      {s === "busy" ? "Checking link…" : s?.ok ? `Reachable · ${s.ms} ms` : "Unreachable from this PC"}
    </button>
  );
}

function AppPage({ a, x, onBack, onDelete }: { a: AppRec; x: Ctx; onBack: () => void; onDelete: () => void }) {
  const [tab, setTab] = useState<"overview" | "users" | "tickets">("overview");
  const [armed, setArmed] = useState(false);
  const color = useLogoColor(a.name, a.code) ?? groupColor(a.category);
  const t = x.tk(a), lu = x.lic(a), u = util(a);
  const stack = a.techStack.split(",").map((s) => s.trim()).filter(Boolean);
  const facts: [string, string][] = [["Owner", a.owner || "—"], ["Department", a.department || "—"], ["Category", a.category || "—"], ["Started", date(a.startDate)], ["Go-live", date(a.goLiveDate)],
    ["Hosting", HOSTING_META[a.hosting]?.label ?? a.hosting], ["Vendor / built by", a.vendor || (a.source === "in-house" ? "IT (in-house)" : "—")], ["Priority", a.priority], ["Code", a.code || "—"]];
  return (
    <>
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted hover:text-fg"><ArrowLeft size={15} /> Applications</button>
      <section className="relative overflow-hidden rounded-[28px] shadow-pop" style={{ background: `linear-gradient(135deg, color-mix(in oklab, ${color} 78%, #0b0f0c), #0b0f0c 75%)` }}>
        <div aria-hidden className="absolute -right-16 -top-16 h-[420px] w-[420px] opacity-[0.16] blur-[2px]"><LogoFill name={a.name} code={a.code} className="h-full w-full" /></div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,transparent,rgb(0_0_0/0.45))]" />
        <div className="relative flex flex-col gap-6 p-6 pt-14 text-white md:flex-row md:items-end md:p-8 md:pt-24">
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge s={a.status} />
              {a.version && <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium">v{a.version}</span>}
              <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px]">{a.source === "in-house" ? "Built by IT" : "Vendor app"}</span>
              {a.url && /^https?:/i.test(a.url) && <Reach url={a.url} />}
            </div>
            <h1 className="flex items-center gap-4 text-[clamp(30px,4vw,48px)] font-semibold tracking-[-0.03em]"><AppLogo name={a.name} code={a.code} size={64} className="rounded-2xl" />{a.name}</h1>
            <p className="mt-2 max-w-2xl text-white/75">{a.tagline || a.description}</p>
            {stack.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{stack.map((s) => <span key={s} className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[12px] text-white/85">{s}</span>)}</div>}
          </div>
          <div className="flex flex-col items-start gap-4 md:items-end">
            <div className="flex items-center gap-4 rounded-3xl border border-white/15 bg-white/10 px-5 py-3 backdrop-blur-xl">
              {u !== null ? <Ring value={u} size={64} stroke={6} color={utilColor(u)} /> : <Users size={28} />}
              <div className="text-[13px]"><b className="block">{num(a.activeUsers)}{a.seats ? ` / ${num(a.seats)} seats` : " active users"}</b><span className="text-white/65">{t.open.length} open tickets · {t.last30.length} in 30 days</span></div>
            </div>
            <div className="flex flex-wrap gap-2">
              {a.url && /^https?:/i.test(a.url) ? <a href={a.url} target="_blank" rel="noreferrer" className="btn h-11 border-0 bg-[#d9f26b] px-5 text-[#14301f]">Open app <ArrowUpRight size={16} /></a> : <span className="btn h-11 cursor-default border-white/20 bg-white/10 text-white/70">No link yet</span>}
              {x.edit && <button type="button" onClick={() => x.onEdit(a)} className="btn h-11 border-white/20 bg-white/10 text-white hover:bg-white/20"><Pencil size={15} /> Edit</button>}
              {x.edit && (armed ? <button type="button" onClick={onDelete} className="btn h-11 border-0 bg-rose-600 text-white">Yes, delete {a.name}</button>
                : <button type="button" onClick={() => setArmed(true)} aria-label="Delete application" className="btn h-11 border-white/20 bg-white/10 text-rose-200 hover:bg-rose-500/30"><Trash size={15} /></button>)}
            </div>
          </div>
        </div>
      </section>

      <div className="sticky top-[64px] z-20 w-fit">
        <Segmented label="App sections" value={tab} onChange={setTab} counts={{ users: lu.length, tickets: t.open.length }}
          items={[{ id: "overview", label: "Overview" }, { id: "users", label: "Users" }, { id: "tickets", label: "Tickets" }]} />
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, x: 24, filter: "blur(4px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} exit={{ opacity: 0, x: -24, filter: "blur(4px)" }} transition={{ duration: 0.28 }}>
          {tab === "overview" && (
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="card p-6 xl:col-span-2">
                <h3 className="mb-2 text-[16px] font-semibold">About</h3>
                <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-muted">{a.description || "No description yet. Add one with Edit."}</p>
                <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
                  {facts.map(([k, v], i) => (
                    <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="rounded-2xl bg-surface p-3">
                      <div className="text-[11px] uppercase tracking-wider text-faint">{k}</div><div className="mt-1 truncate text-[13.5px] font-medium capitalize-first">{v}</div>
                    </motion.div>
                  ))}
                </div>
                {a.ticketKeywords && <p className="mt-4 text-[12px] text-faint">Helpdesk tickets are matched to this app by its name and: <b className="text-muted">{a.ticketKeywords}</b></p>}
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <div className="card p-6">
                  <h3 className="mb-4 text-[16px] font-semibold">Licences</h3>
                  {a.seats ? (
                    <div className="flex items-center gap-4">
                      <Ring value={u ?? 0} size={84} stroke={8} color={utilColor(u)} />
                      <div className="grid gap-1 text-[13px]"><span><b>{num(a.activeUsers)}</b> active users</span><span><b>{num(a.seats)}</b> licensed seats</span><span className="text-muted">{num(Math.max(0, a.seats - a.activeUsers))} unused</span><UsageTag a={a} /></div>
                    </div>
                  ) : <p className="text-[13px] text-faint">No licensed seats set. {num(a.activeUsers)} active users.</p>}
                  {lu.length > 0 && <button type="button" onClick={() => setTab("users")} className="mt-4 text-[13px] font-semibold text-accent-ink hover:underline">{lu.length} named users →</button>}
                </div>
                <div className="card min-w-0 p-6">
                  <h3 className="mb-3 flex items-center justify-between text-[16px] font-semibold">Helpdesk tickets {t.all.length > 0 && <button type="button" onClick={() => setTab("tickets")} className="text-[12.5px] font-semibold text-accent-ink hover:underline">All {t.all.length} →</button>}</h3>
                  <div className="mb-3 grid grid-cols-3 gap-2 text-center">{[["Open", t.open.length], ["30 days", t.last30.length], ["All time", t.all.length]].map(([k, v]) => <div key={k} className="rounded-xl bg-surface py-2"><b className="block text-[20px] tabular-nums">{v}</b><span className="text-[11px] text-faint">{k}</span></div>)}</div>
                  <ul className="grid gap-1">{[...t.open, ...t.all.filter((y) => !isOpen(y))].slice(0, 5).map((y) => (
                    <li key={y.id} className="min-w-0"><a href={y.url || undefined} target="_blank" rel="noreferrer" className="row-hover flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px]"><Pill tone={isOpen(y) ? "warn" : "ok"} className="px-1.5 py-0">{isOpen(y) ? "Open" : "Closed"}</Pill><span className="min-w-0 flex-1 truncate">{y.subject}</span><span className="flex-none text-faint">{dateShort(y.createdAt)}</span></a></li>
                  ))}</ul>
                  {!t.all.length && <p className="text-[13px] text-faint">No tickets matched to this app.</p>}
                </div>
              </div>
            </div>
          )}
          {tab === "users" && (
            <div className="card p-5">{lu.length ? <DataTable pageSize={25} rows={lu} fields={[{ key: "name", label: "Name" }, { key: "email", label: "E-mail" }, { key: "department", label: "Department" }, { key: "role", label: "Licence / role" }]} />
              : <Empty title="No named users for this app" hint="Import the workbook's App users sheet (Application status → Edit → Import workbook) to list them." />}</div>
          )}
          {tab === "tickets" && (
            <div className="card p-5">{t.all.length ? <DataTable pageSize={25} rows={[...t.all].sort((p, q) => Number(isOpen(q)) - Number(isOpen(p)) || q.createdAt.localeCompare(p.createdAt))} onRow={(y) => y.url && window.open(y.url, "_blank", "noopener")}
              fields={[{ key: "id", label: "#" }, { key: "subject", label: "Subject", render: (y) => <span className="inline-block max-w-[460px] truncate align-middle">{y.subject}</span> }, { key: "technician", label: "Technician" }, { key: "priority", label: "Priority" },
                { key: "sdpStatus", label: "Status", render: (y) => <Pill tone={isOpen(y) ? "warn" : "ok"}>{y.sdpStatus || y.status}</Pill> }, { key: "createdAt", label: "Raised", render: (y) => dateShort(y.createdAt) }]} />
              : <Empty title="No helpdesk tickets matched" hint="Add ticket keywords with Edit to catch more." />}</div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

/* ── page ─────────────────────────────────────────────────────────────── */
const store = { get: (k: string, d: string) => { try { return localStorage.getItem(`itsc:apps.${k}`) || d; } catch { return d; } }, set: (k: string, v: string) => { try { localStorage.setItem(`itsc:apps.${k}`, v); } catch { /* ignore */ } } };

export default function AppsView() {
  const { edit, toast } = useApp();
  const col = useCollection<AppRec>("applications", seedApps);
  const users = useCollection<AppUser>("app_users", () => []);
  const tickets = useCollection<Ticket>("tickets", seedTickets);
  const [sub, goSub] = useSubRoute();
  const [by, setBy] = useState<GroupBy>(() => store.get("by", "category") as GroupBy);
  const [layout, setLayout] = useState<Layout>(() => store.get("layout", "cards") as Layout);
  const [openL, setOpenL] = useState(() => store.get("open", "1") === "1");
  useEffect(() => { store.set("by", by); store.set("layout", layout); store.set("open", openL ? "1" : "0"); }, [by, layout, openL]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("group");
  const [status, setStatus] = useState("All");
  const [cat, setCat] = useState("All");
  const [dept, setDept] = useState("All");
  const [owner, setOwner] = useState("All");
  const [hosting, setHosting] = useState("All");
  const [drill, setDrill] = useState<{ title: string; rows: AppRec[] } | null>(null);
  const [tdrill, setTdrill] = useState<{ title: string; rows: Ticket[] } | null>(null);
  const [udrill, setUdrill] = useState<AppRec | null>(null);
  const [editing, setEditing] = useState<AppRec | null>(null);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof readWorkbook> & { file: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);

  const perApp = useMemo(() => {
    const match = ticketMatcher(col.rows);
    const m = new Map<string, Ticket[]>();
    for (const t of tickets.rows) { const id = match(t); if (id) (m.get(id) ?? m.set(id, []).get(id)!).push(t); }
    return m;
  }, [col.rows, tickets.rows]);
  const usersOf = useMemo(() => {
    const m = new Map<string, AppUser[]>();
    for (const u of users.rows) { const k = norm(u.application); (m.get(k) ?? m.set(k, []).get(k)!).push(u); }
    return m;
  }, [users.rows]);
  const x: Ctx = {
    tk: (a) => { const all = perApp.get(a.id) ?? []; return { all, open: all.filter(isOpen), last30: all.filter((t) => t.createdAt.slice(0, 10) >= d30) }; },
    lic: (a) => usersOf.get(norm(a.name)) ?? [],
    open: (a) => goSub(a.id), drillTickets: (title, rows) => setTdrill({ title, rows }), drillUsers: (a) => setUdrill(a), edit, onEdit: (a) => setEditing(a),
  };

  const pass = (a: AppRec, except?: Facet) =>
    (except === "status" || status === "All" || a.status === status) && (except === "cat" || cat === "All" || a.category === cat) && (except === "dept" || dept === "All" || a.department === dept) &&
    (except === "owner" || owner === "All" || (a.owner || "—") === owner) && (except === "hosting" || hosting === "All" || (a.hosting || "—") === hosting);
  const rows = col.rows.filter((a) => pass(a));
  const facet = (f: Facet, key: (a: AppRec) => string, current: string, all: string, label?: (v: string) => string) => {
    const n = new Map<string, number>();
    for (const a of col.rows) if (pass(a, f)) { const k = key(a) || "—"; n.set(k, (n.get(k) ?? 0) + 1); }
    if (current !== "All" && !n.has(current)) n.set(current, 0);
    const total = [...n.values()].reduce((p, c) => p + c, 0);
    return [{ value: "All", label: `${all} · ${total}` }, ...[...n.entries()].sort((p, c) => c[1] - p[1] || p[0].localeCompare(c[0])).map(([k, c]) => ({ value: k, label: `${label ? label(k) : k} · ${c}` }))];
  };
  const active$ = [status, cat, dept, owner, hosting].filter((v) => v !== "All").length;
  const t = totals(rows);
  const groups = useMemo(() => {
    const m = new Map<string, AppRec[]>();
    for (const a of rows) { const k = groupOf(a, by); m.set(k, [...(m.get(k) ?? []), a]); }
    return [...m.entries()].sort((p, c) => Number(c[0] === "My applications" || c[0] === "Built in-house") - Number(p[0] === "My applications" || p[0] === "Built in-house") || c[1].length - p[1].length);
  }, [rows, by]);
  const flat = groups.flatMap(([g, list]) => [...list].sort((a, b) => a.name.localeCompare(b.name)).map((a) => ({ a, group: g, tone: groupColor(g) })))
    .filter(({ a, group }) => !q || `${a.name} ${a.vendor} ${a.category} ${a.owner} ${a.techStack} ${group}`.toLowerCase().includes(q.toLowerCase()))
    .sort((p, c) => sort === "name" ? p.a.name.localeCompare(c.a.name) : sort === "users" ? c.a.activeUsers - p.a.activeUsers : sort === "util" ? (util(c.a) ?? -1) - (util(p.a) ?? -1) : sort === "tickets" ? x.tk(c.a).open.length - x.tk(p.a).open.length : 0);
  const sel = sub ? col.rows.find((a) => a.id === sub) : undefined;

  const importFile = async (f: File) => { try { setPreview({ ...readWorkbook(await f.arrayBuffer()), file: f.name }); } catch (e) { toast(`Couldn't read ${f.name}: ${(e as Error).message}`); } };
  const doImport = (mode: "append" | "replace") => {
    if (!preview) return;
    col.importRows(preview.apps, mode);
    if (preview.users.length) users.importRows(preview.users, mode);
    toast(`Imported ${preview.apps.length} applications${preview.users.length ? ` and ${preview.users.length} licensed users` : ""}`);
    setPreview(null);
  };
  const onLogos = async (files: File[]) => { try { toast(`Saved ${await uploadLogos(files)} logos`); } catch (e) { toast((e as Error).message); } };

  const dialogs = (
    <>
      <input ref={fileRef} type="file" accept=".xlsb,.xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      <input ref={logoRef} type="file" multiple accept=".zip,.png,.svg,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void onLogos(f); e.target.value = ""; }} />
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} sub={drill && `${drill.rows.length} applications`} wide>
        {drill && <DataTable fields={[{ key: "name", label: "Application", render: (a) => <span className="flex items-center gap-2"><AppLogo name={a.name} code={a.code} size={26} /><b className="font-semibold">{a.name}</b></span> }, fields[3]!, fields[4]!, fields[6]!,
          { key: "seats", label: "Seats used", align: "right", render: (a) => (util(a) === null ? "—" : <b style={{ color: utilColor(util(a)) }}>{util(a)}%</b>) }, { key: "activeUsers", label: "Users / seats", align: "right", render: (a) => `${num(a.activeUsers)}${a.seats ? ` / ${num(a.seats)}` : ""}` },
          { key: "code", label: "Open tickets", align: "right", render: (a) => x.tk(a).open.length || "—" }]} rows={drill.rows} onRow={(a) => { setDrill(null); goSub(a.id); }} dense />}
      </Sheet>
      <Sheet open={!!tdrill} onClose={() => setTdrill(null)} title={tdrill ? `Tickets · ${tdrill.title}` : ""} sub={tdrill && `${tdrill.rows.filter(isOpen).length} open · ${tdrill.rows.length} in all`} wide>
        {tdrill && <DataTable dense rows={[...tdrill.rows].sort((p, c) => Number(isOpen(c)) - Number(isOpen(p)) || c.createdAt.localeCompare(p.createdAt))} onRow={(y) => y.url && window.open(y.url, "_blank", "noopener")}
          fields={[{ key: "id", label: "#" }, { key: "subject", label: "Subject", render: (y) => <span className="inline-block max-w-[380px] truncate align-middle">{y.subject}</span> }, { key: "technician", label: "Technician" },
            { key: "sdpStatus", label: "Status", render: (y) => <Pill tone={isOpen(y) ? "warn" : "ok"}>{y.sdpStatus || y.status}</Pill> }, { key: "createdAt", label: "Raised", render: (y) => dateShort(y.createdAt) }]} />}
      </Sheet>
      <Sheet open={!!udrill} onClose={() => setUdrill(null)} title={udrill ? `Users · ${udrill.name}` : ""} sub={udrill && `${x.lic(udrill).length} named users`} wide>
        {udrill && <DataTable dense rows={x.lic(udrill)} fields={[{ key: "name", label: "Name" }, { key: "email", label: "E-mail" }, { key: "department", label: "Department" }, { key: "role", label: "Licence / role" }]} />}
      </Sheet>
      <Sheet open={!!preview} onClose={() => setPreview(null)} title="Import applications" sub={preview?.file}
        footer={preview && (<><button type="button" className="btn" onClick={() => setPreview(null)}>Cancel</button><button type="button" className="btn" disabled={!preview.apps.length} onClick={() => doImport("append")}>Add / update</button><button type="button" className="btn btn-primary" disabled={!preview.apps.length} onClick={() => doImport("replace")}>Replace all with this file</button></>)}>
        {preview && (
          <>
            <Facts items={[["Applications", `${preview.apps.length}${preview.appsSheet ? ` (sheet "${preview.appsSheet}")` : ""}`], ["Mine (in-house)", String(preview.apps.filter((a) => a.source === "in-house").length)], ["Vendor", String(preview.apps.filter((a) => a.source === "vendor").length)], ["Licensed users", `${preview.users.length}${preview.usersSheet ? ` (sheet "${preview.usersSheet}")` : ""}`]]} />
            {!preview.apps.length && <p className="rounded-xl bg-warn-soft p-3 text-[13px] text-warn">No Applications sheet found. It needs a "Name" column and "Status" or "In-house / vendor".</p>}
            <p className="text-[12.5px] text-muted"><b>Replace all</b> makes the scorecard match this file exactly. <b>Add / update</b> keeps apps that aren't in the file.</p>
            <ul className="scroll-thin grid max-h-[340px] gap-1 overflow-y-auto text-[12.5px]">{preview.apps.map((a) => <li key={a.id} className={cn("flex items-center gap-2 rounded-lg px-2 py-1", a.source === "in-house" && "bg-accent-soft")}><AppLogo name={a.name} code={a.code} size={22} /><b className="flex-1 truncate">{a.name}</b><span className="text-faint">{a.source} · {STATUS_LABEL[a.status]}</span></li>)}</ul>
          </>
        )}
      </Sheet>
      <EditDialog open={!!editing || adding} title={adding ? "Add application" : `Edit ${editing?.name}`} fields={fields}
        row={editing ?? (adding ? { ...blankApp(), id: `APP_${Date.now().toString(36).toUpperCase()}`, status: "planning", source: "in-house" } : null)}
        onClose={() => { setEditing(null); setAdding(false); }}
        onSave={(a) => { const id = a.id || slug(a.code || a.name); col.upsert({ ...blankApp(), ...a, id, code: a.code || slug(a.name) }); setEditing(null); setAdding(false); toast("Application saved"); }}
        onDelete={(id) => { col.remove(id); setEditing(null); if (sub === id) goSub(); toast("Application deleted"); }} />
    </>
  );

  if (sub) {
    return (
      <>
        {sel ? <AppPage a={sel} x={x} onBack={() => goSub()} onDelete={() => { col.remove(sel.id); goSub(); toast(`${sel.name} deleted`); }} />
          : <Empty title="Can't find this application" hint="It may have been deleted or renamed." />}
        {dialogs}
      </>
    );
  }

  const kpis: [string, string, typeof Users, string, () => void][] = [
    ["Applications", num(rows.length), Package, "var(--accent-700)", () => setDrill({ title: "All applications", rows })],
    ["Licensed seats", num(t.seats), Users, "#3b82f6", () => setDrill({ title: "Apps with licensed seats", rows: rows.filter((a) => a.seats).sort((a, b) => b.seats - a.seats) })],
    ["Active users", num(t.active), Gauge, "#10b981", () => setDrill({ title: "Most users first", rows: [...rows].sort((a, b) => b.activeUsers - a.activeUsers) })],
    ["Avg utilization", t.util === null ? "—" : `${t.util}%`, Activity, utilColor(t.util), () => setDrill({ title: "Seats used, lowest first", rows: rows.filter((a) => a.seats).sort((a, b) => (util(a) ?? 0) - (util(b) ?? 0)) })],
    ["Under-used (<60%)", num(t.under.length), Wrench, "#f59e0b", () => setDrill({ title: "Under-used: under 60% of seats in use", rows: t.under.sort((a, b) => (util(a) ?? 0) - (util(b) ?? 0)) })],
    ["Open tickets", num(rows.reduce((s, a) => s + x.tk(a).open.length, 0)), TicketIcon, "#b45309", () => setTdrill({ title: "All applications", rows: rows.flatMap((a) => x.tk(a).all) })],
  ];

  return (
    <>
      <PageHeader title="Applications" sub={`${col.rows.length} applications · ${layout === "groups" ? rows.length : flat.length} shown`} sources={[{ label: "IT Manager workbook", kind: "excel" }, { label: "Tickets: ServiceDesk Plus", kind: "api" }]}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => exportXlsx("Applications", fields, rows)}><Download size={15} /> Export</button>
          {edit && <button type="button" className="btn" onClick={() => fileRef.current?.click()}><FileSpreadsheet size={15} /> Import</button>}
          {edit && <button type="button" className="btn" onClick={() => logoRef.current?.click()}><ImageIcon size={15} /> Logos</button>}
          {edit && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} /> New</button>}
        </div>
      </PageHeader>

      <motion.section variants={itemV} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setOpenL((o) => !o)} className="flex items-center gap-2 text-left">
            <motion.span animate={{ rotate: openL ? 0 : -90 }} className="grid h-8 w-8 place-items-center rounded-xl bg-card shadow-card"><ChevronDown size={16} /></motion.span>
            <span><b className="block text-[17px] font-semibold tracking-[-0.01em]">Application landscape</b><span className="block text-[12px] text-muted">Users, licensed seats, % of seats in use and open tickets, by group</span></span>
          </button>
          {openL && <div className="ml-auto flex flex-wrap gap-2">
            <Segmented size="sm" label="Layout" value={layout} onChange={setLayout} items={[{ id: "groups", label: "Grouped" }, { id: "cards", label: "Cards" }, { id: "list", label: "List" }]} />
            <Segmented size="sm" label="Group by" value={by} onChange={setBy} items={[{ id: "category", label: "By category" }, { id: "hosting", label: "On-prem / Cloud" }, { id: "source", label: "In-house / Vendor" }]} />
          </div>}
        </div>
        <AnimatePresence initial={false}>
          {openL && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 32 }} className="overflow-hidden">
              <div className="flex flex-col gap-4 pb-2">
                <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
                  {kpis.map(([label, value, Icon, color, onClick], i) => (
                    <motion.button key={label} type="button" onClick={onClick} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -2 }}
                      className="card group flex items-center gap-3 p-4 text-left">
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-surface" style={{ color }}><Icon size={19} /></span>
                      <span className="min-w-0 flex-1"><span className="block text-[10.5px] uppercase tracking-wider text-faint">{label}</span><b className="text-[22px] tabular-nums" style={label.startsWith("Avg") ? { color } : undefined}>{value}</b></span>
                      <ArrowUpRight size={15} className="text-faint opacity-0 transition-opacity group-hover:opacity-100" />
                    </motion.button>
                  ))}
                </div>
                <FilterBar active={active$} onClear={() => { setStatus("All"); setCat("All"); setDept("All"); setOwner("All"); setHosting("All"); }}>
                  <Select label="Status" value={status} onChange={setStatus} options={facet("status", (a) => a.status, status, "All statuses", (v) => STATUS_LABEL[v as AppStatus] ?? v)} />
                  <Select label="Category" value={cat} onChange={setCat} options={facet("cat", (a) => a.category, cat, "All categories")} />
                  <Select label="Department" value={dept} onChange={setDept} options={facet("dept", (a) => a.department, dept, "All departments")} />
                  <Select label="Owner" value={owner} onChange={setOwner} options={facet("owner", (a) => a.owner, owner, "All owners")} />
                  <Select label="Hosting" value={hosting} onChange={setHosting} options={facet("hosting", (a) => a.hosting, hosting, "All hosting", (v) => HOSTING_META[v === "—" ? "" : v]?.label ?? v)} />
                </FilterBar>

                {layout === "groups" ? (
                  <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    <AnimatePresence mode="popLayout">{groups.map(([g, list], i) => <GroupCard key={`${by}:${g}`} title={g} by={by} apps={list} index={i} x={x} />)}</AnimatePresence>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="relative min-w-52 flex-1"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an application…" className="h-10 w-full rounded-2xl bg-card pl-9 pr-3 text-[13.5px] shadow-card outline-none focus:shadow-[0_0_0_2px_var(--accent-400)]" /></label>
                      <Segmented size="sm" label="Sort" value={sort} onChange={setSort} items={[{ id: "group", label: "By group" }, { id: "name", label: "A–Z" }, { id: "users", label: "Most users" }, { id: "util", label: "Seats used %" }, { id: "tickets", label: "Open tickets" }]} />
                    </div>
                    {layout === "list" ? (
                      <div className="scroll-thin overflow-x-auto pb-1"><div className="flex min-w-[1020px] flex-col gap-2">
                        <div className={cn(LIST_COLS, "px-4 pb-1 text-[11px] uppercase tracking-wider text-faint")}>{["Application", "Group", "Status", "Users / seats", "Seats used", "Tickets", ""].map((h) => <span key={h} className="font-medium">{h}</span>)}</div>
                        {flat.map(({ a, group, tone }, i) => <ListRow key={a.id} a={a} group={group} tone={tone} i={i} x={x} />)}
                      </div></div>
                    ) : (
                      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                        <AnimatePresence mode="popLayout">{flat.map(({ a, group, tone }, i) => <LogoCard key={a.id} a={a} group={group} tone={tone} i={i} x={x} />)}</AnimatePresence>
                      </div>
                    )}
                    {!flat.length && <p className="py-8 text-center text-[13px] text-muted">No application matches “{q}”.</p>}
                  </div>
                )}
                <p className="text-[12px] text-muted"><b>Seats used %</b> = active users ÷ licensed seats. <span style={{ color: "#10b981" }}>■</span> ≥85% healthy · <span style={{ color: "#3b82f6" }}>■</span> 60–84% OK · <span style={{ color: "#f59e0b" }}>■</span> 45–59% under-used · <span style={{ color: "#f43f5e" }}>■</span> under 45% review seats.</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-4" title="Status mix">
          <Donut center="Apps" data={APP_STATUSES.map((s) => ({ label: STATUS_LABEL[s], value: rows.filter((a) => a.status === s).length, color: COLOR[s] })).filter((d) => d.value)}
            onSlice={(s) => setDrill({ title: s.label, rows: rows.filter((a) => STATUS_LABEL[a.status] === s.label) })} />
          <p className="mt-2 text-[12px] text-faint">{rows.filter((a) => IN_PROGRESS.includes(a.status)).length} in progress (planning → UAT)</p>
        </Panel>
        <Panel className="xl:col-span-4" title="Open tickets by application" sub="ServiceDesk Plus, matched by app name and ticket keywords" bodyClass="scroll-thin max-h-[420px] overflow-y-auto pr-1">
          {rows.some((a) => x.tk(a).open.length) ? <HBars data={rows.map((a) => ({ label: a.name, value: x.tk(a).open.length, sub: `${x.tk(a).last30.length} raised in 30 days` })).filter((d) => d.value).sort((a, b) => b.value - a.value)} onRow={(n) => { const a = rows.find((r) => r.name === n); if (a) goSub(a.id); }} tone={() => "#e0a030"} />
            : <p className="text-[13px] text-faint">No open tickets matched to these apps.</p>}
        </Panel>
        <Panel className="xl:col-span-4" title="Licence use, lowest first" sub="Active users ÷ licensed seats" bodyClass="scroll-thin max-h-[420px] overflow-y-auto pr-1">
          <HBars data={rows.filter((a) => a.seats).sort((a, b) => (util(a) ?? 0) - (util(b) ?? 0)).map((a) => ({ label: a.name, value: util(a) ?? 0, sub: `${num(a.activeUsers)} of ${num(a.seats)} · ${num(Math.max(0, a.seats - a.activeUsers))} unused` }))}
            format={(n) => pct(n)} max={100} tone={(v) => utilColor(v)} onRow={(n) => { const a = rows.find((r) => r.name === n); if (a) goSub(a.id); }} />
        </Panel>
      </div>
      {rows.length === 0 && <Empty title="No applications match" hint="Clear the filters." />}
      {dialogs}
    </>
  );
}
