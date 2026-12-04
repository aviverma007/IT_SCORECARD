import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { itemV } from "./primitives";

export interface LiveItem { key: string; tone: "new" | "done" | "late" | "hold"; text: ReactNode; onClick?: () => void }
const DOT: Record<LiveItem["tone"], string> = { new: "bg-info", done: "bg-ok", late: "bg-bad", hold: "bg-warn" };

/** "● LIVE" bar: status line on top, a scrolling ticker of the latest events under it (pauses on hover). */
export function LiveStrip({ status, actions, items }: { status: ReactNode | ((now: number) => ReactNode); actions?: ReactNode; items: LiveItem[] }) {
  const loop = items.length ? [...items, ...items] : [];
  // the per-second clock lives here, so only this strip re-renders every second, not the whole page
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (typeof status !== "function") return; const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, [typeof status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <motion.section variants={itemV} aria-label="Live updates" className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-[13px]">
        <span className="inline-flex items-center gap-2 rounded-full bg-bad-soft px-2.5 py-1 text-[11.5px] font-bold tracking-[0.08em] text-bad">
          <span className="live-dot" aria-hidden="true" /> LIVE
        </span>
        <span className="min-w-0 flex-1">{typeof status === "function" ? status(now) : status}</span>
        {actions}
      </div>
      {loop.length > 0 && (
        <div className="relative border-t border-line bg-surface/60 py-2 [mask-image:linear-gradient(90deg,transparent,#000_40px,#000_calc(100%-40px),transparent)]">
          <ul className="marquee gap-8 pl-4 text-[12.5px]" style={{ ["--marquee-s" as string]: `${Math.max(30, items.length * 6)}s` }} aria-live="off">
            {loop.map((it, i) => (
              <li key={`${it.key}-${i}`} aria-hidden={i >= items.length || undefined}>
                <button type="button" onClick={it.onClick} tabIndex={i >= items.length ? -1 : 0} className="inline-flex items-center gap-2 whitespace-nowrap rounded-full px-1 hover:underline">
                  <span className={`h-2 w-2 flex-none rounded-full ${DOT[it.tone]}`} />
                  {it.text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  );
}
