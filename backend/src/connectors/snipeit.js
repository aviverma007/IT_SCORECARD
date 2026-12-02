/* Snipe-IT /api/v1/hardware → assets. AMC and insurance come from Snipe-IT custom fields (names below). */
import { getJson } from "./http.js";

const env = process.env;
const CF = { amcVendor: "AMC Vendor", amcEnd: "AMC End Date", insurancePolicy: "Insurance Policy", insuranceEnd: "Insurance End Date", returnDue: "Return Due" };
const STATUS = { deployed: "Deployed", deployable: "Ready to deploy", pending: "Under maintenance", undeployable: "Under maintenance", archived: "Retired" };
const d = (x) => (x?.date ?? x ?? "").toString().slice(0, 10);
const cf = (a, k) => a.custom_fields?.[CF[k]]?.value ?? "";

export function mapAsset(a) {
  const label = a.status_label?.name ?? "";
  const status = /return/i.test(label) ? "To be returned" : /lost|stolen/i.test(label) ? "Lost / stolen" : a.assigned_to ? "Deployed" : STATUS[a.status_label?.status_meta] ?? label;
  return {
    id: `SI${a.id}`, assetTag: a.asset_tag, name: a.name || a.model?.name || "", category: a.category?.name ?? "", manufacturer: a.manufacturer?.name ?? "", model: a.model?.name ?? "",
    serial: a.serial ?? "", status, location: a.location?.name ?? a.rtd_location?.name ?? "", assignedTo: a.assigned_to?.name ?? "", department: a.assigned_to?.department?.name ?? "",
    purchaseDate: d(a.purchase_date), cost: Number(String(a.purchase_cost ?? 0).replace(/,/g, "")) || 0, warrantyEnd: d(a.warranty_expires),
    amcVendor: cf(a, "amcVendor"), amcEnd: cf(a, "amcEnd"), insured: !!cf(a, "insurancePolicy"), insurancePolicy: cf(a, "insurancePolicy"), insuranceEnd: cf(a, "insuranceEnd"),
    returnDue: cf(a, "returnDue") || d(a.expected_checkin), notes: a.notes ?? "",
  };
}

export async function fetchAssets() {
  if (!env.SNIPEIT_URL || !env.SNIPEIT_TOKEN) throw new Error("Snipe-IT is not configured (SNIPEIT_* in .env)");
  const out = [];
  for (let offset = 0; ; offset += 500) {
    const r = await getJson(`${env.SNIPEIT_URL}/api/v1/hardware?limit=500&offset=${offset}`, { headers: { Authorization: `Bearer ${env.SNIPEIT_TOKEN}`, Accept: "application/json" } });
    out.push(...(r?.rows ?? []).map(mapAsset));
    if (!r?.rows?.length || out.length >= (r.total ?? 0)) break;
  }
  return out;
}
