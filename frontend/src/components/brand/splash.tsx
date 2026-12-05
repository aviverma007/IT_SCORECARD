import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate, motion, useReducedMotion } from "motion/react";
import { ItMark } from "./it-logo";

/* Opening sequence, every time the app is opened:
   I rises → T drops → swoosh draws (≈2 s), then the whole logo shrinks and flies to the sidebar logo
   while the dark screen closes in around it, revealing the app underneath. Click to skip. */
const HOLD = 2050;     // ms on screen before the fly
const FLY = 0.8;       // s for the fly / reveal
const SIZE = 220;      // px of the big logo

export function Splash() {
  const reduce = useReducedMotion();
  const [gone, setGone] = useState(false);
  const bg = useRef<HTMLDivElement>(null);
  const logo = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const fly = () => {
    if (started.current) return;
    started.current = true;
    const b = bg.current, l = logo.current, t = tile.current;
    if (!b || !l || !t) { setGone(true); return; }
    // where to land: the sidebar logo (or the top-left corner when the sidebar is hidden on small screens)
    const target = [...document.querySelectorAll<HTMLElement>("[data-brand-logo]")].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
    const end = target ?? { left: 16, top: 14, width: 36, height: 36 };
    const from = l.getBoundingClientRect();
    const dx = end.left + end.width / 2 - (from.left + from.width / 2), dy = end.top + end.height / 2 - (from.top + from.height / 2);
    const s = end.width / from.width;
    const cx = end.left + end.width / 2, cy = end.top + end.height / 2;
    const ease = [0.65, 0, 0.35, 1] as const;
    document.documentElement.classList.add("splash-reveal");
    void animate(l, { x: dx, y: dy, scale: s }, { duration: FLY, ease });
    void animate(t, { opacity: 1, borderRadius: `${(11 / end.width) * SIZE}px` }, { duration: FLY * 0.6, ease });
    // the dark screen closes into the logo's landing spot
    void animate(b, { clipPath: [`circle(150% at ${cx}px ${cy}px)`, `circle(0px at ${cx}px ${cy}px)`] }, { duration: FLY, ease }).then(() => {
      document.documentElement.classList.remove("splash-reveal");
      setGone(true);
    });
  };

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const id = window.setTimeout(fly, reduce ? 500 : HOLD);
    return () => { window.clearTimeout(id); document.body.style.overflow = ""; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (gone) document.body.style.overflow = ""; }, [gone]);

  if (gone) return null;
  // rendered outside #root, so the app's reveal (scale + blur on #root) doesn't touch the splash itself
  return createPortal(
    <div className="fixed inset-0 z-[9999]" onClick={fly} role="presentation" aria-hidden="true">
      <style>{`
        @keyframes splash-glow{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.85;transform:scale(1.08)}}
        @keyframes splash-shine{0%{transform:translateX(-120%) skewX(-20deg)}100%{transform:translateX(220%) skewX(-20deg)}}
        html.splash-reveal #root{animation:splash-app ${FLY}s cubic-bezier(.65,0,.35,1) both}
        @keyframes splash-app{from{transform:scale(.97);filter:blur(6px)}to{transform:none;filter:none}}
      `}</style>
      <div ref={bg} className="absolute inset-0 bg-[#07090a]" style={{ clipPath: "circle(150% at 50% 50%)" }}>
        <div className="absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(124,194,66,.28),transparent_62%)] blur-2xl [animation:splash-glow_2.4s_ease-in-out_infinite]" />
        <div className="absolute inset-0 opacity-[.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(circle_at_center,#000,transparent_70%)]" />
        <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5, duration: 0.5 }}
          className="absolute inset-x-0 top-[calc(50%+150px)] text-center text-[13px] font-semibold uppercase tracking-[0.42em] text-white/70">IT Scorecard</motion.p>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.75, duration: 0.5 }}
          className="absolute inset-x-0 top-[calc(50%+176px)] text-center text-[11.5px] tracking-[0.2em] text-white/40">SMART WORLD DEVELOPERS</motion.p>
      </div>
      {/* the logo itself sits above the closing screen so it stays visible all the way into the sidebar */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div ref={logo} className="relative" style={{ width: SIZE, height: SIZE }}>
          <div ref={tile} className="absolute inset-0 overflow-hidden bg-[#0b0f0c] opacity-0 shadow-[0_10px_30px_rgba(0,0,0,.4)]" style={{ borderRadius: SIZE / 2 }}>
            <span className="absolute inset-y-0 left-0 w-1/3 bg-white/10 [animation:splash-shine_1.2s_ease-in-out_1.9s_1_both]" />
          </div>
          <ItMark play={!reduce} className="relative h-full w-full text-white drop-shadow-[0_0_24px_rgba(124,194,66,.35)]" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
