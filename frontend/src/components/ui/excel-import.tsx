import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import type { Field } from "@/lib/fields";
import { coerce } from "@/lib/fields";
import { uid } from "@/lib/utils";
import { Download, FileSpreadsheet } from "@/lib/icons";
import { Sheet } from "./sheet";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Excel / CSV import: headers are matched to the field schema by label, key or alias. */
export function ExcelImport<T extends { id: string }>({ name, fields, onImport, idKey }: {
  name: string; fields: Field<T>[]; onImport: (rows: T[], mode: "append" | "replace") => void; idKey?: keyof T & string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ rows: T[]; matched: string[]; missing: string[]; file: string } | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");

  const read = async (file: File) => {
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]!]!;
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
    const headers = Object.keys(raw[0] ?? {});
    const map = new Map<string, Field<T>>();
    for (const h of headers) {
      const f = fields.find((x) => [x.key, x.label, ...(x.aliases ?? [])].some((n) => norm(n) === norm(h)));
      if (f) map.set(h, f);
    }
    const rows = raw.map((r) => {
      const o: Record<string, unknown> = {};
      for (const [h, f] of map) o[f.key] = coerce(f.type, r[h]);
      o.id = String((idKey && o[idKey]) || o.id || uid("x"));
      return o as T;
    });
    const got = new Set([...map.values()].map((f) => f.key));
    setPreview({ rows, file: file.name, matched: [...got], missing: fields.filter((f) => !got.has(f.key) && !f.readOnly).map((f) => f.label) });
  };

  const template = () => {
    const ws = XLSX.utils.aoa_to_sheet([fields.filter((f) => !f.readOnly).map((f) => f.label)]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 30));
    try { XLSX.writeFile(wb, `${name.replace(/\s+/g, "_")}_template.xlsx`); } catch { /* sandboxed preview may block downloads */ }
  };

  return (
    <>
      <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
      <button type="button" className="btn btn-sm" onClick={() => input.current?.click()}><FileSpreadsheet size={15} /> Import Excel</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={template} title="Download a blank template with the right columns"><Download size={15} /> Template</button>
      <Sheet open={!!preview} onClose={() => setPreview(null)} title={`Import into ${name}`} sub={preview?.file}
        footer={preview && (
          <>
            <button type="button" className="btn" onClick={() => setPreview(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!preview.rows.length} onClick={() => { onImport(preview.rows, mode); setPreview(null); }}>
              Import {preview.rows.length} rows
            </button>
          </>
        )}>
        {preview && (
          <>
            <p className="text-[13px]"><b>{preview.rows.length}</b> rows read. Matched columns: <b>{preview.matched.length}</b> of {fields.filter((f) => !f.readOnly).length}.</p>
            {preview.missing.length > 0 && <p className="rounded-xl bg-warn-soft p-3 text-[12.5px] text-warn">Not found in the sheet: {preview.missing.join(", ")}. These will be left blank.</p>}
            <fieldset className="grid gap-2 text-[13px]">
              <legend className="mb-1 font-semibold">How to import</legend>
              <label className="flex items-center gap-2"><input type="radio" checked={mode === "append"} onChange={() => setMode("append")} /> Add to existing records (same ID is updated)</label>
              <label className="flex items-center gap-2"><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace all records in {name}</label>
            </fieldset>
            <div className="scroll-thin overflow-x-auto rounded-xl shadow-[inset_0_0_0_1px_var(--line)]">
              <table className="w-full text-[12px]">
                <thead><tr className="bg-surface text-left">{preview.matched.slice(0, 6).map((k) => <th key={k} className="px-2.5 py-2">{fields.find((f) => f.key === k)?.label}</th>)}</tr></thead>
                <tbody>{preview.rows.slice(0, 8).map((r) => <tr key={r.id} className="border-t border-line">{preview.matched.slice(0, 6).map((k) => <td key={k} className="whitespace-nowrap px-2.5 py-1.5">{String(r[k as keyof T] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

export function exportXlsx<T>(name: string, fields: Field<T>[], rows: T[]) {
  const data = rows.map((r) => Object.fromEntries(fields.map((f) => [f.label, r[f.key] as unknown])));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 30));
  try { XLSX.writeFile(wb, `${name.replace(/\s+/g, "_")}.xlsx`); } catch { /* sandboxed preview may block downloads */ }
}
