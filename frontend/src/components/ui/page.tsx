import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Field } from "@/lib/fields";
import { useApp } from "@/lib/store";
import { Database, Download, Plus, RefreshCw, RotateCcw } from "@/lib/icons";
import { EXPO, itemV } from "./primitives";
import { ExcelImport, exportXlsx } from "./excel-import";

/** Letters rise out of a mask: Fernly's title. */
function RiseTitle({ text }: { text: string }) {
  let n = 0;
  return (
    <h1 aria-label={text} className="text-[26px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[32px]">
      {text.split(" ").map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          {wi > 0 ? " " : null}
          <span className="-mb-[0.08em] inline-block overflow-hidden pb-[0.08em] align-top">
            {[...w].map((c, ci) => (
              <motion.span key={ci} className="inline-block" initial={{ y: "115%" }} animate={{ y: "0%" }} transition={{ duration: 0.8, ease: EXPO, delay: 0.03 + n++ * 0.018 }}>{c}</motion.span>
            ))}
          </span>
        </span>
      ))}
    </h1>
  );
}

export type Source = { label: string; kind: "api" | "manual" | "excel" | "sql" | "pending" };
const SRC: Record<Source["kind"], string> = {
  api: "bg-info-soft text-info", manual: "bg-accent-soft text-accent-ink", excel: "bg-ok-soft text-ok", sql: "bg-lilac text-fg", pending: "bg-warn-soft text-warn",
};

export function PageHeader({ title, sub, sources, children }: { title: string; sub: string; sources?: Source[]; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <RiseTitle text={title} />
        <motion.p variants={itemV} className="mt-1 text-muted">{sub}</motion.p>
        {sources && (
          <motion.div variants={itemV} className="mt-2 flex flex-wrap gap-1.5">
            {sources.map((s) => <span key={s.label} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${SRC[s.kind]}`}><Database size={11} />{s.label}</span>)}
          </motion.div>
        )}
      </div>
      {children && <motion.div variants={itemV} className="flex flex-wrap items-center gap-2">{children}</motion.div>}
    </div>
  );
}

/** The toolbar that appears on every page in Edit mode. */
export function EditTools<T extends { id: string }>({ name, fields, rows, onAdd, onImport, onReset, onSync, addLabel = "Add", idKey }: {
  name: string; fields: Field<T>[]; rows: T[]; onAdd?: () => void; onImport?: (rows: T[], mode: "append" | "replace") => void; onReset?: () => void;
  onSync?: () => void; addLabel?: string; idKey?: keyof T & string;
}) {
  const { edit } = useApp();
  return (
    <AnimatePresence initial={false}>
      {edit && (
        <motion.div className="flex flex-wrap items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-accent-400 bg-accent-soft/60 p-2.5"
          initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: EXPO }}>
          <span className="px-1.5 text-[12.5px] font-semibold text-accent-ink">Editing {name}</span>
          {onAdd && <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}><Plus size={15} /> {addLabel}</button>}
          {onImport && <ExcelImport name={name} fields={fields} onImport={onImport} idKey={idKey} />}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportXlsx(name, fields, rows)}><Download size={15} /> Export</button>
          {onSync && <button type="button" className="btn btn-sm" onClick={onSync}><RefreshCw size={15} /> Sync from API</button>}
          {onReset && <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={onReset}><RotateCcw size={14} /> Reset to sample</button>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
