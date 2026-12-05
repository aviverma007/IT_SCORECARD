import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ItMark, MARK_CSS } from "./it-logo";

/* Opening sequence (3 s), every time the app is opened:
   0.1 s I rises · 0.4 s T drops · 0.9 s swoosh draws · 2.1 s the logo flies into the sidebar logo while the dark
   screen closes around it · 3.0 s done. Everything animates transform / opacity only (GPU), so it stays smooth while
   the app loads behind it. Click to skip ahead to the fly. */
const HOLD = 2100;   // ms before the fly
const FLY = 760;     // ms for the fly / close
const SIZE = 220;    // px of the big logo
const EASE = "cubic-bezier(.65,0,.35,1)";

export function Splash() {
  const [gone, setGone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const disc = useRef<HTMLDivElement>(null);
  const logo = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const fly = () => {
    if (started.current) return;
    started.current = true;
    const d = disc.current, l = logo.current, t = tile.current, r = root.current;
    if (!d || !l || !t || !r) { setGone(true); return; }
    // land on the sidebar logo (top-left corner when the sidebar is hidden on small screens)
    const target = [...document.querySelectorAll<HTMLElement>("[data-brand-logo]")].map((e) => e.getBoundingClientRect()).find((x) => x.width > 0);
    const end = target ?? { left: 16, top: 14, width: 36, height: 36 };
    const from = l.getBoundingClientRect();
    const cx = end.left + end.width / 2, cy = end.top + end.height / 2;
    const dx = cx - (from.left + from.width / 2), dy = cy - (from.top + from.height / 2), s = end.width / from.width;
    // the dark screen is one big disc centred on the landing spot: shrinking it (scale) closes the screen into the logo
    const W = window.innerWidth, H = window.innerHeight;
    const R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    Object.assign(d.style, { width: `${R * 2}px`, height: `${R * 2}px`, left: `${cx - R}px`, top: `${cy - R}px`, inset: "auto" });
    r.classList.add("splash-flying");
    const opts = { duration: FLY, easing: EASE, fill: "forwards" as const };
    l.animate([{ transform: "translate(0,0) scale(1)" }, { transform: `translate(${dx}px,${dy}px) scale(${s})` }], opts);
    t.animate([{ opacity: 0, transform: "scale(.82)" }, { opacity: 1, transform: "scale(1)", offset: 0.16 }, { opacity: 1, transform: "scale(1)" }], opts);
    d.animate([{ transform: "scale(1)" }, { transform: "scale(0)" }], opts).finished.then(() => {
      // hand over to the real sidebar logo, then remove the overlay
      l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.then(() => setGone(true));
    });
  };

  useEffect(() => {
    const id = window.setTimeout(fly, reduce ? 400 : HOLD);
    return () => window.clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) return null;
  // rendered outside #root, so nothing the app does can repaint or blur it
  return createPortal(
    <div ref={root} className="fixed inset-0 z-[9999] overflow-hidden" onClick={fly} role="presentation" aria-hidden="true">
      <style>{MARK_CSS + `
        .splash-disc{position:absolute;inset:0;border-radius:0;background:#07090a;will-change:transform}
        .splash-flying .splash-disc{border-radius:50%}
        .splash-glow{background:radial-gradient(circle,rgba(124,194,66,.26) 0%,rgba(124,194,66,.08) 38%,transparent 64%);animation:splash-in .9s ease-out both}
        .splash-txt{animation:splash-txt .5s cubic-bezier(.22,1,.36,1) 1.35s both}
        .splash-sub{animation:splash-txt .5s cubic-bezier(.22,1,.36,1) 1.55s both}
        .splash-flying .splash-glow,.splash-flying .splash-txt,.splash-flying .splash-sub{transition:opacity .25s;opacity:0}
        @keyframes splash-in{from{opacity:0;scale:.85}to{opacity:1;scale:1}}
        @keyframes splash-txt{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
      `}</style>
      <div ref={disc} className="splash-disc" />
      <div className="splash-glow pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
      <p className="splash-txt absolute inset-x-0 top-[calc(50%+148px)] text-center text-[13px] font-semibold uppercase tracking-[0.42em] text-white/75">IT Scorecard</p>
      <p className="splash-sub absolute inset-x-0 top-[calc(50%+174px)] text-center text-[11.5px] tracking-[0.2em] text-white/40">SMART WORLD DEVELOPERS</p>
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div ref={logo} className="relative will-change-transform" style={{ width: SIZE, height: SIZE }}>
          <div ref={tile} className="absolute inset-0 rounded-[68px] bg-[#0b0f0c] opacity-0 ring-1 ring-white/10" />
          <ItMark play={!reduce} className="relative h-full w-full text-white" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
