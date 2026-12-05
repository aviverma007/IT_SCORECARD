/* ZALR report API: budget lines, PO transactions and vendor delivery status.
   Sample shapes; field names map 1:1 to the backend connector (backend/src/connectors/zalr.js). */
import { TODAY, iso, isoIn } from "@/lib/format";
import { seeded } from "@/lib/utils";

export const FY_MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
/** Index of the current month inside the Indian FY (Apr = 0). */
export const FY_NOW = (TODAY.getMonth() + 9) % 12;
export const FY_LABEL = (() => { const y = TODAY.getMonth() >= 3 ? TODAY.getFullYear() : TODAY.getFullYear() - 1; return `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}`; })();

export interface BudgetLine {
  id: string; category: string; glCode: string; costCenter: string; owner: string; budget: number; committed: number; actual: number; monthly: number[];
  /* live from SAP ZALR: */ wbs?: string; company?: string; budgetHead?: string; purchasingGroup?: string; assigned?: number; available?: number;
  budgetBasic?: number; actualBasic?: number; committedBasic?: number; monthlyBasic?: number[]; source?: string;
  assignedBasic?: number; availableBasic?: number; po?: number; poBasic?: number; plant?: string; hasBudget?: boolean;
}
export interface Txn {
  id: string; category: string; poNo: string; vendor: string; date: string; description: string; amount: number; type: "PO" | "Invoice" | "PO delivered" | "Non-PO actual";
  /* live from SAP ZALR: */ wbs?: string; amountBasic?: number; delivered?: number; stillToDeliver?: number; docNo?: string; docType?: string; invoiceNo?: string; item?: string;
  /* PO lines: */ ord?: number; ordGst?: number; del?: number; delGst?: number; gl?: string; vendorCode?: string; plant?: string;
  /* actual postings (ZALR Total Actual Invoice Details): */ docDate?: string; header?: string; purchasingGroup?: string; pgName?: string; glCode?: string; refText?: string; assignment?: string;
  profitCenter?: string; busTransaction?: string; taxCode?: string; taxValue?: number; withTax?: number; year?: string; companyCode?: string; inScope?: boolean;
}

const CATS: [string, string, number, string][] = [
  ["Hardware – laptops & desktops", "620110", 9500000, "Vikas Yadav"],
  ["Servers & storage", "620120", 4200000, "Neha Arora"],
  ["Network & Wi-Fi", "620130", 3100000, "Rohit Malhotra"],
  ["Software licences", "620210", 11800000, "Anirudh Verma"],
  ["Cloud & hosting", "620220", 2600000, "Anirudh Verma"],
  ["AMC & support", "620310", 3400000, "Vikas Yadav"],
  ["Internet & telecom", "620410", 2900000, "Rohit Malhotra"],
  ["Security (firewall, EDR)", "620510", 3800000, "Neha Arora"],
  ["CCTV & access control", "620610", 1700000, "Pooja Rawat"],
  ["IT services / outsourcing", "620710", 2400000, "Anirudh Verma"],
];
export const VENDOR_NAMES = [
  "Nexa Infotech Pvt Ltd", "Techserve Solutions Pvt Ltd", "Orbit Computers", "Primeline Distribution", "CloudNine Systems", "Netlink Telecom Services",
  "SecureEdge Technologies", "Vision CCTV Solutions", "Bluechip Peripherals", "Indus Software Partners", "Apex Power Systems", "Skyline Networks",
  "DataVault Services", "Metro Office Automation", "Crestline IT Services", "Zenith Licensing Pvt Ltd", "Optima Hosting", "Galaxy Infra Projects",
  "Rapid Print Solutions", "Unity Cabling Works", "Fortline Security", "Northstar Consulting",
];
const CAT_VENDORS: Record<string, number[]> = { 0: [0, 2, 3, 8], 1: [1, 12, 4], 2: [11, 19, 5], 3: [15, 9, 3], 4: [16, 4], 5: [13, 1, 18], 6: [5, 11], 7: [6, 20], 8: [7, 17], 9: [14, 21, 9] };

