import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Field } from "@/lib/fields";
import { coerce } from "@/lib/fields";
import { X, Trash } from "@/lib/icons";
import { CALM } from "./primitives";

/** Generic add/edit form built from a field schema. */
export function EditDialog<T extends { id: string }>({ open, title, fields, row, onClose, onSave, onDelete }: {
  open: boolean; title: string; fields: Field<T>[]; row: T | null; onClose: () => void; onSave: (r: T) => void; onDelete?: (id: string) => void;
}) {
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [armed, setArmed] = useState(false);
  const id = useId();
  useEffect(() => { if (open) { setVals({ ...(row ?? {}) }); setArmed(false); } }, [open, row]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  const editable = fields.filter((f) => !f.readOnly);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const out: Record<string, unknown> = { ...vals };
    for (const f of editable) out[f.key] = coerce(f.type, vals[f.key]);
    onSave(out as T);
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" tabIndex={-1} aria-label="Close" className="absolute inset-0 cursor-default bg-[rgb(13_24_17/.4)] backdrop-blur-[3px]" onClick={onClose} />
          <motion.form role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onSubmit={submit}
            initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.35, ease: CALM }}
            className="relative flex max-h-[min(760px,92vh)] w-full max-w-[620px] flex-col overflow-hidden rounded-[22px] bg-card shadow-pop">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 id={`${id}-t`} className="text-[19px] font-semibold tracking-[-0.02em]">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="btn btn-ghost h-9 w-9 p-0"><X size={18} /></button>
            </div>
            <div className="scroll-thin grid gap-3.5 overflow-y-auto px-6 py-5 sm:grid-cols-2">
              {editable.map((f, i) => {
                const v = vals[f.key];
                const wide = f.type === "textarea";
                return (
                  <label key={f.key} className={`grid min-w-0 gap-1.5 text-[12.5px] font-semibold text-muted ${wide ? "sm:col-span-2" : ""}`}>
                    {f.label}{f.required ? " *" : ""}
                    {f.type === "select" ? (
                      <select className="input" value={String(v ?? "")} onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))}>
                        <option value="">—</option>
                        {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : f.type === "textarea" ? (
                      <textarea className="input" rows={3} value={String(v ?? "")} onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))} />
                    ) : f.type === "bool" ? (
                      <span className="flex h-10 items-center gap-2 text-[13.5px] font-medium text-fg">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--accent-700)]" checked={Boolean(v)} onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.checked }))} /> Yes
                      </span>
                    ) : (
                      <input className="input" autoFocus={i === 0} required={f.required}
                        type={f.type === "date" ? "date" : f.type === "number" || f.type === "money" || f.type === "percent" ? "number" : "text"}
                        step="any" value={String(v ?? "")} onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))} />
                    )}
                  </label>
                );
              })}
            </div>
            <div className="flex items-center gap-2 border-t border-line px-6 py-3.5">
              {onDelete && row && (
                <button type="button" className="btn btn-ghost btn-danger" onClick={() => (armed ? onDelete(row.id) : setArmed(true))}>
                  <Trash size={15} /> {armed ? "Click again to delete" : "Delete"}
                </button>
              )}
              <span className="flex-1" />
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
