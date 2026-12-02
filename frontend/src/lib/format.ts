/* Indian formats: ₹ with Lakh / Crore, en-IN dates. */
export const TODAY = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; })();

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (n: number, base = TODAY) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
export const isoIn = (n: number) => iso(addDays(n));
export const parse = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T12:00:00`) : null);
/** Whole days from today to the date (negative = in the past). */
export const daysTo = (s?: string) => { const d = parse(s); return d ? Math.round((d.getTime() - TODAY.getTime()) / 86400000) : NaN; };

const fDate = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fShort = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" });
export const date = (s?: string) => { const d = parse(s); return d ? fDate.format(d) : "—"; };
export const dateShort = (s?: string) => { const d = parse(s); return d ? fShort.format(d) : "—"; };

export const num = (n: number) => Math.round(n).toLocaleString("en-IN");
export const pct = (n: number, d = 0) => `${(Number.isFinite(n) ? n : 0).toFixed(d)}%`;
export function inr(n: number, compact = true) {
  if (!Number.isFinite(n)) return "₹0";
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  if (!compact) return `${s}₹${Math.round(a).toLocaleString("en-IN")}`;
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)} L`;
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1)}K`;
  return `${s}₹${Math.round(a)}`;
}
export const relDays = (n: number) =>
  !Number.isFinite(n) ? "—" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