export function seedBudget(): BudgetLine[] {
  const r = seeded(7);
  return CATS.map(([category, glCode, budget, owner], i) => {
    const pace = 0.55 + r() * 0.6; // some lines over-run
    const monthly = FY_MONTHS.map((_, m) => (m <= FY_NOW ? Math.round((budget / 12) * pace * (0.5 + r() * 1.0) / 1000) * 1000 : 0));
    const actual = monthly.reduce((a, b) => a + b, 0);
    const committed = Math.round((budget * (0.04 + r() * 0.16)) / 1000) * 1000;
    return { id: `B${String(i + 1).padStart(2, "0")}`, category, glCode, costCenter: "IT-HO", owner, budget, committed, actual, monthly };
  });
}

export function seedTxns(): Txn[] {
  const r = seeded(11);
  const out: Txn[] = [];
  const budget = seedBudget();
  budget.forEach((b, i) => {
    const vs = CAT_VENDORS[i] ?? [0];
    let left = b.actual;
    let n = 0;
    while (left > 0 && n < 9) {
      const amt = n === 8 ? left : Math.min(left, Math.round((b.actual * (0.08 + r() * 0.22)) / 1000) * 1000);
      left -= amt;
      const m = Math.floor(r() * (FY_NOW + 1));
      const d = new Date(TODAY.getFullYear() - (TODAY.getMonth() < 3 ? 1 : 0), 3 + m, 1 + Math.floor(r() * 27), 12);
      out.push({ id: `T${i}-${n}`, category: b.category, poNo: `45000${String(1200 + i * 20 + n)}`, vendor: VENDOR_NAMES[vs[n % vs.length]!]!, date: iso(d > TODAY ? TODAY : d),
        description: `${b.category.split(" (")[0]} – ${["supply", "renewal", "installation", "AMC", "subscription"][n % 5]}`, amount: amt, type: "Invoice" });
      n++;
    }
    if (b.committed) out.push({ id: `T${i}-c`, category: b.category, poNo: `45000${1290 + i}`, vendor: VENDOR_NAMES[vs[0]!]!, date: isoIn(-Math.floor(r() * 30)), description: "Open PO – pending invoice", amount: b.committed, type: "PO" });
  });
  return out;
}

export interface Vendor { id: string; vendor: string; vendorCode: string; category: string; city: string; contact: string; rating: number; invoiced?: number; invoicedBasic?: number; source?: string }
export interface VendorPO { id: string; vendorId: string; poNo: string; poDate: string; description: string; value: number; delivered: number; lastDelivery: string; valueGst?: number; deliveredGst?: number; lines?: number; wbs?: string[]; source?: string }

export function seedVendors(): Vendor[] {
  const cats = ["Hardware", "Servers", "Peripherals", "Distribution", "Cloud", "Telecom", "Security", "CCTV", "Peripherals", "Software", "Power", "Network", "Backup", "Printers", "Services", "Licensing", "Hosting", "Civil / infra", "Printers", "Cabling", "Security", "Consulting"];
  const cities = ["Gurugram", "New Delhi", "Noida", "Gurugram", "Faridabad", "New Delhi"];
  return VENDOR_NAMES.map((v, i) => ({ id: `V${String(i + 1).padStart(3, "0")}`, vendor: v, vendorCode: `10${String(4100 + i * 7)}`, category: cats[i] ?? "Services", city: cities[i % cities.length]!, contact: "", rating: 3 + ((i * 7) % 3) }));
}

export function seedVendorPOs(): VendorPO[] {
  const r = seeded(23);
  const out: VendorPO[] = [];
  seedVendors().forEach((v, i) => {
    const weight = Math.pow(1 - i / 26, 2.2); // a few large vendors, a long tail
    const n = 2 + Math.floor(r() * 6);
    for (let j = 0; j < n; j++) {
      const value = Math.round((150000 + r() * 2400000 * weight * 3) / 1000) * 1000;
      const age = Math.floor(r() * 300);
      const fully = r() < 0.55 && age > 25;
      const delivered = fully ? value : Math.round((value * (age > 150 ? r() * 0.5 : r() * 0.9)) / 1000) * 1000;
      out.push({ id: `${v.id}-${j}`, vendorId: v.id, poNo: `45000${3000 + i * 10 + j}`, poDate: isoIn(-age), description: `${v.category} order ${j + 1}`, value, delivered,
        lastDelivery: delivered ? isoIn(-Math.floor(age * r())) : "" });
    }
  });
  return out;
}
