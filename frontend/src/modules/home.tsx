import { useEffect, useMemo, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { seedApps, type AppRec } from "@/data/apps";
import { seedTeam, type TeamMember } from "@/data/team";
import { hasSla, isOpen, seedTickets, slaMet, type Ticket } from "@/data/tickets";
import { num, pct, TODAY } from "@/lib/format";
import { AppLogo, logoOf, useLogos } from "@/lib/logos";
import { useCollection } from "@/lib/store";
import { TABS, type TabId } from "./registry";
import { ArrowRight } from "@/lib/icons";

/* Scroll story (after the "curated recommendations" landing): app logos float at different depths and the
   camera flies through them; a gap opens in the headline, a logo inside it flicks through your apps,
   then grows to fill the stage and becomes the live numbers. */
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const DEPTH = 6;
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function layout(n: number) {
  const r = rng(11), out: { x: number; y: number; z: number }[] = [];
  let g = 0;
  while (out.length < n && g++ < 4000) {
    const x = (r() * 2 - 1) * 1.25, y = (r() * 2 - 1) * 1.1;
    if (Math.abs(x) < 0.62 && Math.abs(y) < 0.42) continue; // keep the headline clear
    out.push({ x, y, z: (out.length / n) * DEPTH + r() * 0.3 });
  }
  return out;
}
const TRACK = 2.6; // stage heights of scroll

const BLURB: Partial<Record<TabId, string>> = {
  sla: "Live ServiceDesk tickets against their due times", projects: "Every IT project and where it stands", apps: "In-house and vendor apps, licences, tickets",
  team: "Who owns what, and what's on their plate", compliance: "Audits, policies and evidence", risk: "Risks scored by likelihood and impact",
  budget: "Budget against actual spend", vendors: "Vendors, contracts and POs", renewals: "Subscriptions and renewal dates", assets: "Laptops, servers and who has them",
  stakeholders: "Meetings and requirements from the business",
};

export default function HomeView() {
  const reduce = useReducedMotion();
  const apps = useCollection<AppRec>("applications", seedApps);
  const team = useCollection<TeamMember>("team", seedTeam);
  const tickets = useCollection<Ticket>("tickets", seedTickets);
  const logos = useLogos();
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const d30 = new Date(TODAY.getTime() - 29 * 864e5).toISOString().slice(0, 10);
  const recent = tickets.rows.filter((t) => t.createdAt.slice(0, 10) >= d30 && hasSla(t) && t.status === "Closed");
  const sla = recent.length ? (recent.filter(slaMet).length / recent.length) * 100 : 0;
  const open = tickets.rows.filter(isOpen).length;
  const live = apps.rows.filter((a) => a.status === "live").length;
  const mine = apps.rows.filter((a) => a.source === "in-house").length;
  // logos first, lettered tiles for the rest; repeat so the field is full
  const field = useMemo(() => {
    const list = [...apps.rows].sort((a, b) => Number(!!logoOf(logos, b.name, b.code)) - Number(!!logoOf(logos, a.name, a.code)));
    const out: AppRec[] = [];
    while (list.length && out.length < 26) out.push(list[out.length % list.length]!);
    return out;
  }, [apps.rows, logos]);
  const pos = useMemo(() => layout(field.length), [field.length]);
  const flick = field.slice(0, 10);

  useEffect(() => {
    const el = stage.current, tr = track.current;
    if (!el || !tr) return;
    const thumbs = [...el.querySelectorAll<HTMLElement>("[data-th]")];
    const flicks = [...el.querySelectorAll<HTMLElement>("[data-fk]")];
    let p = 0, cam = 0, last = performance.now(), raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const H = el.clientHeight, W = el.clientWidth;
      const travel = tr.offsetHeight - H;
      const target = travel > 0 ? clamp01(-tr.getBoundingClientRect().top / travel) : 0;
      p = reduce ? (target > 0.35 ? 1 : 0) : target + (p - target) * Math.exp(-dt / 140);
      cam = reduce ? 0 : cam + dt * 0.00007;
      const c = cam + smooth(span(p, 0, 0.45)) * 3.4;
      thumbs.forEach((t, i) => {
        const q = pos[i]!; const d = ((((q.z - c) % DEPTH) + DEPTH) % DEPTH) || DEPTH; const k = 1 / d;
        const o = clamp01((DEPTH - d) / 3) * clamp01((d - 0.45) / 0.55) * (1 - smooth(span(p, 0.3, 0.55)));
        t.style.transform = `translate3d(${W / 2 + q.x * (W / 2) * k}px, ${H / 2 + q.y * (H / 2) * k}px, 0) translate(-50%, -50%) scale(${k})`;
        t.style.opacity = o.toFixed(3); t.style.zIndex = String(Math.round(100 - d * 10));
      });
      const open_ = smooth(span(p, 0.08, 0.2)), grow = smooth(span(p, 0.24, 0.5));
      const w0 = Math.min(150, W * 0.2) * open_, h0 = Math.min(110, H * 0.14);
      const bw = lerp(w0, W, grow), bh = lerp(h0 * (0.55 + 0.45 * open_), H, grow);
      el.style.setProperty("--gap", `${w0}px`);
      el.style.setProperty("--l1", String(smooth(span(p, 0.04, 0.16))));
      el.style.setProperty("--push", String(grow));
      el.style.setProperty("--ui", String(smooth(span(p, 0.46, 0.62))));
      const box = el.querySelector<HTMLElement>("[data-box]")!;
      box.style.clipPath = `inset(${(H - bh) / 2}px ${(W - bw) / 2}px ${(H - bh) / 2}px ${(W - bw) / 2}px round ${lerp(14, 0, grow)}px)`;
      const fi = p > 0.08 && p < 0.26 ? Math.floor(span(p, 0.08, 0.26) * 14) % Math.max(1, flicks.length) : -1;
      flicks.forEach((f, i) => { f.style.opacity = (fi === -1 ? i === 0 : i === fi) ? String(1 - grow) : "0"; });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [pos, reduce, field.length, flick.length]);

  const words = (s: string, base = 0) => s.split(" ").map((w, i) => (
    <span key={i} className="inline-block animate-[hero-word_1.1s_cubic-bezier(.2,.8,.2,1)_both]" style={{ animationDelay: `${base + i * 0.08}s` }}>{w}&nbsp;</span>
  ));
  const goTab = (t: TabId) => { window.location.hash = t; };

  return (
    <div className="-mx-4 -mt-5 sm:-mx-6 sm:-mt-6">
      <style>{`@keyframes hero-word{from{opacity:0;filter:blur(8px);transform:translateY(.25em)}to{opacity:1;filter:none;transform:none}}`}</style>
      <div ref={track} style={{ height: `calc((100svh - 57px) * ${TRACK})` }} className="relative">
        <div ref={stage} className="sticky top-[57px] h-[calc(100svh-57px)] overflow-hidden bg-bg">
          {/* the logo field */}
          {field.map((a, i) => (
            <div key={i} data-th className="absolute left-0 top-0 opacity-0 will-change-transform">
              <div className="rounded-[26%] bg-card p-1.5 shadow-[0_10px_24px_rgba(0,0,0,.10)]"><AppLogo name={a.name} code={a.code} size={112} /></div>
            </div>
          ))}
          {/* headline */}
          <h1 className="pointer-events-none absolute inset-x-0 top-[calc(50%-1.9em)] z-[200] m-0 text-center text-[clamp(26px,3.6vw,58px)] font-medium leading-[1.1] tracking-[-0.03em] [text-shadow:0_0_24px_var(--bg),0_0_8px_var(--bg)]">
            <span className="block" style={{ opacity: "calc(1 - var(--l1, 0))", transform: "translateY(calc(var(--l1, 0) * -.4em))" }}>{words("All of IT at Smart World,")}</span>
          </h1>
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[200] h-[1.1em] -translate-y-1/2 [text-shadow:0_0_24px_var(--bg),0_0_8px_var(--bg)] text-[clamp(26px,3.6vw,58px)] font-medium leading-[1.1] tracking-[-0.03em]">
            <span className="absolute right-1/2 top-0 whitespace-nowrap" style={{ transform: "translateX(calc(var(--gap, 0px) * -.5 - .14em - var(--push, 0) * 60vw))" }}>{words("one", 0.3)}</span>
            <span className="absolute left-1/2 top-0 whitespace-nowrap" style={{ transform: "translateX(calc(var(--gap, 0px) * .5 + .14em + var(--push, 0) * 60vw))" }}>{words("scorecard.", 0.4)}</span>
          </div>
          {/* the gap: flicks through apps, then grows into the live panel */}
          <div data-box className="absolute inset-0 z-[150] bg-[#123b2a]" style={{ clipPath: "inset(50% 50% 50% 50%)" }}>
            {flick.map((a, i) => (
              <div key={i} data-fk className="absolute inset-0 grid place-items-center opacity-0"><AppLogo name={a.name} code={a.code} size={88} className="shadow-lg" /></div>
            ))}
            <div className="absolute inset-0 grid place-items-center p-6 text-[#eef6f0]" style={{ opacity: "var(--ui, 0)", transform: "translateY(calc((1 - var(--ui, 0)) * 24px))" }}>
              <div className="grid w-full max-w-[1100px] gap-8">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#9fd3b4]">Live right now</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
                  {[[pct(sla, 1), "tickets met SLA, last 30 days", "sla"], [num(open), "helpdesk tickets open", "sla"], [`${live}/${apps.rows.length}`, `applications live · ${mine} built in-house`, "apps"], [num(team.rows.length), "people on the IT team", "team"]].map(([v, l, t]) => (
                    <button key={l} type="button" onClick={() => goTab(t as TabId)} className="group text-left">
                      <b className="block text-[clamp(38px,5.4vw,84px)] font-medium leading-none tracking-[-0.04em]">{v}</b>
                      <span className="mt-2 flex items-center gap-1 text-[13.5px] text-[#b8d8c4] group-hover:text-white">{l} <ArrowRight size={14} className="opacity-0 transition-opacity group-hover:opacity-100" /></span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => goTab("sla")} className="rounded-full bg-[#d9f26b] px-5 py-2.5 text-[14px] font-semibold text-[#14301f] transition-transform hover:scale-[1.03]">Open the scorecard</button>
                  <span className="text-[12.5px] text-[#9fd3b4]">Tickets refresh from ServiceDesk Plus every few minutes.</span>
                </div>
              </div>
            </div>
          </div>
          <p className="pointer-events-none absolute bottom-5 left-1/2 z-[210] -translate-x-1/2 text-[11px] font-semibold uppercase tracking-[0.2em] text-faint" style={{ opacity: "calc(1 - var(--l1, 0))" }}>Scroll</p>
        </div>
      </div>

      {/* the ten views */}
      <section className="mx-auto max-w-[1500px] px-4 py-14 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-faint">Inside the scorecard</p>
        <h2 className="mt-1 max-w-[720px] text-[clamp(24px,2.8vw,40px)] font-medium leading-[1.1] tracking-[-0.03em]">Every view has KPIs you can click into, filters that follow each other, and an Edit button.</h2>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {TABS.filter((t) => t.id !== "home").map((t, i) => (
            <motion.button key={t.id} type="button" onClick={() => goTab(t.id)} initial={reduce ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: (i % 4) * 0.06, ease: [0.22, 1, 0.36, 1] }} className="card group flex flex-col gap-3 p-4 text-left hover:-translate-y-0.5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent-ink"><t.icon size={19} /></span>
              <b className="text-[15px] font-semibold">{t.label}</b>
              <span className="text-[12.5px] text-muted">{BLURB[t.id]}</span>
              <span className="mt-auto flex items-center gap-1 text-[12.5px] font-semibold text-accent-ink">Open <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" /></span>
            </motion.button>
          ))}
        </div>
      </section>
    </div>
  );
}
