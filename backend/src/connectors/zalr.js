import { getJson } from "./http.js";
import { ZALR } from "./zalr.config.js";

const env = process.env;
const rows = (r) => (Array.isArray(r) ? r : r?.d?.results ?? r?.value ?? r?.data ?? []);
async function call(path) {
  if (!env.ZALR_BASE_URL) throw new Error("ZALR is not configured (ZALR_BASE_URL in .env)");
  const auth = env.ZALR_USER ? { Authorization: `Basic ${Buffer.from(`${env.ZALR_USER}:${env.ZALR_PASSWORD}`).toString("base64")}` } : {};
  const sep = path.includes("?") ? "&" : "?";
  return rows(await getJson(`${env.ZALR_BASE_URL}${path}${env.ZALR_SAP_CLIENT ? `${sep}sap-client=${env.ZALR_SAP_CLIENT}` : ""}`, { headers: { Accept: "application/json", ...auth } }));
}

export async function fetchBudget() {
  const lines = (await call(ZALR.endpoints.budget)).map(ZALR.budget);
  if (ZALR.endpoints.budgetMonthly) {
    try {
      const m = (await call(ZALR.endpoints.budgetMonthly)).map(ZALR.budgetMonthly);
      for (const l of lines) {
        l.monthly = Array(12).fill(0);
        for (const x of m) if (x.glCode === l.glCode && x.period >= 1 && x.period <= 12) l.monthly[x.period - 1] += x.amount;
      }
    } catch (e) { console.warn("ZALR monthly actuals skipped:", e.message); }
  }
  const txns = ZALR.endpoints.txns ? (await call(ZALR.endpoints.txns)).map(ZALR.txn) : [];
  return { lines, txns };
}

export async function fetchVendors() {
  const vendors = (await call(ZALR.endpoints.vendors)).map(ZALR.vendor);
  const pos = (await call(ZALR.endpoints.vendorPos)).map(ZALR.vendorPo);
  return { vendors, pos };
}
