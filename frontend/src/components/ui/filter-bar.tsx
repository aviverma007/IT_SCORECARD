import type { ReactNode } from "react";
import { motion } from "motion/react";
import { addDays, iso, TODAY } from "@/lib/format";
import { Filter, RotateCcw } from "@/lib/icons";
import { itemV, Select } from "./primitives";

export function FilterBar({ children, onClear, active }: { children: ReactNode; onClear?: () => void; active?: number }) {
  return (
    <motion.div variants={itemV} className="card sk-bar flex flex-wrap items-center gap-2 p-2.5 sm:p-3">
      <span className="inline-flex items-center gap-1.5 px-1.5 text-[12.5px] font-semibold text-muted"><Filter size={15} /> Filters</span>
      {children}
      {onClear && !!active && (
        <button type="button" onClick={onClear} className="btn btn-ghost btn-sm ml-auto"><RotateCcw size={14} /> Clear {active}</button>
      )}
    </motion.div>
  );
}

export type PeriodKey = "7d" | "30d" | "90d" | "mtd" | "qtd" | "fytd" | "all" | "custom";
export interface Period { key: PeriodKey; from: string; to: string }
const LABEL: Record<PeriodKey, string> = { "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", mtd: "This month", qtd: "This quarter", fytd: "This FY (Apr–Mar)", all: "All time", custom: "Custom range" };

export function periodRange(key: PeriodKey, custom?: { from: string; to: string }): Period {
  const to = iso(TODAY);
  const y = TODAY.getFullYear(), m = TODAY.getMonth();
  switch (key) {
    case "7d": return { key, from: iso(addDays(-6)), to };
    case "30d": return { key, from: iso(addDays(-29)), to };
    case "90d": return { key, from: iso(addDays(-89)), to };
    case "mtd": return { key, from: iso(new Date(y, m, 1, 12)), to };
    case "qtd": { const fq = Math.floor(((m + 9) % 12) / 3); const startM = (fq * 3 + 3) % 12; const sy = startM > m ? y - 1 : y; return { key, from: iso(new Date(sy, startM, 1, 12)), to }; }
    case "fytd": return { key, from: iso(new Date(m >= 3 ? y : y - 1, 3, 1, 12)), to };
    case "all": return { key, from: "2000-01-01", to: "2100-01-01" };
    case "custom": return { key, from: custom?.from ?? iso(addDays(-29)), to: custom?.to ?? to };
  }
}

export function PeriodPicker({ value, onChange, keys = ["7d", "30d", "90d", "mtd", "qtd", "fytd", "custom"] }: { value: Period; onChange: (p: Period) => void; keys?: PeriodKey[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select label="Period" value={value.key} onChange={(k) => onChange(periodRange(k as PeriodKey, value))} options={keys.map((k) => ({ value: k, label: LABEL[k] }))} />
      {value.key === "custom" && (
        <span className="flex items-center gap-1.5">
          <input type="date" aria-label="From" className="input h-9 w-[150px] rounded-full" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value })} />
          <span className="text-faint">→</span>
          <input type="date" aria-label="To" className="input h-9 w-[150px] rounded-full" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value })} />
        </span>
      )}
    </div>
  );
}
export const inPeriod = (d: string | undefined, p: Period) => !!d && d.slice(0, 10) >= p.from && d.slice(0, 10) <= p.to;
