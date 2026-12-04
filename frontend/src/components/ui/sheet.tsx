import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "@/lib/icons";
import { EXPO } from "./primitives";

/** Corbel's floating side sheet. Used for every drill-down. */
export function Sheet({ open, onClose, title, sub, children, footer, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // set up once per opening: parent re-renders (live clock, data refresh) must not steal focus
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", onKey); back?.focus?.(); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70]">
          <motion.div className="absolute inset-0 bg-[rgb(13_24_17/.32)] backdrop-blur-[4px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Details"}
            className={`absolute bottom-3 right-3 top-3 flex flex-col overflow-hidden rounded-[26px] bg-card shadow-pop max-sm:inset-0 max-sm:w-full max-sm:rounded-none ${wide ? "w-[min(960px,calc(100vw-24px))]" : "w-[min(560px,calc(100vw-24px))]"}`}
            initial={{ x: "105%" }} animate={{ x: 0 }} exit={{ x: "105%" }} transition={{ duration: 0.55, ease: EXPO }}>
            <div className="flex items-start gap-3 border-b border-line px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
                {sub && <div className="mt-0.5 text-[12.5px] text-faint">{sub}</div>}
              </div>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="btn btn-ghost ml-auto h-9 w-9 p-0"><X size={18} /></button>
            </div>
            <div className="scroll-thin grid flex-1 content-start gap-4 overflow-y-auto p-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Label / value grid used inside drill-down sheets. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="rounded-[14px] bg-surface px-3 py-2.5">
          <dt className="text-[11.5px] font-semibold text-faint">{k}</dt>
          <dd className="mt-0.5 text-[13.5px] font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
