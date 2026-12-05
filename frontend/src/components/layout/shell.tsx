import { Suspense, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { TABS, VIEWS, type TabId } from "@/modules/registry";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Check, Menu, Moon, Pencil, Sun, X, PanelLeftOpen, PanelLeftClose } from "@/lib/icons";
import { Avatar, pageV } from "@/components/ui/primitives";
import { date, iso, TODAY } from "@/lib/format";
import { ItLogoTile } from "@/components/brand/it-logo";

const Logo = () => <ItLogoTile />;

function Nav({ tab, go }: { tab: TabId; go: (t: TabId) => void }) {
  const groups = [...new Set(TABS.map((t) => t.group))];
  return (
    <nav aria-label="Scorecard sections" className="grid gap-5">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{g}</p>
          <ul className="grid gap-0.5">
            {TABS.filter((t) => t.group === g).map((t) => {
              const on = t.id === tab;
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => go(t.id)} aria-current={on ? "page" : undefined}
                    className={cn("sk-nav relative flex h-10 w-full items-center gap-3 rounded-full px-3 text-left text-[13.5px] font-medium transition-colors", on ? "text-[#f2f8f4]" : "text-muted hover:bg-surface hover:text-fg")}>
                    {on && <motion.span layoutId="nav-pill" className="btn-primary absolute inset-0 rounded-full" transition={{ type: "spring", bounce: 0, duration: 0.45 }} />}
                    <t.icon size={18} strokeWidth={1.9} className="relative flex-none" />
                    <span className="relative truncate">{t.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Shell() {
  const { edit, setEdit, theme, setTheme, toasts, online, health } = useApp();
  const [tab, setTab] = useState<TabId>(() => {
    const parts = window.location.hash.slice(1).split("/");
    const h = parts[0] as TabId;
    // a fresh open (new tab / new visit) always starts on Home; a refresh keeps the page you were on; deep links (#apps/SAP) still work
    let first = false;
    try { first = !sessionStorage.getItem("itsc:opened"); sessionStorage.setItem("itsc:opened", "1"); } catch { /* storage blocked */ }
    if (first && !parts[1]) { try { history.replaceState(null, "", "#home"); } catch { /* sandboxed */ } return "home"; }
    return TABS.some((t) => t.id === h) ? h : "home";
  });
  /* desktop sidebar: closed on every open (just the logo and the open button); the button slides the full menu in and out */
  const [navOpen, setNavOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const go = (t: TabId) => {
    setTab(t); setDrawer(false);
    try { history.replaceState(null, "", `#${t}`); } catch { /* sandboxed preview */ }
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    const onHash = () => { const h = window.location.hash.slice(1).split("/")[0] as TabId; if (TABS.some((t) => t.id === h)) { setTab((cur) => { if (cur !== h) window.scrollTo({ top: 0 }); return h; }); } };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { document.title = `${TABS.find((t) => t.id === tab)?.label} · IT Scorecard`; }, [tab]);
  const View = VIEWS[tab];

  const sideFor = (closable: boolean) => (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center gap-2.5 px-2">
        <Logo />
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block text-[15px] font-semibold tracking-[-0.02em]">IT Scorecard</b>
          <small className="text-[11.5px] text-faint">Smart World Developers</small>
        </div>
        {closable && <button type="button" className="btn btn-ghost h-8 w-8 flex-none p-0" aria-label="Close menu" title="Close menu" onClick={() => setNavOpen(false)}><PanelLeftClose size={17} /></button>}
      </div>
      <Nav tab={tab} go={go} />
      <div className="mt-auto rounded-2xl bg-surface p-3 text-[12px] text-muted">
        <p className="flex items-center gap-1.5 font-semibold text-fg">
          <span className={cn("h-2 w-2 rounded-full", online && health.store !== "sql-down" ? "bg-ok" : online ? "bg-bad" : "bg-warn")} />
          {!online ? "Preview: sample data" : health.store === "sql" ? "Live: SQL Server" : health.store === "sql-down" ? "SQL Server unreachable" : "Live: saved on the server"}
        </p>
        <p className="mt-1">
          {!online ? "Edits save in this browser until the server is running."
            : health.store === "sql" ? "Edits are saved to the database for everyone."
            : health.store === "sql-down" ? "Can't reach SQL Server: check SQL_* in backend/.env."
            : "Edits are saved on the server for everyone (no SQL Server yet)."}
        </p>
      </div>
    </div>
  );
  const side = sideFor(false);

  return (
    <div className="min-h-full lg:flex">
      <aside className={cn("sk-side sticky top-0 hidden h-screen flex-none overflow-hidden border-r border-line bg-card transition-[width] duration-300 ease-[cubic-bezier(.65,0,.35,1)] lg:block", navOpen ? "w-[260px]" : "w-[68px]")}>
        <AnimatePresence initial={false} mode="popLayout">
          {navOpen ? (
            <motion.div key="full" className="scroll-thin h-full w-[260px] overflow-y-auto" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22, delay: 0.05 }}>
              {sideFor(true)}
            </motion.div>
          ) : (
            <motion.div key="rail" className="flex h-full w-[68px] flex-col items-center gap-3 py-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <button type="button" onClick={() => go("home")} aria-label="Home" title="Home" className="rounded-[12px] transition-transform hover:scale-105"><Logo /></button>
              <button type="button" onClick={() => setNavOpen(true)} aria-label="Open menu" title="Open menu"
                className="btn btn-ghost h-9 w-9 p-0 text-muted hover:text-fg"><PanelLeftOpen size={18} /></button>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-[60] lg:hidden">
            <motion.div className="absolute inset-0 bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside className="absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-card" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.35 }}>
              <button type="button" className="btn btn-ghost absolute right-3 top-3 h-9 w-9 p-0" aria-label="Close menu" onClick={() => setDrawer(false)}><X size={18} /></button>
              {side}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="min-w-0 flex-1">
        <header className="sk-toolbar sticky top-0 z-40 flex items-center gap-2 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur-md sm:px-6">
          <button type="button" className="btn btn-ghost h-9 w-9 p-0 lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu size={19} /></button>
          <p className="hidden text-[12.5px] text-faint sm:block"><time dateTime={iso(TODAY)}>{date(iso(TODAY))}</time></p>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} className="btn h-9 w-9 p-0">
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button type="button" aria-pressed={edit} onClick={() => setEdit(!edit)} className={cn("btn h-9", edit && "btn-primary")}>
              {edit ? <Check size={16} /> : <Pencil size={15} />}{edit ? "Done editing" : "Edit"}
            </button>
            <span className="ml-1 hidden items-center gap-2 sm:flex">
              <Avatar name="Anirudh Verma" size={34} />
              <span className="leading-tight"><b className="block text-[13px] font-semibold">Anirudh Verma</b><small className="text-[11px] text-faint">IT</small></span>
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6 sm:py-6">
          <Suspense fallback={<div className="grid h-60 place-items-center text-muted">Loading…</div>}>
            <motion.div key={tab} variants={pageV} initial="hidden" animate="show" className="flex flex-col gap-4">
              <View />
            </motion.div>
          </Suspense>
        </main>
      </div>

      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[90] grid -translate-x-1/2 gap-2" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} className="rounded-full bg-fg px-4 py-2 text-[13px] font-semibold text-card shadow-pop" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
