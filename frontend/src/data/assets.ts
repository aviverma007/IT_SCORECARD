/* Assets, modelled on Snipe-IT: asset tag, model, serial, status label, location, checked-out user,
   purchase/warranty, plus AMC, insurance, return-due and maintenance log. */
import { isoIn } from "@/lib/format";
import { seeded } from "@/lib/utils";
import { DEPARTMENTS, LOCATIONS } from "./common";

export type AssetStatus = "Deployed" | "Ready to deploy" | "Under maintenance" | "To be returned" | "Retired" | "Lost / stolen";
export interface Asset {
  id: string; assetTag: string; name: string; category: string; manufacturer: string; model: string; serial: string; status: AssetStatus;
  location: string; assignedTo: string; department: string; purchaseDate: string; cost: number; warrantyEnd: string;
  amcVendor: string; amcEnd: string; insured: boolean; insurancePolicy: string; insuranceEnd: string; returnDue: string; notes: string;
}
export interface Maintenance { id: string; assetTag: string; type: string; vendor: string; start: string; end: string; cost: number; status: "In progress" | "Completed" | "Scheduled"; notes: string }

const MODELS: Record<string, [string, string, number, string][]> = {
  Laptop: [["Dell", "Latitude 5440", 78000, "LT"], ["HP", "EliteBook 840 G10", 92000, "LT"], ["Lenovo", "ThinkPad E14 Gen 5", 68000, "LT"], ["Apple", "MacBook Air M3", 115000, "LT"]],
  Desktop: [["Dell", "OptiPlex 7010", 52000, "DT"], ["HP", "ProDesk 400 G9", 48000, "DT"]],
  Monitor: [["Dell", "P2423 24\"", 14500, "MN"], ["LG", "27UL500 27\"", 21000, "MN"]],
  Server: [["Dell", "PowerEdge R750", 640000, "SV"], ["HPE", "ProLiant DL380 Gen11", 720000, "SV"]],
  Network: [["Cisco", "Catalyst 9200 48P", 210000, "NW"], ["Fortinet", "FortiGate 100F", 260000, "NW"], ["Aruba", "AP-515", 38000, "NW"]],
  Printer: [["Canon", "imageRUNNER 2630", 145000, "PR"], ["HP", "LaserJet M428", 36000, "PR"]],
  Mobile: [["Samsung", "Galaxy A55", 38000, "MB"], ["Apple", "iPhone 15", 72000, "MB"]],
  UPS: [["APC", "Smart-UPS 3 kVA", 98000, "UP"], ["Vertiv", "Liebert 10 kVA", 285000, "UP"]],
  CCTV: [["Hikvision", "NVR 32ch", 64000, "CC"], ["CP Plus", "Dome 4MP", 4200, "CC"]],
  Projector: [["Epson", "EB-X51", 52000, "PJ"]],
};
const WEIGHT: [string, number][] = [["Laptop", 0.42], ["Desktop", 0.12], ["Monitor", 0.13], ["Server", 0.025], ["Network", 0.07], ["Printer", 0.05], ["Mobile", 0.07], ["UPS", 0.035], ["CCTV", 0.06], ["Projector", 0.02]];
const PEOPLE = ["Aman Gupta", "Ritika Sharma", "Karan Mehta", "Simran Kaur", "Rahul Bansal", "Priya Nair", "Saurabh Jain", "Ankita Verma", "Mohit Sethi", "Neeraj Kapoor", "Tanvi Joshi", "Harsh Vardhan", "Kavya Reddy", "Sahil Arora", "Gaurav Khanna", "Isha Malik"];
const userAssigned = new Set(["Laptop", "Desktop", "Monitor", "Mobile"]);

export function seedAssets(): Asset[] {
  const r = seeded(99);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const pickCat = () => { let x = r(); for (const [c, w] of WEIGHT) { if ((x -= w) <= 0) return c; } return "Laptop"; };
  const counters: Record<string, number> = {};
  const out: Asset[] = [];
  for (let i = 0; i < 180; i++) {
    const cat = pickCat();
    const [mfr, model, cost, code] = pick(MODELS[cat]!);
    counters[code] = (counters[code] ?? 0) + 1;
    const ageDays = Math.floor(r() * 1500);
    const x = r();
    const status: AssetStatus = x < 0.7 ? "Deployed" : x < 0.8 ? "Ready to deploy" : x < 0.87 ? "Under maintenance" : x < 0.93 ? "To be returned" : x < 0.985 ? "Retired" : "Lost / stolen";
    const loc = cat === "Server" || cat === "UPS" && r() < 0.6 ? "Server Room – HO" : r() < 0.55 ? LOCATIONS[0]! : pick(LOCATIONS.slice(1, 6));
    const person = userAssigned.has(cat) && (status === "Deployed" || status === "To be returned") ? pick(PEOPLE) : "";
    const warranty = ageDays < 1095 ? isoIn(1095 - ageDays) : isoIn(-(ageDays - 1095));
    const hasAmc = !userAssigned.has(cat) || (ageDays > 1000 && r() < 0.5);
    const insured = cost > 50000 && r() < 0.75;
    out.push({
      id: `AS${i + 1}`, assetTag: `SWD-${code}-${String(counters[code]).padStart(4, "0")}`, name: `${mfr} ${model}`, category: cat, manufacturer: mfr, model,
      serial: Math.floor(r() * 36 ** 8).toString(36).toUpperCase().padStart(8, "X"), status, location: loc, assignedTo: person,
      department: person ? pick(DEPARTMENTS) : "IT", purchaseDate: isoIn(-ageDays), cost, warrantyEnd: warranty,
      amcVendor: hasAmc ? pick(["Techserve Solutions Pvt Ltd", "Metro Office Automation", "Vision CCTV Solutions", "Apex Power Systems"]) : "",
      amcEnd: hasAmc ? isoIn(Math.floor(r() * 400) - 40) : "", insured, insurancePolicy: insured ? `ICICI-IT-${2400 + i}` : "",
      insuranceEnd: insured ? isoIn(Math.floor(r() * 330) - 15) : "", returnDue: status === "To be returned" ? isoIn(Math.floor(r() * 30) - 12) : "", notes: "",
    });
  }
  return out;
}

export function seedMaintenance(): Maintenance[] {
  const r = seeded(5);
  const types = ["Repair", "Upgrade", "Preventive", "Hardware support", "Software support", "Calibration"];
  const assets = seedAssets().filter((a) => a.status === "Under maintenance" || r() < 0.06);
  return assets.map((a, i) => {
    const s = Math.floor(r() * 60);
    const st: Maintenance["status"] = a.status === "Under maintenance" ? "In progress" : r() < 0.2 ? "Scheduled" : "Completed";
    return { id: `M${i + 1}`, assetTag: a.assetTag, type: types[i % types.length]!, vendor: a.amcVendor || "Techserve Solutions Pvt Ltd", start: isoIn(st === "Scheduled" ? s : -s),
      end: st === "Completed" ? isoIn(-Math.floor(s / 2)) : "", cost: st === "Completed" ? Math.round(r() * 18000) : 0, status: st, notes: "" };
  });
}
