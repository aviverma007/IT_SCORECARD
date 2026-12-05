import { useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import type { Field } from "@/lib/fields";
import { date, inr, num, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ArrowDown, ArrowUp, Pencil, Search } from "@/lib/icons";
import { Empty } from "./primitives";

export function cell<T>(f: Field<T>, row: T): ReactNode {
  if (f.render) return f.render(row);
  const v = row[f.key] as unknown;
  switch (f.type) {
    case "money": return inr(Number(v) || 0, false);
    case "number": return num(Number(v) || 0);
    case "percent": return pct(Number(v) || 0);
    case "date": return date(v as string);
    case "bool": return v ? "Yes" : "No";
    default: return v === undefined || v === "" ? "—" : String(v);
  }
}

/** Sortable, searchable table driven by the field schema. Rows drill down on click. */
export function DataTable<T extends { id: string }>({ fields, rows, onRow, onEdit, edit, search = true, pageSize = 25, dense, rowClass, empty }: {
  fields: Field<T>[]; rows: T[]; onRow?: (r: T) => void; onEdit?: (r: T) => void; edit?: boolean; search?: boolean; pageSize?: number; dense?: boolean;
  rowClass?: (r: T) => string; empty?: string;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const cols = fields.filter((f) => !f.hide);
  const shown = useMemo(() => {
    let r = rows;
    const s = q.trim().toLowerCase();
    if (s) r = r.filter((x) => cols.some((f) => String(x[f.key] ?? "").toLowerCase().includes(s)));
    if (sort) {
      r = [...r].sort((a, b) => {
        const va = a[sort.key as keyof T] as unknown, vb = b[sort.key as keyof T] as unknown;
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * sort.dir;
        return String(va ?? "").localeCompare(String(vb ?? "")) * sort.dir;
      });
    }
    return r;
  }, [rows, q, sort, cols]);
  return (
    <div className="grid gap-3">
      {search && (
        <label className="relative max-w-[320px]">
          <span className="sr-only">Search</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input className="input h-9 rounded-full pl-9" placeholder={`Search ${rows.length} records`} value={q} onChange={(e) => { setQ(e.target.value); setLimit(pageSize); }} />
        </label>
      )}
      <div className="scroll-thin overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)]">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sk-thead">
            <tr className="bg-surface text-left text-[11.5px] text-muted">
              {cols.map((f) => (
                <th key={f.key} scope="col" className={cn("whitespace-nowrap border-b border-line px-3 py-2.5 font-semibold first:pl-4", f.align === "right" || f.type === "money" || f.type === "number" || f.type === "percent" ? "text-right" : "")}>
                  <button type="button" className="inline-flex items-center gap-1 hover:text-fg" onClick={() => setSort((s) => (s?.key === f.key ? { key: f.key, dir: s.dir === 1 ? -1 : 1 } : { key: f.key, dir: 1 }))}>
                    {f.label}
                    {sort?.key === f.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                </th>
              ))}
              {edit && onEdit && <th className="w-12 border-b border-line" aria-label="Edit" />}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r, i) => (
              <motion.tr key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(i, 12) * 0.02 }}
                tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={(e) => { if (onRow && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onRow(r); } }}
                className={cn("row-hover border-b border-line last:border-b-0", onRow && "cursor-pointer", rowClass?.(r))}>
                {cols.map((f) => (
                  <td key={f.key} className={cn("whitespace-nowrap px-3 first:pl-4 first:font-semibold", dense ? "py-2" : "py-2.5", f.align === "right" || f.type === "money" || f.type === "number" || f.type === "percent" ? "text-right" : "")}>
                    {cell(f, r)}
                  </td>
                ))}
                {edit && onEdit && (
                  <td className="px-2">
                    <button type="button" aria-label="Edit record" className="btn btn-ghost h-8 w-8 p-0" onClick={(e) => { e.stopPropagation(); onEdit(r); }}><Pencil size={14} /></button>
                  </td>
                )}
              </motion.tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <div className="p-3"><Empty title={empty ?? "No records"} hint="Try another filter or clear the search." /></div>}
      </div>
      {shown.length > limit && (
        <button type="button" className="btn btn-sm justify-self-center" onClick={() => setLimit((l) => l + pageSize)}>Show {Math.min(pageSize, shown.length - limit)} more of {shown.length - limit}</button>
      )}
    </div>
  );
}
