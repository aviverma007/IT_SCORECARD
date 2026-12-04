import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { animate, AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { seedApps, type AppRec } from "@/data/apps";
import { seedTeam, type TeamMember } from "@/data/team";
import { hasSla, isOpen, seedTickets, slaMet, type Ticket } from "@/data/tickets";
import { num, TODAY } from "@/lib/format";
import { AppLogo, logoOf, useLogos } from "@/lib/logos";
import { useCollection } from "@/lib/store";
import { TABS, type TabId } from "./registry";
import { ArrowRight } from "@/lib/icons";

/* Scroll story (after the "curated recommendations" landing):
   1. app logos float at different depths, bob, follow the mouse; logos orbit the headline; the camera flies through on scroll;
   2. a gap opens in the headline and a logo inside it flicks through your apps;
   3. the gap grows to fill the stage and becomes the live numbers, which count up. */
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const DEPTH = 6;
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function layout(n: number) {
  const r = rng(11), out: { x: number; y: number; z: number; ph: number; rot: number }[] = [];
  let g = 0;
  while (out.length < n && g++ < 4000) {
    const x = (r() * 2 - 1) * 1.3, y = (r() * 2 - 1) * 1.15;
    if (Math.abs(x) < 0.62 && Math.abs(y) < 0.42) continue; // keep the headline clear
    out.push({ x, y, z: (out.length / n) * DEPTH + r() * 0.3, ph: r() * Math.PI * 2, rot: (r() * 2 - 1) * 9 });
  }
  return out;
}
const TRACK = 2.8; // stage heights of scroll
const ROTATE = ["ticket", "application", "licence", "rupee", "renewal", "risk", "vendor", "laptop"];
const HEAD = "clamp(26px,3.6vw,58px)";

const BLURB: Partial<Record<TabId, string>> = {
  sla: "Live ServiceDesk tickets against their due times", projects: "Every IT project and where it stands", apps: "In-house and vendor apps, licences, tickets",
  team: "Who owns what, and what's on their plate", compliance: "Audits, policies and evidence", risk: "Risks scored by likelihood and impact",
  budget: "Budget against actual spend", vendors: "Vendors, contracts and POs", renewals: "Subscriptions and renewal dates", assets: "Laptops, servers and who has them",
  stakeholders: "Meetings and requirements from the business",
};

function CountUp({ value, go, format }: { value: number; go: boolean; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const f = format ?? ((n: number) => num(Math.round(n)));
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (!go) { el.textContent = f(0); return; }
    const c = animate(0, value, { duration: 1.6, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => { el.textContent = f(v); } });
    return () => c.stop();
  }, [go, value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{f(0)}</span>;
}

function Rotator() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = window.setInterval(() => setI((x) => (x + 1) % ROTATE.length), 1900); return () => window.clearInterval(t); }, []);
  return (
    <span className="relative inline-grid h-[1.3em] overflow-hidden align-bottom">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={ROTATE[i]} initial={{ y: "100%", opacity: 0, filter: "blur(6px)" }} animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }} exit={{ y: "-100%", opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="col-start-1 row-start-1 whitespace-nowrap font-semibold text-accent-ink">{ROTATE[i]}</motion.span>
      </AnimatePresence>
    </span>
  );
}

