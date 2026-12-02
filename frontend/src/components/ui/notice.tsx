import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Info } from "@/lib/icons";
import { itemV } from "./primitives";

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "bad" }) {
  const c = tone === "bad" ? "bg-bad-soft text-bad" : tone === "warn" ? "bg-warn-soft text-warn" : "bg-info-soft text-info";
  return (
    <motion.p variants={itemV} className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-[13px] font-medium ${c}`}>
      <Info size={16} className="mt-0.5 flex-none" />
      <span>{children}</span>
    </motion.p>
  );
}
