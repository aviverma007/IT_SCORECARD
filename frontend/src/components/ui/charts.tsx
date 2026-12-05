import { useId, useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Count, EXPO } from "./primitives";

export const PALETTE = ["var(--accent-700)", "var(--accent-400)", "#3b6fd6", "#e0a030", "#9a6bd6", "#d0644f", "#2aa198", "#8d9a92"];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/** Fernly's half-ring gauge: one value against a target band. */
export function Gauge({ value, label, target, size = 260 }: { value: number; label: string; target?: number; size?: number }) {
  const D = "M32 120a98 98 0 0 1 196 0";
  const v = Math.max(0, Math.min(100, value));
  const tone = target === undefined ? "var(--accent-700)" : v >= target ? "var(--accent-700)" : v >= target - 10 ? "#e0a030" : "#d0644f";
  const ta = target !== undefined ? Math.PI - (target / 100) * Math.PI : 0;
  return (
    <div className="relative mx-auto grid w-full place-items-end" style={{ maxWidth: size }}>
      <svg viewBox="0 0 260 142" className="h-auto w-full overflow-visible" aria-hidden="true">
        <path d={D} pathLength={100} fill="none" strokeWidth={34} strokeLinecap="round" stroke="var(--surface)" />
        <motion.path d={D} pathLength={100} fill="none" strokeWidth={34} strokeLinecap="round" stroke={tone}
          initial={{ strokeDasharray: "0 100" }} animate={{ strokeDasharray: `${v} 100` }} transition={{ duration: 1.3, ease: IN_OUT, delay: 0.2 }} />
        {target !== undefined && (
          <g>
            <line x1={130 + 76 * Math.cos(ta)} y1={120 - 76 * Math.sin(ta)} x2={130 + 120 * Math.cos(ta)} y2={120 - 120 * Math.sin(ta)} stroke="var(--fg)" strokeWidth={2} strokeDasharray="3 3" />
            <text x={130 + 130 * Math.cos(ta)} y={120 - 130 * Math.sin(ta)} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--fg-muted)">target {target}%</text>
          </g>
        )}
      </svg>
      <p className="absolute inset-x-0 bottom-0 grid justify-items-center">
        <span className="text-[40px] font-semibold leading-none tracking-[-0.05em]"><Count value={v} format={(n) => `${n.toFixed(1)}%`} /></span>
        <span className="mt-1 text-[12.5px] text-muted">{label}</span>
      </p>
    </div>
  );
}

export interface Slice { label: string; value: number; color?: string }

/** Donut with a legend; slices are clickable for drill-down. */
export function Donut({ data, center, onSlice, format = (n) => Math.round(n).toLocaleString("en-IN") }: {
  data: Slice[]; center?: string; onSlice?: (s: Slice) => void; format?: (n: number) => string;
}) {
  const [hover, setHover] = useState(-1);
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  let acc = 0;
  const segs = data.map((d, i) => { const s = { ...d, start: acc, len: (d.value / total) * 100, color: d.color ?? PALETTE[i % PALETTE.length] }; acc += s.len; return s; });
  const focus = hover >= 0 ? segs[hover] : null;
  return (
    <div className="@container"><div className="grid items-center gap-4 @sm:grid-cols-[150px_minmax(0,1fr)]">
      <div className="relative mx-auto aspect-square w-[150px]">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" role="img" aria-label={center ?? "Breakdown"}>
          <circle cx="80" cy="80" r="62" fill="none" stroke="var(--surface)" strokeWidth={20} />
          {segs.map((s, i) => (
            <motion.circle key={s.label} cx="80" cy="80" r="62" fill="none" strokeWidth={hover === i ? 24 : 20} stroke={s.color}
              pathLength={100} strokeDashoffset={-s.start - 0.6} className={onSlice ? "cursor-pointer" : ""}
              initial={{ strokeDasharray: "0 100" }} animate={{ strokeDasharray: `${Math.max(0, s.len - 1.2)} 100`, opacity: hover < 0 || hover === i ? 1 : 0.35 }}
              transition={{ duration: 1, ease: IN_OUT, delay: 0.2 + i * 0.08 }}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(-1)} onClick={() => onSlice?.(s)} />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <b className="text-[22px] font-semibold leading-none tracking-[-0.03em]">{focus ? `${Math.round((focus.value / total) * 100)}%` : format(total)}</b>
          <small className="mt-1 max-w-[90px] truncate text-[11px] text-faint">{focus ? focus.label : center ?? "Total"}</small>
        </div>
      </div>
      <ul className="grid gap-0.5">
        {segs.map((s, i) => (
          <li key={s.label}>
            <button type="button" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(-1)} onClick={() => onSlice?.(s)}
              className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-[background-color,opacity] hover:bg-surface", hover >= 0 && hover !== i && "opacity-45")}>
              <i className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: s.color }} />
              <span className="flex-1 truncate text-[12.5px] text-muted">{s.label}</span>
              <b className="text-[12.5px] font-semibold">{format(s.value)}</b>
            </button>
          </li>
        ))}
      </ul>
    </div></div>
  );
}