function Marquee({ apps, reverse, speed = 40, dark }: { apps: AppRec[]; reverse?: boolean; speed?: number; dark?: boolean }) {
  if (!apps.length) return null;
  const row = [...apps, ...apps];
  return (
    <div className="group relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <div className="flex w-max gap-3 group-hover:[animation-play-state:paused]" style={{ animation: `hero-marquee ${speed}s linear infinite${reverse ? " reverse" : ""}` }}>
        {row.map((a, i) => (
          <span key={i} className={dark ? "flex items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 text-[12.5px] text-white/85" : "flex items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3.5 text-[13px] font-medium shadow-card"}>
            <AppLogo name={a.name} code={a.code} size={dark ? 26 : 30} /> {a.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function TiltCard({ children, onClick, i }: { children: ReactNode; onClick: () => void; i: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const move = (e: RPointerEvent) => {
    const el = ref.current; if (!el || reduce) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 10}deg`); el.style.setProperty("--ry", `${(x - 0.5) * 12}deg`);
    el.style.setProperty("--gx", `${x * 100}%`); el.style.setProperty("--gy", `${y * 100}%`); el.style.setProperty("--go", "1");
  };
  const leave = () => { const el = ref.current; if (!el) return; el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); el.style.setProperty("--go", "0"); };
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 28, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.7, delay: (i % 4) * 0.07, ease: [0.22, 1, 0.36, 1] }} className="[perspective:900px]">
      <button ref={ref} type="button" onClick={onClick} onPointerMove={move} onPointerLeave={leave}
        className="card group relative flex h-full w-full flex-col gap-3 overflow-hidden p-4 text-left transition-[transform,box-shadow] duration-300 ease-out [transform:rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))] hover:shadow-pop">
        <span aria-hidden className="pointer-events-none absolute inset-0 transition-opacity duration-300" style={{ opacity: "var(--go, 0)", background: "radial-gradient(260px circle at var(--gx,50%) var(--gy,50%), color-mix(in oklab, var(--accent-400) 30%, transparent), transparent 70%)" }} />
        {children}
      </button>
    </motion.div>
  );
}

export default function HomeView() {
  const reduce = useReducedMotion();
  const apps = useCollection<AppRec>("applications", seedApps);
  const team = useCollection<TeamMember>("team", seedTeam);
  const tickets = useCollection<Ticket>("tickets", seedTickets);
  const logos = useLogos();
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [panelIn, setPanelIn] = useState(false);
  const panelRef = useRef(false);

  const d30 = new Date(TODAY.getTime() - 29 * 864e5).toISOString().slice(0, 10);
  const recent = tickets.rows.filter((t) => t.createdAt.slice(0, 10) >= d30 && hasSla(t) && t.status === "Closed");
  const sla = recent.length ? (recent.filter(slaMet).length / recent.length) * 100 : 0;
  const open = tickets.rows.filter(isOpen).length;
  const live = apps.rows.filter((a) => a.status === "live").length;
  const mine = apps.rows.filter((a) => a.source === "in-house").length;
  const withLogo = useMemo(() => [...apps.rows].sort((a, b) => Number(!!logoOf(logos, b.name, b.code)) - Number(!!logoOf(logos, a.name, a.code))), [apps.rows, logos]);
  const field = useMemo(() => { const out: AppRec[] = []; while (withLogo.length && out.length < 28) out.push(withLogo[out.length % withLogo.length]!); return out; }, [withLogo]);
  const pos = useMemo(() => layout(field.length), [field.length]);
  const flick = field.slice(0, 12);
  const orbit = withLogo.slice(10, 18);
  const half = Math.ceil(withLogo.length / 2);

  useEffect(() => {
    const el = stage.current, tr = track.current;
    if (!el || !tr) return;
    const thumbs = [...el.querySelectorAll<HTMLElement>("[data-th]")];
    const flicks = [...el.querySelectorAll<HTMLElement>("[data-fk]")];
    const orbs = [...el.querySelectorAll<HTMLElement>("[data-orb]")];
    const box = el.querySelector<HTMLElement>("[data-box]")!;
    const bar = el.querySelector<HTMLElement>("[data-bar]");
    let p = 0, cam = 0, last = performance.now(), raf = 0, mx = 0, my = 0, tx = 0, ty = 0, sx = -999, sy = -999;
    const onMove = (e: PointerEvent) => { const r = el.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width) * 2 - 1; ty = ((e.clientY - r.top) / r.height) * 2 - 1; sx = e.clientX - r.left; sy = e.clientY - r.top; };
    window.addEventListener("pointermove", onMove, { passive: true });
    const frame = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const H = el.clientHeight, W = el.clientWidth;
      const travel = tr.offsetHeight - H;
      const target = travel > 0 ? clamp01(-tr.getBoundingClientRect().top / travel) : 0;
      p = reduce ? (target > 0.35 ? 1 : 0) : target + (p - target) * Math.exp(-dt / 140);
      cam = reduce ? 0 : cam + dt * 0.00008;
      if (!reduce) { const e = 1 - Math.exp(-dt / 220); mx += (tx - mx) * e; my += (ty - my) * e; }
      const c = cam + smooth(span(p, 0, 0.45)) * 3.4;
      const ts = now / 1000;
      const l1 = smooth(span(p, 0.04, 0.16));
      thumbs.forEach((t, i) => {
        const q = pos[i]!; const d = ((((q.z - c) % DEPTH) + DEPTH) % DEPTH) || DEPTH; const k = 1 / d;
        const bob = reduce ? 0 : Math.sin(ts * 0.9 + q.ph) * 10 * k;
        const px = W / 2 + q.x * (W / 2) * k - mx * 40 * k, py = H / 2 + q.y * (H / 2) * k - my * 28 * k + bob;
        // fade anything that drifts behind the headline
        const nx = Math.abs(px - W / 2) / (W * 0.34), ny = Math.abs(py - H / 2) / (H * 0.22);
        const clear = clamp01(Math.max(nx, ny) * 1.6 - 0.6);
        const o = clamp01((DEPTH - d) / 3) * clamp01((d - 0.45) / 0.55) * (1 - smooth(span(p, 0.3, 0.55))) * clear;
        const rot = reduce ? 0 : q.rot * Math.sin(ts * 0.5 + q.ph);
        t.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%) scale(${k}) rotate(${rot}deg)`;
        t.style.opacity = o.toFixed(3); t.style.zIndex = String(Math.round(100 - d * 10));
        t.style.filter = d > 3.4 ? `blur(${((d - 3.4) * 1.1).toFixed(1)}px)` : "";
      });
      // orbiting logos on a tilted ellipse around the headline (behind the text on the far side)
      const rx = Math.min(W * 0.42, 560), ry = Math.min(H * 0.3, 230);
      orbs.forEach((o, i) => {
        const a = (reduce ? 0 : ts * 0.16) + (i / orbs.length) * Math.PI * 2;
        const s = Math.sin(a), depth = (s + 1) / 2; // 0 back … 1 front
        const x = W / 2 + Math.cos(a) * rx - mx * 18, y = H / 2 + s * ry * 0.55 - my * 12 + 10;
        o.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${0.62 + depth * 0.5})`;
        o.style.opacity = ((0.25 + depth * 0.75) * (1 - l1 * 1.4)).toFixed(3);
        o.style.zIndex = depth > 0.5 ? "205" : "110";
        o.style.filter = depth < 0.4 ? `blur(${((0.4 - depth) * 4).toFixed(1)}px)` : "";
      });
      const open_ = smooth(span(p, 0.08, 0.2)), grow = smooth(span(p, 0.24, 0.5));
      const w0 = Math.min(150, W * 0.2) * open_, h0 = Math.min(110, H * 0.14);
      const bw = lerp(w0, W, grow), bh = lerp(h0 * (0.55 + 0.45 * open_), H, grow);
      el.style.setProperty("--gap", `${w0}px`);
      el.style.setProperty("--l1", String(l1));
      el.style.setProperty("--push", String(grow));
      el.style.setProperty("--ui", String(smooth(span(p, 0.46, 0.62))));
      el.style.setProperty("--mx", mx.toFixed(4)); el.style.setProperty("--my", my.toFixed(4));
      el.style.setProperty("--sx", `${sx}px`); el.style.setProperty("--sy", `${sy}px`);
      box.style.clipPath = `inset(${(H - bh) / 2}px ${(W - bw) / 2}px ${(H - bh) / 2}px ${(W - bw) / 2}px round ${lerp(18, 0, grow)}px)`;
      if (bar) bar.style.transform = `scaleX(${p.toFixed(4)})`;
      const fi = p > 0.08 && p < 0.26 ? Math.floor(span(p, 0.08, 0.26) * 16) % Math.max(1, flicks.length) : -1;
      flicks.forEach((f, i) => { const on = fi === -1 ? i === 0 : i === fi; f.style.opacity = on ? String(1 - grow) : "0"; f.style.transform = on ? "scale(1)" : "scale(.7)"; });
      const inNow = p > 0.52;
      if (inNow !== panelRef.current) { panelRef.current = inNow; setPanelIn(inNow); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", onMove); };
  }, [pos, reduce, field.length, flick.length, orbit.length]);

  const words = (s: string, base = 0) => s.split(" ").map((w, i) => (
    <span key={i} className="inline-block animate-[hero-word_1.1s_cubic-bezier(.2,.8,.2,1)_both]" style={{ animationDelay: `${base + i * 0.08}s` }}>{w}&nbsp;</span>
  ));
  const goTab = (t: TabId) => { window.location.hash = t; };
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabsIn = useInView(tabsRef, { once: true, margin: "-80px" });
  const glow = "[text-shadow:0_0_24px_var(--bg),0_0_8px_var(--bg)]";

  return (
    <div className="-mx-4 -mt-5 sm:-mx-6 sm:-mt-6" data-hero>
      <style>{`
        @keyframes hero-word{from{opacity:0;filter:blur(10px);transform:translateY(.35em) rotate(2deg)}to{opacity:1;filter:none;transform:none}}
        @keyframes hero-shine{0%{background-position:0% 50%}100%{background-position:200% 50%}}
        @keyframes hero-drift1{0%,100%{transform:translate(-10%,-6%) scale(1)}50%{transform:translate(12%,8%) scale(1.15)}}
        @keyframes hero-drift2{0%,100%{transform:translate(8%,10%) scale(1.1)}50%{transform:translate(-12%,-8%) scale(.95)}}
        @keyframes hero-drift3{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-6%,12%) scale(1.2)}}
        @keyframes hero-dash{to{stroke-dashoffset:-400}}
        @keyframes hero-marquee{to{transform:translateX(-50%)}}
        @keyframes hero-wheel{0%{transform:translate(-50%,0);opacity:1}70%{transform:translate(-50%,9px);opacity:0}100%{opacity:0}}
        @keyframes hero-ping{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.6);opacity:0}}
        @keyframes hero-sweep{0%,60%{left:-40%}100%{left:130%}}
        @media (prefers-reduced-motion: reduce){[data-hero] *{animation:none!important}}
      `}</style>
      <div ref={track} style={{ height: `calc((100svh - 57px) * ${TRACK})` }} className="relative">
        <div ref={stage} className="sticky top-[57px] h-[calc(100svh-57px)] overflow-hidden bg-bg">
          {/* aurora + grid + cursor spotlight */}
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: "translate3d(calc(var(--mx,0) * -18px), calc(var(--my,0) * -12px), 0)" }}>
            <div className="absolute left-[6%] top-[4%] h-[48vh] w-[46vw] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent-400)_60%,transparent),transparent_65%)] opacity-70 blur-3xl [animation:hero-drift1_18s_ease-in-out_infinite]" />
            <div className="absolute right-[2%] top-[28%] h-[52vh] w-[40vw] rounded-full bg-[radial-gradient(circle,rgba(217,242,107,.6),transparent_65%)] opacity-70 blur-3xl [animation:hero-drift2_22s_ease-in-out_infinite]" />
            <div className="absolute bottom-[-12%] left-[28%] h-[48vh] w-[44vw] rounded-full bg-[radial-gradient(circle,rgba(110,170,255,.42),transparent_65%)] opacity-70 blur-3xl [animation:hero-drift3_26s_ease-in-out_infinite]" />
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-[-40px] opacity-50 [background-image:radial-gradient(color-mix(in_oklab,var(--fg)_22%,transparent)_1px,transparent_1px)] [background-size:26px_26px] [mask-image:radial-gradient(ellipse_at_center,#000_20%,transparent_72%)]"
            style={{ transform: "translate3d(calc(var(--mx,0) * 14px), calc(var(--my,0) * 10px), 0)" }} />
          <div aria-hidden className="pointer-events-none absolute inset-0 z-[5]" style={{ background: "radial-gradient(380px circle at var(--sx,-999px) var(--sy,-999px), color-mix(in oklab, var(--accent-400) 24%, transparent), transparent 70%)" }} />

          {/* orbit path */}
          <svg aria-hidden className="pointer-events-none absolute inset-0 z-[100] h-full w-full" style={{ opacity: "calc(.9 - var(--l1, 0) * 1.4)" }}>
            <ellipse cx="50%" cy="calc(50% + 10px)" rx="min(42%, 560px)" ry="min(16.5%, 126px)" fill="none" stroke="color-mix(in oklab, var(--accent-700) 40%, transparent)" strokeWidth="1.2" strokeDasharray="4 8" style={{ animation: "hero-dash 30s linear infinite" }} />
            <ellipse cx="50%" cy="calc(50% + 10px)" rx="min(31%, 410px)" ry="min(11%, 86px)" fill="none" stroke="color-mix(in oklab, var(--accent-700) 22%, transparent)" strokeWidth="1" strokeDasharray="2 10" style={{ animation: "hero-dash 40s linear infinite reverse" }} />
          </svg>
          {orbit.map((a, i) => (
            <div key={`o${i}`} data-orb className="pointer-events-none absolute left-0 top-0 opacity-0 will-change-transform">
              <div className="rounded-[26%] bg-card p-1 shadow-[0_10px_22px_rgba(0,0,0,.14)] ring-1 ring-black/5"><AppLogo name={a.name} code={a.code} size={46} /></div>
            </div>
          ))}

          {/* the logo field */}
          {field.map((a, i) => (
            <div key={i} data-th className="absolute left-0 top-0 opacity-0 will-change-transform">
              <div className="rounded-[26%] bg-card p-1.5 shadow-[0_14px_30px_rgba(0,0,0,.12)] ring-1 ring-black/5"><AppLogo name={a.name} code={a.code} size={112} /></div>
            </div>
          ))}

          {/* live chip */}
          <div className="absolute inset-x-0 z-[210] flex justify-center" style={{ top: `calc(50% - ${HEAD} * 2.35)`, opacity: "calc(1 - var(--l1, 0) * 1.5)" }}>
            <motion.div initial={reduce ? false : { opacity: 0, y: -12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.1, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center gap-2 rounded-full bg-card/85 px-3.5 py-1.5 text-[12.5px] font-medium shadow-card backdrop-blur-md">
              <span className="relative grid h-2 w-2 place-items-center"><span className="absolute h-2 w-2 rounded-full bg-[#e5484d] [animation:hero-ping_1.6s_ease-out_infinite]" /><span className="h-2 w-2 rounded-full bg-[#e5484d]" /></span>
              LIVE · {num(tickets.rows.length)} tickets · {apps.rows.length} apps · {team.rows.length} people
            </motion.div>
          </div>

          {/* headline */}
          <h1 className={`pointer-events-none absolute inset-x-0 z-[200] m-0 text-center font-medium leading-[1.1] tracking-[-0.03em] ${glow}`} style={{ top: `calc(50% - ${HEAD} * 1.65)`, fontSize: HEAD }}>
            <span className="block" style={{ opacity: "calc(1 - var(--l1, 0))", transform: "translateY(calc(var(--l1, 0) * -.4em))" }}>{words("All of IT at Smart World,")}</span>
          </h1>
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[200] h-[1.1em] -translate-y-1/2 font-medium leading-[1.1] tracking-[-0.03em]" style={{ fontSize: HEAD }}>
            <span className={`absolute right-1/2 top-0 whitespace-nowrap ${glow}`} style={{ transform: "translateX(calc(var(--gap, 0px) * -.5 - .14em - var(--push, 0) * 60vw))" }}>{words("one", 0.3)}</span>
            <span className="absolute left-1/2 top-0 whitespace-nowrap" style={{ transform: "translateX(calc(var(--gap, 0px) * .5 + .14em + var(--push, 0) * 60vw))" }}>
              <span className="inline-block bg-[linear-gradient(90deg,var(--accent-700),#5fae3e,#c5e85a,#5fae3e,var(--accent-700))] bg-[length:200%_100%] bg-clip-text pb-[.08em] text-transparent [animation:hero-word_1.1s_cubic-bezier(.2,.8,.2,1)_.4s_both,hero-shine_5s_linear_1.5s_infinite]">scorecard.</span>
            </span>
          </div>
          <p className={`pointer-events-none absolute inset-x-0 z-[200] text-center text-muted ${glow}`} style={{ top: `calc(50% + ${HEAD} * .85)`, fontSize: "clamp(14px,1.25vw,19px)", opacity: "calc(1 - var(--l1, 0) * 1.6)" }}>
            <motion.span initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.7 }} className="inline-flex items-baseline gap-1.5">
              Every <Rotator /> in one place, live.
            </motion.span>
          </p>

          {/* the gap: flicks through apps, then grows into the live panel */}
          <div data-box className="absolute inset-0 z-[150] overflow-hidden bg-[#0f2f22]" style={{ clipPath: "inset(50% 50% 50% 50%)" }}>
            <div aria-hidden className="absolute inset-0">
              <div className="absolute -left-[10%] top-[-20%] h-[70%] w-[60%] rounded-full bg-[radial-gradient(circle,rgba(124,194,66,.45),transparent_65%)] blur-3xl [animation:hero-drift1_16s_ease-in-out_infinite]" />
              <div className="absolute bottom-[-25%] right-[-10%] h-[80%] w-[60%] rounded-full bg-[radial-gradient(circle,rgba(217,242,107,.28),transparent_65%)] blur-3xl [animation:hero-drift2_20s_ease-in-out_infinite]" />
              <div className="absolute inset-0 [background-image:linear-gradient(rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.05)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,#000,transparent_75%)]" />
            </div>
            {flick.map((a, i) => (
              <div key={i} data-fk className="absolute inset-0 grid place-items-center opacity-0 transition-transform duration-150"><AppLogo name={a.name} code={a.code} size={88} className="shadow-lg" /></div>
            ))}
            <div className="absolute inset-0 grid place-items-center p-6 text-[#eef6f0]" style={{ opacity: "var(--ui, 0)", transform: "translateY(calc((1 - var(--ui, 0)) * 24px))" }}>
              <div className="grid w-full max-w-[1100px] gap-8">
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#9fd3b4]"><span className="relative grid h-2 w-2 place-items-center"><span className="absolute h-2 w-2 rounded-full bg-[#d9f26b] [animation:hero-ping_1.6s_ease-out_infinite]" /><span className="h-2 w-2 rounded-full bg-[#d9f26b]" /></span>Live right now</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
                  {([
                    [sla, (n: number) => `${n.toFixed(1)}%`, "tickets met SLA, last 30 days", "sla"],
                    [open, undefined, "helpdesk tickets open", "sla"],
                    [live, (n: number) => `${Math.round(n)}/${apps.rows.length}`, `applications live · ${mine} built in-house`, "apps"],
                    [team.rows.length, undefined, "people on the IT team", "team"],
                  ] as [number, ((n: number) => string) | undefined, string, TabId][]).map(([v, f, l, t], i) => (
                    <motion.button key={l} type="button" onClick={() => goTab(t)} className="group text-left" initial={false} animate={panelIn ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }} transition={{ delay: panelIn ? i * 0.09 : 0, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
                      <b className="block text-[clamp(38px,5.4vw,84px)] font-medium leading-none tracking-[-0.04em] tabular-nums"><CountUp value={v} go={panelIn} format={f} /></b>
                      <span className="mt-3 block h-px w-full bg-white/15"><motion.span className="block h-px origin-left bg-[#d9f26b]" initial={false} animate={{ scaleX: panelIn ? 1 : 0 }} transition={{ delay: 0.3 + i * 0.1, duration: 1.1, ease: [0.22, 1, 0.36, 1] }} /></span>
                      <span className="mt-2 flex items-center gap-1 text-[13.5px] text-[#b8d8c4] group-hover:text-white">{l} <ArrowRight size={14} className="-translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" /></span>
                    </motion.button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <motion.button type="button" onClick={() => goTab("sla")} whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}
                    className="relative overflow-hidden rounded-full bg-[#d9f26b] px-5 py-2.5 text-[14px] font-semibold text-[#14301f] before:absolute before:inset-y-0 before:left-[-40%] before:w-[30%] before:skew-x-[-20deg] before:bg-white/50 before:content-[''] before:[animation:hero-sweep_2.8s_ease-in-out_infinite]">
                    <span className="relative">Open the scorecard</span>
                  </motion.button>
                  <span className="text-[12.5px] text-[#9fd3b4]">Tickets refresh from ServiceDesk Plus every few minutes.</span>
                </div>
                <div className="grid gap-2 pt-2">
                  <Marquee apps={withLogo.slice(0, half)} dark speed={50} />
                  <Marquee apps={withLogo.slice(half)} dark reverse speed={56} />
                </div>
              </div>
            </div>
          </div>

          {/* scroll cue + progress */}
          <div className="pointer-events-none absolute bottom-5 left-1/2 z-[210] flex -translate-x-1/2 flex-col items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-faint" style={{ opacity: "calc(1 - var(--l1, 0) * 2)" }}>
            <span className="relative h-8 w-5 rounded-full border-[1.5px] border-[color-mix(in_oklab,var(--fg)_35%,transparent)]"><span className="absolute left-1/2 top-1.5 h-1.5 w-1 rounded-full bg-[var(--fg)] opacity-70 [animation:hero-wheel_1.6s_ease-in-out_infinite]" /></span>
            Scroll
          </div>
          <span data-bar className="absolute bottom-0 left-0 z-[220] h-[3px] w-full origin-left bg-[linear-gradient(90deg,var(--accent-700),#d9f26b)]" style={{ transform: "scaleX(0)" }} />
        </div>
      </div>

      {/* every app, scrolling */}
      <section className="grid gap-3 border-y border-[var(--line)] bg-surface/50 py-6">
        <Marquee apps={withLogo.slice(0, half)} speed={60} />
        <Marquee apps={withLogo.slice(half)} reverse speed={66} />
      </section>

      {/* the views */}
      <section ref={tabsRef} className="mx-auto max-w-[1500px] px-4 py-14 sm:px-6">
        <motion.p initial={false} animate={tabsIn ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }} className="text-[11px] font-semibold uppercase tracking-[0.22em] text-faint">Inside the scorecard</motion.p>
        <h2 className="mt-1 max-w-[760px] text-[clamp(24px,2.8vw,40px)] font-medium leading-[1.1] tracking-[-0.03em]">
          {"Every view has KPIs you can click into, filters that follow each other, and an Edit button.".split(" ").map((w, i) => (
            <motion.span key={i} className="inline-block" initial={false} animate={tabsIn ? { opacity: 1, y: 0, filter: "blur(0px)" } : { opacity: 0, y: 14, filter: "blur(6px)" }} transition={{ delay: i * 0.035, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>{w}&nbsp;</motion.span>
          ))}
        </h2>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {TABS.filter((t) => t.id !== "home").map((t, i) => (
            <TiltCard key={t.id} i={i} onClick={() => goTab(t.id)}>
              <span className="relative grid h-11 w-11 place-items-center rounded-xl bg-accent-soft text-accent-ink transition-transform duration-500 group-hover:rotate-[-8deg] group-hover:scale-110"><t.icon size={20} /></span>
              <b className="relative text-[15px] font-semibold">{t.label}</b>
              <span className="relative text-[12.5px] text-muted">{BLURB[t.id]}</span>
              <span className="relative mt-auto flex items-center gap-1 text-[12.5px] font-semibold text-accent-ink">Open <ArrowRight size={13} className="transition-transform duration-300 group-hover:translate-x-1" /></span>
            </TiltCard>
          ))}
        </div>
      </section>
    </div>
  );
}
