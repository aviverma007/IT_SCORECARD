import { cn } from "@/lib/utils";

/* The IT mark: slab-serif "I" and "T" with a swoosh around them (viewBox 0 0 200 200).
   With `play`, each part animates in with CSS keyframes (transform / opacity / stroke only, so it stays smooth
   even while the app is loading underneath): I rises → T drops → swoosh draws. */
const I_PATH = "M50 66h34v13h-10v48h10v13H50v-13h10V79H50z";
const T_PATH = "M90 66h64v20h-11v-7h-13v48h9v13H106v-13h9V79h-13v7H90z";

export const MARK_CSS = `
.itm-i{transform-box:fill-box;transform-origin:50% 100%;animation:itm-i .42s cubic-bezier(.22,1,.36,1) .08s both}
.itm-t{transform-box:fill-box;transform-origin:50% 0%;animation:itm-t .5s cubic-bezier(.34,1.4,.64,1) .42s both}
.itm-s1{stroke-dasharray:.8 1;animation:itm-draw1 .62s cubic-bezier(.65,0,.35,1) .86s both}
.itm-s2{stroke-dasharray:.62 1;animation:itm-draw2 .58s cubic-bezier(.65,0,.35,1) .96s both}
@keyframes itm-i{from{opacity:0;transform:translateY(34px) scaleY(.45)}to{opacity:1;transform:none}}
@keyframes itm-t{from{opacity:0;transform:translateY(-44px) rotate(-8deg)}to{opacity:1;transform:none}}
@keyframes itm-draw1{from{stroke-dashoffset:.8;opacity:0}12%{opacity:1}to{stroke-dashoffset:0;opacity:1}}
@keyframes itm-draw2{from{stroke-dashoffset:.62;opacity:0}12%{opacity:1}to{stroke-dashoffset:0;opacity:1}}
@media (prefers-reduced-motion: reduce){.itm-i,.itm-t,.itm-s1,.itm-s2{animation:none}}
`;

export function ItMark({ play = false, className, color = "currentColor" }: { play?: boolean; className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={cn("block", className)} aria-hidden="true" overflow="visible">
      <path d={I_PATH} fill={color} className={play ? "itm-i" : undefined} />
      <path d={T_PATH} fill={color} className={play ? "itm-t" : undefined} />
      <g transform="rotate(-28 100 104)">
        <ellipse cx={100} cy={104} rx={94} ry={56} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" pathLength={1}
          transform="rotate(196 100 104)" strokeDasharray={play ? undefined : ".8 1"} className={play ? "itm-s1" : undefined} />
        <ellipse cx={100} cy={104} rx={83} ry={46} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" pathLength={1}
          transform="rotate(214 100 104)" strokeDasharray={play ? undefined : ".62 1"} className={play ? "itm-s2" : undefined} />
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
