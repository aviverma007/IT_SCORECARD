import type { ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { ArrowUpRight, ArrowUp, type LucideIcon } from "@/lib/icons";
import { CALM, Count, itemV } from "./primitives";

export type TileTone = "hero" | "sky" | "mint" | "lemon" | "coral" | "lilac" | "plain" | "alert";
const BG: Record<TileTone, string> = {
  hero: "hero", sky: "bg-sky", mint: "bg-mint", lemon: "bg-lemon", coral: "bg-coral", lilac: "bg-lilac", plain: "bg-card", alert: "bg-bad-soft",
};

/** KPI tile: Corbel's pastel colour + Fernly's rotating drill button. Click to drill down. */
export function KpiTile({ label, value, format, sub, delta, deltaGoodWhenUp = true, tone = "plain", icon: Icon, onClick, extra }: {
  label: string; value: number; format?: (n: number) => string; sub?: ReactNode; delta?: number; deltaGoodWhenUp?: boolean;
  tone?: TileTone; icon?: LucideIcon; onClick?: () => void; extra?: ReactNode;
}) {
  const hero = tone === "hero";
  const good = delta === undefined ? true : (delta >= 0) === deltaGoodWhenUp;
  return (
    <motion.article variants={itemV} whileHover={onClick ? { y: -3, transition: { duration: 0.4, ease: CALM } } : undefined}
      role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} aria-label={onClick ? `${label}: open details` : undefined}
      onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      className={cn("card sk-tile group relative flex min-h-[150px] min-w-0 flex-col p-4 sm:p-[18px]", BG[tone], tone !== "plain" && "shadow-none", tone === "alert" && "text-bad",
        onClick && "cursor-pointer transition-shadow hover:shadow-[0_0_0_2px_var(--accent-600)]")}>
      <div className="relative z-[1] flex items-start justify-between gap-2">
        <h3 className={cn("flex items-center gap-1.5 text-[13px] font-semibold", hero ? "text-[#d9efe1]" : "text-fg/75")}>
          {Icon && <Icon size={15} strokeWidth={2.2} aria-hidden="true" />}
          {label}
        </h3>
        {onClick && (
          <span aria-hidden="true"
            className={cn("grid h-8 w-8 flex-none place-items-center rounded-full transition-[transform,background-color,color] duration-300 group-hover:rotate-45",
              hero ? "bg-[#f1f8f3] text-[var(--accent-950)]" : "shadow-[inset_0_0_0_1.5px_currentColor] group-hover:bg-fg group-hover:text-card")}>
            <ArrowUpRight size={16} />
          </span>
        )}
      </div>
      <p className="relative z-[1] mt-auto pt-3 whitespace-nowrap text-[26px] font-semibold leading-none tracking-[-0.035em] sm:text-[28px] 2xl:text-[32px]">
        <Count value={value} format={format} />
      </p>
      <div className={cn("relative z-[1] mt-2 flex flex-wrap items-center gap-1.5 text-[12px]", hero ? "text-[#b9e6cb]" : "text-fg/65")}>
        {delta !== undefined && (
          <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-bold",
            hero ? "bg-white/15 text-white" : good ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad")}>
            <ArrowUp size={11} strokeWidth={2.6} className={delta < 0 ? "rotate-180" : ""} aria-hidden="true" />
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        {sub}
      </div>
      {onClick && (
        <span className={cn("relative z-[1] mt-3 flex items-center gap-1 border-t border-dashed pt-2 text-[12px] font-semibold underline-offset-[3px] group-hover:underline",
          hero ? "border-white/25 text-white" : "border-current/20 text-fg/80")}>
          View details <ArrowUpRight size={13} aria-hidden="true" />
        </span>
      )}
      {extra}
    </motion.article>
  );
}

export function KpiRow({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 | 6 }) {
  const c = { 3: "xl:grid-cols-3", 4: "xl:grid-cols-4", 5: "xl:grid-cols-5", 6: "xl:grid-cols-6" }[cols];
  return <section aria-label="Key figures" className={cn("grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3", c)}>{children}</section>;
}
