/**
 * ZALR report API mapping. ZALR is the custom SAP report; set the endpoint paths
 * and the column names it returns here. Everything below the line is what the
 * scorecard expects – only change the left-hand side of each mapping.
 *
 * Responses may be a plain JSON array, OData v2 ({ d: { results: [] } }) or OData v4 ({ value: [] }).
 */
export const ZALR = {
  endpoints: {
    budget: "/sap/opu/odata/sap/ZALR_SRV/BudgetSet?$format=json",        // one row per budget head (GL / cost centre)
    budgetMonthly: "/sap/opu/odata/sap/ZALR_SRV/ActualsSet?$format=json", // actual per head per fiscal period (optional)
    txns: "/sap/opu/odata/sap/ZALR_SRV/PoInvoiceSet?$format=json",       // POs and invoices per head (drill-down)
    vendors: "/sap/opu/odata/sap/ZALR_SRV/VendorSet?$format=json",
    vendorPos: "/sap/opu/odata/sap/ZALR_SRV/VendorPoSet?$format=json",   // PO value and delivered (GR) value
  },
  // ------------------------------------------------------------------
  budget: (r) => ({ id: r.GL_ACCOUNT, category: r.BUDGET_HEAD ?? r.GL_TEXT, glCode: r.GL_ACCOUNT, costCenter: r.COST_CENTER ?? "IT-HO", owner: r.OWNER ?? "",
    budget: num(r.BUDGET_AMT), committed: num(r.COMMITTED_AMT), actual: num(r.ACTUAL_AMT), monthly: [] }),
  /** fiscal period 1 = April */
  budgetMonthly: (r) => ({ glCode: r.GL_ACCOUNT, period: Number(r.FISCAL_PERIOD), amount: num(r.ACTUAL_AMT) }),
  txn: (r) => ({ id: `${r.DOC_NO}-${r.ITEM ?? 0}`, category: r.BUDGET_HEAD ?? r.GL_TEXT, poNo: r.PO_NUMBER, vendor: r.VENDOR_NAME, date: sapDate(r.DOC_DATE),
    description: r.TEXT ?? "", amount: num(r.AMOUNT), type: r.DOC_TYPE === "PO" ? "PO" : "Invoice" }),
  vendor: (r) => ({ id: r.LIFNR, vendor: r.NAME1, vendorCode: r.LIFNR, category: r.VENDOR_GROUP ?? "", city: r.CITY ?? r.ORT01 ?? "", contact: r.EMAIL ?? "", rating: 0 }),
  vendorPo: (r) => ({ id: `${r.EBELN}`, vendorId: r.LIFNR, poNo: r.EBELN, poDate: sapDate(r.BEDAT), description: r.TXZ01 ?? "", value: num(r.PO_VALUE ?? r.NETWR),
    delivered: num(r.GR_VALUE ?? r.DELIVERED_VALUE), lastDelivery: sapDate(r.LAST_GR_DATE) }),
};

function num(v) { const n = Number(String(v ?? 0).replace(/,/g, "")); return Number.isFinite(n) ? n : 0; }
/** Accepts 20261202, "2026-12-02" or OData "/Date(1764633600000)/". */
export function sapDate(v) {
  if (!v) return "";
  const s = String(v);
  const m = s.match(/Date\((\d+)\)/);
  if (m) return new Date(Number(m[1])).toISOString().slice(0, 10);
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s.slice(0, 10);
}
