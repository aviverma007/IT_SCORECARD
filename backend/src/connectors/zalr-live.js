/* IT budget vs usage, live from SAP ZALR (Budget Vs Actual) through the VendorGlobe API on server .28.
   VendorGlobe loads /sap/zalr into SQL PDRN.dbo.SAP_ZALR_NP (feed "zalr_np", 13:00 / 17:00) and serves it at
   http://127.0.0.1:5002/zalr_np/rows as {asOn, loadId, rows}; every row carries CALL_KEY = the ZALR view:
     np_summary       one row per WBS: budget, actual, assigned, commitment, available (with GST and basic)
     np_po            PO lines (vendor, PO, item, date, ordered / delivered / still to deliver)
     np_total_actual  actual postings (document, posting date, amount with / without tax)
   Only the IT budget head is kept (Budget Head Description "IT Expenses - FY 26-27"; ZALR_IT_HEAD to change).
   The scorecard checks /zalr_np/health every ZALR_SYNC_MINUTES and pulls rows only when SAP has a new load.
   The last good copy is kept in data/zalr-cache.json. */
import fs from "node:fs";
import path from "node:path";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const CACHE = path.resolve(import.meta.dirname, "../../data/zalr-cache.json");
const base = () => env("ZALR_API", "http://127.0.0.1:5002").replace(/\/$/, "");
const headers = () => ({ Accept: "application/json", ...(env("ZALR_API_TOKEN") ? { "X-PDRN-Token": env("ZALR_API_TOKEN") } : {}) });

export const zalrEnabled = () => env("ZALR_LIVE", "1") !== "0";
export const zalrState = { lines: [], txns: [], vendors: [], vendorPos: [], asOn: null, loadId: null, lastOk: null, lastCheck: null, error: "", stats: null, syncing: false };
/* bump when the shape of what we keep changes: an older saved copy is then ignored and SAP data is pulled again on start */
const CACHE_VERSION = 3;
const save = () => { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); const { syncing, ...rest } = zalrState; fs.writeFileSync(CACHE, JSON.stringify({ ...rest, cacheVersion: CACHE_VERSION })); };

/* SAP text → number ("1,234.50", "1234.50-" = negative) / ISO date / trimmed text */
const num = (v) => { if (v === null || v === undefined || v === "") return 0; if (typeof v === "number") return v; let s = String(v).trim().replace(/,/g, ""); const neg = s.endsWith("-"); if (neg) s = s.slice(0, -1); const n = Number(s); return Number.isFinite(n) ? (neg ? -n : n) : 0; };
const day = (v) => { const s = String(v ?? "").replace(/[^0-9]/g, "").slice(0, 8); return s.length === 8 && s !== "00000000" ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : ""; };
const txt = (v) => String(v ?? "").trim();
const id = (v) => { const s = txt(v); return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s; };
const wbsKey = (v) => txt(v).toUpperCase().replace(/\s+/g, "");
const fyStart = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };
/** month index inside the Indian FY (Apr = 0 … Mar = 11), or -1 outside the current FY */
const fyMonth = (iso) => { if (!iso) return -1; const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, fy = m >= 3 ? y : y - 1; return fy === fyStart() ? (m + 9) % 12 : -1; };
const r2 = (n) => Math.round(n * 100) / 100;