export interface BarDatum { label: string; values: number[]; note?: string }

/** Vertical grouped bars with a riding tooltip. series = legend names. */
export function Bars({ data, series, format = (n) => Math.round(n).toLocaleString("en-IN"), height = 220, onBar, max: forcedMax, colors }: {
  data: BarDatum[]; series: string[]; format?: (n: number) => string; height?: number; onBar?: (d: BarDatum) => void; max?: number; colors?: string[];
}) {
  const [hot, setHot] = useState<number | null>(null);
  const id = useId();
  const max = forcedMax ?? (Math.max(1, ...data.flatMap((d) => d.values)) * 1.08);
  const cs = colors ?? PALETTE;
  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          {series.map((s, i) => <li key={s} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: cs[i] }} />{s}</li>)}
        </ul>
      )}
      <div className="relative" style={{ height }}>
        <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <i key={i} className="block border-t border-dashed border-line" />)}
        </div>
        <ol className="relative grid h-full items-end gap-1.5 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }} onPointerLeave={() => setHot(null)}>
          {data.map((d, i) => (
            <li key={`${id}-${d.label}`} className="relative flex h-full items-end justify-center gap-[3px]" onPointerEnter={() => setHot(i)}>
              {d.values.map((v, j) => (
                <button key={j} type="button" onClick={() => onBar?.(d)} onFocus={() => setHot(i)} aria-label={`${d.label} ${series[j] ?? ""}: ${format(v)}`}
                  className={cn("relative w-full max-w-[26px] overflow-hidden rounded-t-[8px] rounded-b-[3px]", !onBar && "cursor-default")} style={{ height: `${(v / max) * 100}%` }}>
                  <motion.span className="absolute inset-0" style={{ background: cs[j % cs.length], opacity: hot === null || hot === i ? 1 : 0.45 }}
                    initial={{ y: "101%" }} animate={{ y: "0%" }} transition={{ duration: 0.9, ease: EXPO, delay: 0.15 + i * 0.04 }} />
                </button>
              ))}
              {hot === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-2 min-w-[130px] rounded-xl bg-fg px-2.5 py-2 text-[11.5px] text-card shadow-pop"
                  style={{ left: "50%", transform: `translateX(-${i < 2 ? 20 : i > data.length - 3 ? 80 : 50}%)` }}>
                  <p className="mb-1 font-semibold">{d.label}</p>
                  {d.values.map((v, j) => <p key={j} className="flex justify-between gap-3"><span className="opacity-70">{series[j]}</span><b>{format(v)}</b></p>)}
                  {d.note && <p className="mt-1 opacity-70">{d.note}</p>}
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-2 grid gap-1.5 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
        {data.map((d, i) => <span key={d.label} className={cn("truncate text-center text-[11px]", hot === i ? "font-semibold text-fg" : "text-faint")}>{d.label}</span>)}
      </div>
    </div>
  );
}

/** Ranked horizontal bars (top vendors, SLA by technician ...). */
export function HBars({ data, format = (n) => Math.round(n).toLocaleString("en-IN"), onRow, max: forcedMax, tone }: {
  data: { label: string; value: number; sub?: string; badge?: string; secondary?: number }[]; format?: (n: number) => string; onRow?: (label: string) => void; max?: number;
  tone?: (v: number) => string;
}) {
  const max = forcedMax ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <ol className="grid gap-2.5">
      {data.map((d, i) => (
        <li key={d.label}>
          <button type="button" onClick={() => onRow?.(d.label)} className={cn("grid w-full gap-1 rounded-xl px-2 py-1.5 text-left hover:bg-surface", !onRow && "cursor-default")}>
            <span className="flex items-center gap-2 text-[12.5px]">
              <b className="w-5 flex-none text-faint">{i + 1}</b>
              <span className="truncate font-semibold">{d.label}</span>
              {d.badge && <span className="rounded-full bg-accent-soft px-1.5 text-[10.5px] font-bold text-accent-ink">{d.badge}</span>}
              <span className="ml-auto whitespace-nowrap font-semibold">{format(d.value)}</span>
            </span>
            <span className="sk-track relative ml-7 h-2 overflow-hidden rounded-full bg-surface">
              <motion.span className="sk-fill absolute inset-y-0 left-0 rounded-full"
                style={{ background: d.secondary !== undefined ? "color-mix(in srgb, var(--accent-700) 28%, transparent)" : tone ? tone(d.value) : "var(--accent-700)" }}
                initial={{ width: 0 }} animate={{ width: `${(d.value / max) * 100}%` }} transition={{ duration: 1, ease: EXPO, delay: 0.1 + i * 0.04 }} />
              {d.secondary !== undefined && (
                <motion.span className="sk-fill absolute inset-y-0 left-0 rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${(d.secondary / max) * 100}%` }} transition={{ duration: 1, ease: EXPO, delay: 0.2 + i * 0.04 }} />
              )}
            </span>
            {d.sub && <span className="ml-7 text-[11.5px] text-faint">{d.sub}</span>}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Risk heat matrix: likelihood (y) × impact (x), counts per cell, clickable. */
export function RiskMatrix({ counts, onCell, selected }: { counts: number[][]; onCell?: (l: number, i: number) => void; selected?: [number, number] | null }) {
  const color = (score: number) => (score >= 15 ? "var(--bad)" : score >= 8 ? "#e0a030" : score >= 4 ? "var(--accent-400)" : "var(--accent-700)");
  return (
    <div className="grid grid-cols-[22px_repeat(5,minmax(0,1fr))] gap-1.5">
      {[5, 4, 3, 2, 1].map((l) => (
        <div key={l} className="contents">
          <span className="grid place-items-center text-[11px] font-semibold text-faint">{l}</span>
          {[1, 2, 3, 4, 5].map((im) => {
            const n = counts[l - 1]?.[im - 1] ?? 0;
            const on = selected?.[0] === l && selected?.[1] === im;
            return (
              <button key={im} type="button" onClick={() => onCell?.(l, im)} aria-label={`Likelihood ${l}, impact ${im}: ${n} risks`}
                className={cn("grid h-11 place-items-center rounded-[10px] text-[13px] font-bold transition-transform hover:scale-[1.04]", on && "ring-2 ring-fg ring-offset-2 ring-offset-card")}
                style={{ background: `color-mix(in srgb, ${color(l * im)} ${n ? 85 : 18}%, transparent)`, color: n ? "#fff" : "var(--fg-faint)" }}>
                {n || ""}
              </button>
            );
          })}
        </div>
      ))}
      <span />
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className="text-center text-[11px] font-semibold text-faint">{i}</span>)}
      <span />
      <span className="col-span-5 text-center text-[11px] text-faint">Impact →  ·  ↑ Likelihood</span>
    </div>
  );
}
