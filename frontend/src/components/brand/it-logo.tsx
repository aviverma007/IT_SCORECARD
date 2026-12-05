import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/* The IT mark: slab-serif "I" and "T" with a swoosh around them.
   Drawn as SVG so the same shapes animate on the splash screen and sit still in the sidebar. */
const EASE = [0.22, 1, 0.36, 1] as const;

/** Letter shapes (viewBox 0 0 200 200). */
const I_PATH = "M50 66h34v13h-10v48h10v13H50v-13h10V79H50z";
const T_PATH = "M90 66h64v20h-11v-7h-13v48h9v13H106v-13h9V79h-13v7H90z";

export function ItMark({ play = false, className, color = "currentColor" }: { play?: boolean; className?: string; color?: string }) {
  const t = (d: number, dur: number) => ({ delay: play ? d : 0, duration: play ? dur : 0, ease: EASE });
  return (
    <svg viewBox="0 0 200 200" className={cn("block", className)} aria-hidden="true" overflow="visible">
      {/* 1 · I rises in */}
      <motion.path d={I_PATH} fill={color} initial={play ? { opacity: 0, y: 34, scaleY: 0.4 } : false} animate={{ opacity: 1, y: 0, scaleY: 1 }}
        style={{ transformOrigin: "67px 140px" }} transition={t(0.15, 0.5)} />
      {/* 2 · T drops in */}
      <motion.path d={T_PATH} fill={color} initial={play ? { opacity: 0, y: -40, rotate: -8 } : false} animate={{ opacity: 1, y: 0, rotate: 0 }}
        style={{ transformOrigin: "122px 66px" }} transition={{ ...t(0.55, 0.55), type: play ? "spring" : undefined, stiffness: 260, damping: 16 }} />
      {/* 3 · the swoosh draws around them: a thick arc and a thin inner one */}
      <g transform="rotate(-28 100 104)">
        <motion.ellipse cx={100} cy={104} rx={94} ry={56} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round"
          initial={play ? { pathLength: 0, opacity: 0 } : false} animate={{ pathLength: 0.8, opacity: 1 }} style={{ rotate: 196, transformOrigin: "100px 104px" }} transition={t(1.0, 0.75)} />
        <motion.ellipse cx={100} cy={104} rx={83} ry={46} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round"
          initial={play ? { pathLength: 0, opacity: 0 } : false} animate={{ pathLength: 0.62, opacity: 1 }} style={{ rotate: 214, transformOrigin: "100px 104px" }} transition={t(1.12, 0.7)} />
      </g>
    </svg>
  );
}

/** Sidebar logo: white mark on a dark tile. The splash screen flies into this exact spot. */
export function ItLogoTile({ className }: { className?: string }) {
  return (
    <span data-brand-logo className={cn("grid h-9 w-9 flex-none place-items-center rounded-[11px] bg-[#0b0f0c] text-white shadow-[0_6px_14px_-6px_rgba(0,0,0,.45)] ring-1 ring-white/10", className)}>
      <ItMark className="h-[30px] w-[30px]" />
    </span>
  );
}
