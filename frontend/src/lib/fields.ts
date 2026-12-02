import type { ReactNode } from "react";

export type FieldType = "text" | "number" | "money" | "percent" | "date" | "select" | "textarea" | "bool";

/** One schema per entity drives the table columns, the edit form and Excel column mapping. */
export interface Field<T> {
  key: keyof T & string;
  label: string;
  type?: FieldType;
  options?: string[];
  required?: boolean;
  /** Hidden in tables (still editable / importable). */
  hide?: boolean;
  /** Not editable in the form (computed or synced from an API). */
  readOnly?: boolean;
  render?: (row: T) => ReactNode;
  align?: "left" | "right";
  /** Extra header spellings accepted when importing Excel. */
  aliases?: string[];
}

export function coerce(type: FieldType | undefined, raw: unknown): unknown {
  if (raw === null || raw === undefined || raw === "") return type === "bool" ? false : type === "number" || type === "money" || type === "percent" ? 0 : "";
  switch (type) {
    case "number": case "money": case "percent": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[₹,%\s]/g, ""));
      return Number.isFinite(n) ? n : 0;
    }
    case "bool": return raw === true || /^(y|yes|true|1)$/i.test(String(raw));
    case "date": {
      if (raw instanceof Date) return raw.toISOString().slice(0, 10);
      if (typeof raw === "number") { const d = new Date(Math.round((raw - 25569) * 86400000)); return d.toISOString().slice(0, 10); } // Excel serial
      const s = String(raw).trim();
      const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // dd/mm/yyyy (Indian)
      if (m) { const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`; }
      const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
    }
    default: return String(raw);
  }
}