async function getJson(url, ms = 600_000) {
  const r = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}${r.status === 403 ? " (run the scorecard on the same server as the VendorGlobe API, or set ZALR_API_TOKEN)" : ""}`);
  return r.json();
}

/** ZALR rows → the scorecard's budget lines (one per IT WBS) and transactions (PO lines + actual postings).
    Same rules as DASHBOARD_SWD's Cost page (scripts/build_cost_np.py + NonProjectView.tsx):
    · department = purchasing group of the WBS (Summary "P.Grp Name" = EKNAM); IT = ZALR_IT_PGRP (default "IT")
    · utilisation = assigned ÷ budget; actual PO = "Actual PO Sum" (excl GST: Basic Value of WE postings); non-PO = actual − PO
    · PO lines: ordered / delivered with and without GST, still to deliver = ordered − delivered */
export function toScorecard(rows) {
  const pgrp = env("ZALR_IT_PGRP", "IT").toLowerCase();
  const head = env("ZALR_IT_HEAD") ? new RegExp(env("ZALR_IT_HEAD"), "i") : null;   // optional: pick by budget head instead
  const isIt = (r) => (head ? head.test(txt(r.LVL2_DESC)) : txt(r.EKNAM).toLowerCase() === pgrp);
  // CALL_KEY is "np_summary HO1000-RE1060": the view, then the Non-Project definitions of that SAP call
  const view = (r) => txt(r.CALL_KEY).split(/\s+/)[0].toLowerCase();
  const up = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toUpperCase(), v])));
  const by = { np_summary: [], np_po: [], np_total_actual: [] };
  for (const r of up) by[view(r)]?.push(r);

  const lines = new Map();
  for (const r of by.np_summary) {
    const k = wbsKey(r.PSPNR);
    if (!k || lines.has(k) || !isIt(r)) continue;   // one Summary row per WBS (first wins, as the dashboard asserts)
    lines.set(k, { id: k, wbs: txt(r.PSPNR), category: txt(r.POST1) || txt(r.PSPNR), glCode: txt(r.PSPNR), costCenter: txt(r.NAME1) || txt(r.WERKS), owner: txt(r.PROJ_DESC) || txt(r.PROJ_DEF),
      company: txt(r.PROJ_DESC), budgetHead: txt(r.LVL2_DESC), purchasingGroup: txt(r.EKNAM), plant: txt(r.NAME1),
      budget: num(r.O_BUDGET), budgetBasic: num(r.O_BUDGET_BASIC), assigned: num(r.O_ASSI), assignedBasic: num(r.O_ASSI_BASIC), actual: num(r.O_ACT), actualBasic: num(r.O_ACT_BASIC),
      committed: num(r.O_COMIT), committedBasic: num(r.O_COMIT_BASIC), available: num(r.O_AVAIL), availableBasic: num(r.O_AVAIL_BASIC), po: num(r.ACT_PO), poBasic: 0,
      monthly: Array(12).fill(0), monthlyBasic: Array(12).fill(0), hasBudget: true, source: "zalr" });
  }
  // WBS with IT PO lines but no Summary row: kept (no budget), like the dashboard
  for (const r of by.np_po) {
    const k = wbsKey(r.PSPNR);
    if (!k || lines.has(k) || !(head ? false : txt(r.EKNAM).toLowerCase() === pgrp)) continue;
    lines.set(k, { id: k, wbs: txt(r.PSPNR), category: txt(r.POST1) || txt(r.PSPNR), glCode: txt(r.PSPNR), costCenter: txt(r.NAME1_PO) || txt(r.NAME1), owner: txt(r.BUTXT), company: txt(r.BUTXT), budgetHead: "",
      purchasingGroup: txt(r.EKNAM), plant: txt(r.NAME1), budget: 0, budgetBasic: 0, assigned: 0, assignedBasic: 0, actual: 0, actualBasic: 0, committed: 0, committedBasic: 0, available: 0, availableBasic: 0,
      po: 0, poBasic: 0, monthly: Array(12).fill(0), monthlyBasic: Array(12).fill(0), hasBudget: false, source: "zalr" });
  }
  const txns = [];
  for (const r of by.np_po) {
    const l = lines.get(wbsKey(r.PSPNR));
    if (!l) continue;
    const ord = num(r.ORD_EXC), del = num(r.DEL_EXC);
    txns.push({ id: `PO-${id(r.EBELN)}-${id(r.EBELP)}-${l.id}`, wbs: l.wbs, category: l.category, poNo: id(r.EBELN), item: id(r.EBELP), vendor: txt(r.V_NAME), date: day(r.BEDAT),
      description: txt(r.TXZ01), gl: txt(r.TXT50), docType: txt(r.BSART), vendorCode: id(r.LIFNR), plant: txt(r.NAME1) || l.plant, ord: r2(ord), ordGst: r2(num(r.ORD_INC)), del: r2(del), delGst: r2(num(r.DEL_INC)),
      amount: r2(num(r.ORD_INC)), amountBasic: r2(ord), stillToDeliver: r2(ord - del), type: ord - del > 0.5 ? "PO" : "PO delivered", source: "zalr" });
  }
  // Total Actual Invoice Details: every posting on an IT WBS, plus any posting whose own purchasing group is IT
  const itRow = (r) => (head ? false : txt(r.EKNAM).toLowerCase() === pgrp || txt(r.EKGRP).toLowerCase() === pgrp);
  by.np_total_actual.forEach((r, i) => {
    const l = lines.get(wbsKey(r.PSPNR));
    if (!l && !itRow(r)) return;
    const d = day(r.BUDAT) || day(r.BLDAT);
    const gst = num(r.HSL), basic = num(r.BASIC), isPo = txt(r.BLART) === "WE";
    if (l?.hasBudget) {
      if (isPo) l.poBasic += basic;
      const m = fyMonth(d);
      if (m >= 0) { l.monthly[m] += gst; l.monthlyBasic[m] += basic; }
    }
    txns.push({ id: `AC-${id(r.BELNR)}-${txt(r.GJAHR)}-${i}`, wbs: l?.wbs ?? txt(r.PSPNR), category: l?.category ?? (txt(r.POST1) || txt(r.PSPNR)), inScope: !!l?.hasBudget,
      poNo: id(r.EBELN), item: id(r.EBELP), docNo: id(r.BELNR), docType: txt(r.BLART), docDate: day(r.BLDAT), date: d,
      vendor: txt(r.V_NAME), vendorCode: id(r.LIFNR), purchasingGroup: txt(r.EKGRP), pgName: txt(r.EKNAM),
      header: txt(r.BKTXT), description: txt(r.BKTXT) || txt(r.SGTXT) || txt(r.TXT50), refText: txt(r.SGTXT), assignment: txt(r.ZUONR),
      glCode: id(r.RACCT), gl: txt(r.TXT50), profitCenter: id(r.PRCTR_R), busTransaction: txt(r.VRGNG), taxCode: txt(r.MWSKZ),
      amount: r2(gst), amountBasic: r2(basic), taxValue: r2(num(r.TAX_AMT)), withTax: r2(num(r.GST_AMT)), year: txt(r.GJAHR), companyCode: txt(r.RBUKRS), invoiceNo: txt(r.XBLNR),
      type: isPo ? "Invoice" : "Non-PO actual", source: "zalr" });
  });
  const R = (o, keys) => { for (const k of keys) o[k] = r2(o[k]); return o; };
  const out = [...lines.values()].map((l) => R({ ...l, monthly: l.monthly.map(r2), monthlyBasic: l.monthlyBasic.map(r2) },
    ["budget", "budgetBasic", "assigned", "assignedBasic", "actual", "actualBasic", "committed", "committedBasic", "available", "availableBasic", "po", "poBasic"]));
  out.sort((a, b) => b.assigned - a.assigned || b.budget - a.budget);
  return { lines: out, txns, stats: { rows: rows.length, summaryRows: by.np_summary.length, poLines: txns.filter((t) => t.ord !== undefined).length, postings: txns.filter((t) => t.ord === undefined).length,
    heads: [...new Set(by.np_summary.map((r) => txt(r.LVL2_DESC)))].filter(Boolean), groups: [...new Set(by.np_summary.map((r) => txt(r.EKNAM)))].filter(Boolean),
    views: Object.entries(up.reduce((m, r) => ((m[view(r) || "?"] = (m[view(r) || "?"] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${n}`) } };
}

