import { useEffect, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Variants } from "motion/react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

export const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const CALM: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const pageV: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } } };
export const itemV: Variants = {
  hidden: { opacity: 0, y: 22, scale: 0.99 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.7, ease: CALM } },
};

/** A Fernly card that lands in reading order. */
export function Panel({ title, sub, action, children, className, bodyClass }: {
  title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string;
}) {
  return (
    <motion.section variants={itemV} className={cn("card p-4 sm:p-5", className)}>
      {(title || action) && (
        <header className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="text-[15.5px] font-semibold tracking-[-0.015em]">{title}</h2>}
            {sub && <p className="mt-0.5 text-[12.5px] text-faint">{sub}</p>}
          </div>
          {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </motion.section>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "muted" | "accent";
const TONE: Record<Tone, string> = {
  ok: "text-ok bg-ok-soft", warn: "text-warn bg-warn-soft", bad: "text-bad bg-bad-soft",
  info: "text-info bg-info-soft", muted: "text-muted bg-surface", accent: "text-accent-ink bg-accent-soft",
};
export function Pill({ tone = "muted", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold", TONE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Progress({ value, tone, className }: { value: number; tone?: Tone; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const bar = tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : tone === "info" ? "bg-info" : "bg-accent";
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-surface", className)} aria-hidden="true">
      <motion.div className={cn("h-full origin-left rounded-full", bar)} initial={{ scaleX: 0 }} animate={{ scaleX: v / 100 }} transition={{ duration: 0.9, ease: EXPO }} />
    </div>
  );
}

/** Corbel's count-up: animates from its last value through a formatter. */
export function Count({ value, format = (n) => Math.round(n).toLocaleString("en-IN"), duration = 1.1, className }: {
  value: number; format?: (n: number) => string; duration?: number; className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) { mv.set(value); return; }
    const c = animate(mv, value, { duration, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

/** Equal-column segmented control; the pill only moves on x. */
export function Segmented<T extends string>({ items, value, onChange, label, counts, size = "md" }: {
  items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; counts?: Partial<Record<T, number>>; size?: "sm" | "md";
}) {
  const i = Math.max(0, items.findIndex((x) => x.id === value));
  return (
    <div role="tablist" aria-label={label} className="relative inline-grid auto-cols-fr grid-flow-col rounded-full bg-card p-1 shadow-card">
      <span className="pointer-events-none absolute inset-y-1 left-1" style={{ width: `calc((100% - 8px) / ${items.length})` }} aria-hidden="true">
        <motion.span className="btn-primary block h-full rounded-full" initial={false} animate={{ x: `${i * 100}%` }} transition={{ duration: 0.5, ease: EXPO }} />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button key={it.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(it.id)}
            className={cn("relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors",
              size === "sm" ? "h-7 px-3 text-xs" : "h-9 px-4 text-[13px]", on ? "text-[#f2f8f4]" : "text-muted hover:text-fg")}>
            {it.label}
            {n !== undefined && <span className={cn("min-w-5 rounded-full px-1.5 text-center text-[10.5px] leading-[17px]", on ? "bg-white/20" : "bg-surface")}>{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Select({ label, value, onChange, options, className }: {
  label: string; value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[]; className?: string;
}) {
  return (
    <label className={cn("relative inline-flex min-w-0 items-center", className)}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full min-w-[140px] appearance-none rounded-full border-0 bg-card pl-3.5 pr-8 text-[13px] font-semibold text-fg shadow-[inset_0_0_0_1.5px_var(--line-2)] outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-600)]">
        {options.map((o) => { const v = typeof o === "string" ? o : o.value; const l = typeof o === "string" ? o : o.label; return <option key={v} value={v}>{l}</option>; })}
      </select>
      <svg className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </label>
  );
}

export function Avatar({ name, size = 30 }: { name: string; size?: number }) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span aria-hidden="true" className="grid flex-none place-items-center rounded-full font-semibold"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), background: `hsl(${h} 60% 86%)`, color: `hsl(${h} 45% 24%)` }}>
      {initials(name)}
    </span>
  );
}

export function Empty({ title = "Nothing here", hint }: { title?: string; hint?: string }) {
  return (
    <div className="grid place-items-center gap-1 rounded-2xl px-4 py-10 text-center text-muted shadow-[inset_0_0_0_1.5px_var(--line)]">
      <b className="font-semibold text-fg">{title}</b>
      {hint && <span className="text-[12.5px]">{hint}</span>}
    </div>
  );
}
