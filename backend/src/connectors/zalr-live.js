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
export const zalrState = { lines: [], txns: [], asOn: null, loadId: null, lastOk: null, lastCheck: null, error: "", stats: null, syncing: false };
try { Object.assign(zalrState, JSON.parse(fs.readFileSync(CACHE, "utf8"))); zalrState.syncing = false; } catch { /* first run */ }
const save = () => { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); const { syncing, ...rest } = zalrState; fs.writeFileSync(CACHE, JSON.stringify(rest)); };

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

/** ZALR rows → the scorecard's budget heads (one per IT WBS) and transactions (PO lines + actual postings). */
export function toScorecard(rows) {
  const head = new RegExp(env("ZALR_IT_HEAD", "^IT\\b"), "i");
  // CALL_KEY is "np_summary HO1000-RE1060": the view, then the Non-Project definitions of that SAP call
  const view = (r) => txt(r.CALL_KEY).split(/\s+/)[0].toLowerCase();
  const up = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toUpperCase(), v])));
  const summary = up.filter((r) => view(r) === "np_summary" && head.test(txt(r.LVL2_DESC)));
  const lines = new Map();
  for (const r of summary) {
    const k = wbsKey(r.PSPNR);
    if (!k) continue;
    const l = lines.get(k) ?? { id: k, wbs: txt(r.PSPNR), category: txt(r.POST1) || txt(r.PSPNR), glCode: txt(r.PSPNR), costCenter: txt(r.NAME1) || txt(r.WERKS), owner: txt(r.PROJ_DESC) || txt(r.PROJ_DEF),
      company: txt(r.PROJ_DESC), budgetHead: txt(r.LVL2_DESC), purchasingGroup: txt(r.EKNAM),
      budget: 0, actual: 0, committed: 0, assigned: 0, available: 0, budgetBasic: 0, actualBasic: 0, committedBasic: 0, monthly: Array(12).fill(0), monthlyBasic: Array(12).fill(0), source: "zalr" };
    l.budget += num(r.O_BUDGET); l.actual += num(r.O_ACT); l.committed += num(r.O_COMIT); l.assigned += num(r.O_ASSI); l.available += num(r.O_AVAIL);
    l.budgetBasic += num(r.O_BUDGET_BASIC); l.actualBasic += num(r.O_ACT_BASIC); l.committedBasic += num(r.O_COMIT_BASIC);
    lines.set(k, l);
  }
  const txns = [];
  const pos = up.filter((r) => view(r) === "np_po" && lines.has(wbsKey(r.PSPNR)));
  for (const r of pos) {
    const l = lines.get(wbsKey(r.PSPNR));
    const still = num(r.STD_EXC);
    txns.push({ id: `PO-${id(r.EBELN)}-${id(r.EBELP)}-${l.id}`, wbs: l.wbs, category: l.category, poNo: id(r.EBELN), item: id(r.EBELP), vendor: txt(r.V_NAME), date: day(r.BEDAT),
      description: txt(r.TXZ01), amount: r2(num(r.ORD_INC)), amountBasic: r2(num(r.ORD_EXC)), delivered: r2(num(r.DEL_INC)), stillToDeliver: r2(still), type: still > 0 ? "PO" : "PO delivered", source: "zalr" });
  }
  const acts = up.filter((r) => view(r) === "np_total_actual" && lines.has(wbsKey(r.PSPNR)));
  acts.forEach((r, i) => {
    const l = lines.get(wbsKey(r.PSPNR));
    const d = day(r.BUDAT) || day(r.BLDAT);
    const gst = num(r.GST_AMT) || num(r.HSL), basic = num(r.BASIC) || num(r.HSL);
    const m = fyMonth(d);
    if (m >= 0) { l.monthly[m] += gst; l.monthlyBasic[m] += basic; }
    txns.push({ id: `AC-${id(r.BELNR)}-${txt(r.GJAHR)}-${i}`, wbs: l.wbs, category: l.category, poNo: id(r.EBELN) || id(r.BELNR), docNo: id(r.BELNR), docType: txt(r.BLART), vendor: txt(r.V_NAME) || txt(r.EKNAM),
      date: d, description: txt(r.SGTXT) || txt(r.BKTXT) || txt(r.TXT50), amount: r2(gst), amountBasic: r2(basic), invoiceNo: txt(r.XBLNR), type: txt(r.BLART) === "WE" ? "Invoice" : "Non-PO actual", source: "zalr" });
  });
  const out = [...lines.values()].map((l) => ({ ...l, budget: r2(l.budget), actual: r2(l.actual), committed: r2(l.committed), assigned: r2(l.assigned), available: r2(l.available),
    budgetBasic: r2(l.budgetBasic), actualBasic: r2(l.actualBasic), committedBasic: r2(l.committedBasic), monthly: l.monthly.map(r2), monthlyBasic: l.monthlyBasic.map(r2) }));
  out.sort((a, b) => b.budget - a.budget);
  return { lines: out, txns, stats: { rows: rows.length, summaryRows: summary.length, poLines: pos.length, postings: acts.length, heads: [...new Set(up.filter((r) => view(r) === "np_summary").map((r) => txt(r.LVL2_DESC)))].filter(Boolean),
    views: Object.entries(up.reduce((m, r) => ((m[view(r) || "?"] = (m[view(r) || "?"] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${n}`) } };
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
    if (!lines.length) throw new Error(`no IT budget heads in ZALR (${stats.rows} rows; views: ${stats.views.join(", ")}; budget heads seen: ${stats.heads.slice(0, 8).join(", ") || "none"})`);
    Object.assign(zalrState, { lines, txns, stats, asOn: ans.asOn ?? null, loadId: ans.loadId ?? loadId, lastOk: new Date().toISOString(), error: "" });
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
export function scheduleZalr() {
  if (!zalrEnabled()) return;
  void syncZalr();
  setInterval(() => void syncZalr(), zalrMinutes() * 60_000);
}
