import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Check, Search } from "@/lib/icons";

type Opt = string | { value: string; label: string };
const norm = (o: Opt) => (typeof o === "string" ? { value: o, label: o } : o);
/** "SAP · 1,234" → name + count, so counts line up on the right */
const split = (label: string) => { const m = label.match(/^(.*) · ([\d,]+)$/); return m ? { name: m[1]!, count: m[2]! } : { name: label, count: "" }; };

/** Searchable dropdown. Same props as a plain select; a search box appears when there are more than 6 options. */
export function Select({ label, value, onChange, options, className }: {
  label: string; value: string; onChange: (v: string) => void; options: Opt[]; className?: string;
}) {
  const opts = useMemo(() => options.map(norm), [options]);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const searchable = opts.length > 6;
  const current = opts.find((o) => o.value === value) ?? opts[0];
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? opts.filter((o) => o.label.toLowerCase().includes(s)) : opts;
  }, [opts, q]);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setHi(Math.max(0, opts.findIndex((o) => o.value === value)));
    const t = window.setTimeout(() => (searchable ? input.current : list.current)?.focus(), 30);
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => { window.clearTimeout(t); document.removeEventListener("pointerdown", away); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" }); }, [hi]);

  const choose = (v: string) => { onChange(v); setOpen(false); wrap.current?.querySelector<HTMLButtonElement>("button")?.focus(); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(shown.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const o = shown[hi]; if (o) choose(o.value); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); wrap.current?.querySelector<HTMLButtonElement>("button")?.focus(); }
  };
  const cur = split(current?.label ?? "");
  const active = opts[0]?.value === "All" && value !== "All"; // outline only real filters that are set

  return (
    <div ref={wrap} className={cn("relative inline-flex min-w-0", className)} data-select={label}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className={cn("sk-field flex h-9 w-full min-w-[150px] max-w-[280px] items-center gap-2 rounded-full bg-card pl-3.5 pr-3 text-left text-[13px] font-semibold text-fg outline-none transition-shadow",
          active ? "shadow-[inset_0_0_0_2px_var(--accent-600)]" : "shadow-[inset_0_0_0_1.5px_var(--line-2)]", "focus-visible:shadow-[inset_0_0_0_2px_var(--accent-600)]")}>
        <span className="min-w-0 flex-1 truncate">{cur.name}</span>
        {cur.count && <span className="flex-none text-[11.5px] font-semibold text-faint">{cur.count}</span>}
        <svg className={cn("h-3.5 w-3.5 flex-none text-faint transition-transform", open && "rotate-180")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }} transition={{ duration: 0.18 }}
            className="absolute left-0 top-[calc(100%+6px)] z-50 w-[max(100%,280px)] origin-top overflow-hidden rounded-2xl bg-card shadow-pop">
            {searchable && (
              <label className="flex items-center gap-2 border-b border-line px-3 py-2">
                <Search size={15} className="flex-none text-faint" />
                <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} placeholder={`Search ${label.toLowerCase()}…`}
                  aria-controls={`${id}-list`} className="h-8 w-full bg-transparent text-[13.5px] outline-none placeholder:text-faint" />
              </label>
            )}
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} tabIndex={-1} onKeyDown={onKey} className="scroll-thin max-h-[320px] overflow-y-auto p-1.5 outline-none">
              {shown.map((o, i) => {
                const { name, count } = split(o.label);
                const on = o.value === value;
                return (
                  <li key={o.value} data-i={i} role="option" aria-selected={on} onPointerEnter={() => setHi(i)} onClick={() => choose(o.value)}
                    className={cn("flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-[13px]", i === hi && "bg-surface", on && "font-semibold")}>
                    <Check size={14} className={cn("flex-none", on ? "text-accent" : "invisible")} />
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {count && <span className="flex-none text-[11.5px] text-faint">{count}</span>}
                  </li>
                );
              })}
              {!shown.length && <li className="px-3 py-4 text-center text-[12.5px] text-faint">No match for "{q}"</li>}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