/** Vendors and their POs for the Vendor management tab, from the same IT PO lines and postings. */
// keyed by vendor name: PO lines and postings don't always both carry the vendor code
const vkey = (name) => `V_${txt(name).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48) || "UNKNOWN"}`;
export function vendorsFrom(lines, txns) {
  const plantOf = new Map(lines.map((l) => [l.wbs, l.plant || l.costCenter]));
  const pos = new Map(), vend = new Map();
  const V = (name, code) => {
    const k = vkey(name);
    if (vend.has(k)) { const v = vend.get(k); if (code && v.vendorCode === "—") v.vendorCode = code; return v; }
    if (!vend.has(k)) vend.set(k, { id: k, vendor: txt(name) || "Unknown vendor", vendorCode: code || "—", category: "", city: "", contact: "", rating: 0, invoiced: 0, invoicedBasic: 0, _wbs: new Map(), _plant: new Map(), source: "zalr" });
    return vend.get(k);
  };
  for (const t of txns) {
    if (t.ord === undefined) continue;
    const v = V(t.vendor, t.vendorCode);
    const k = `${t.poNo}|${v.id}`;
    const p = pos.get(k) ?? { id: k, vendorId: v.id, poNo: t.poNo, poDate: t.date, description: t.description, value: 0, delivered: 0, valueGst: 0, deliveredGst: 0, lines: 0, wbs: [], lastDelivery: "", source: "zalr" };
    p.value += t.ord; p.delivered += t.del ?? 0; p.valueGst += t.ordGst ?? t.ord; p.deliveredGst += t.delGst ?? t.del ?? 0; p.lines++;
    if (t.date && (!p.poDate || t.date < p.poDate)) p.poDate = t.date;
    if (!p.wbs.includes(t.category)) p.wbs.push(t.category);
    pos.set(k, p);
    v._wbs.set(t.category, (v._wbs.get(t.category) ?? 0) + t.ord);
    const pl = t.plant || plantOf.get(t.wbs) || ""; if (pl) v._plant.set(pl, (v._plant.get(pl) ?? 0) + t.ord);
  }
  const byPo = new Map(); for (const p of pos.values()) (byPo.get(p.poNo) ?? byPo.set(p.poNo, []).get(p.poNo)).push(p);
  for (const t of txns) {
    if (t.ord !== undefined || !t.vendor) continue;
    const v = V(t.vendor, t.vendorCode);
    v.invoiced += t.amount; v.invoicedBasic += t.amountBasic ?? t.amount;
    if (t.type === "Invoice" && t.poNo) for (const p of byPo.get(t.poNo) ?? []) if (p.vendorId === v.id && (!p.lastDelivery || t.date > p.lastDelivery)) p.lastDelivery = t.date;
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const vendors = [...vend.values()].map(({ _wbs, _plant, ...v }) => ({ ...v, category: top(_wbs) || "Non-PO only", city: top(_plant) || "—", invoiced: r2(v.invoiced), invoicedBasic: r2(v.invoicedBasic) }));
  const poList = [...pos.values()].map((p) => ({ ...p, value: r2(p.value), delivered: r2(p.delivered), valueGst: r2(p.valueGst), deliveredGst: r2(p.deliveredGst),
    description: p.lines > 1 ? `${p.description} (+${p.lines - 1} lines)` : p.description }));
  return { vendors, pos: poList };
}

/** Check the VendorGlobe API; pull and rebuild only when SAP has a new load (or force). */
export async function syncZalr({ force = false } = {}) {
  if (zalrState.syncing) return { ok: true, skipped: "already syncing" };
  zalrState.syncing = true; zalrState.lastCheck = new Date().toISOString();
  try {
    let loadId = null;
    try { const h = await getJson(`${base()}/zalr_np/health`, 30_000); loadId = h?.snapshot?.loadId ?? null; } catch { /* health is optional: fall back to always pulling */ }
    if (!force && loadId !== null && loadId === zalrState.loadId && zalrState.lines.length) { zalrState.error = ""; return { ok: true, changed: false, loadId }; }
    const ans = await getJson(`${base()}/zalr_np/rows`);
    const { lines, txns, stats } = toScorecard(ans.rows ?? []);
    if (!lines.length) throw new Error(`no IT WBS in ZALR (${stats.rows} rows; views: ${stats.views.join(", ")}; purchasing groups seen: ${stats.groups.slice(0, 12).join(", ") || "none"})`);
    const vp = vendorsFrom(lines, txns);
    Object.assign(zalrState, { lines, txns, vendors: vp.vendors, vendorPos: vp.pos, stats, asOn: ans.asOn ?? null, loadId: ans.loadId ?? loadId, lastOk: new Date().toISOString(), error: "" });
    save();
    console.log(`[zalr] IT budget: ${lines.length} WBS, ${txns.length} PO lines + postings (SAP load ${zalrState.loadId}, as on ${zalrState.asOn})`);
    return { ok: true, changed: true, count: lines.length, txns: txns.length };
  } catch (e) {
    zalrState.error = e.message;
    console.warn(`[zalr] ${e.message}`);
    return { ok: false, error: e.message };
  } finally { zalrState.syncing = false; }
}

/** Ask the VendorGlobe API to load ZALR from SAP now (allowed from the same server). */
export async function refreshFromSap() {
  const r = await fetch(`${base()}/zalr_np/refresh`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, message: body.message ?? body.error ?? `HTTP ${r.status}` };
}

export const zalrMinutes = () => Math.max(1, Number(env("ZALR_SYNC_MINUTES", "5")) || 5);
export const zalrLive = () => zalrEnabled() && zalrState.lines.length > 0;
/** Last good copy from disk (only if it was written by this version of the code). */
function loadCache() {
  try {
    const c = JSON.parse(fs.readFileSync(CACHE, "utf8"));
    if (c.cacheVersion !== CACHE_VERSION) { console.log("[zalr] saved copy is from an older version: pulling fresh from ZALR"); return; }
    Object.assign(zalrState, c, { syncing: false });
  } catch { /* first run */ }
}
loadCache();

export function scheduleZalr() {
  if (!zalrEnabled()) return;
  void syncZalr();
  setInterval(() => void syncZalr(), zalrMinutes() * 60_000);
}
