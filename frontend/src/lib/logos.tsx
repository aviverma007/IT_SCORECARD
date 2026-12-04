import { useEffect, useState } from "react";
import { unzipSync } from "fflate";
import { cn } from "./utils";

/** App logos live on the server (backend/data/logos), uploaded once from Application status → Logos. */
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Logo file names that differ from the app name in the workbook. */
const ALIASES: Record<string, string> = { m3m1o: "m3mone", analyticsdashboard: "salesleasingdashboard", itsupport: "its" };

type Map_ = Map<string, string>;
let cache: Map_ | null = null;
let loading: Promise<Map_> | null = null;
const subs = new Set<(m: Map_) => void>();

async function load(): Promise<Map_> {
  try {
    const r = await fetch(`${BASE}/logos`, { signal: AbortSignal.timeout(4000) });
    const list = r.ok ? ((await r.json()) as { file: string; url: string; v: number }[]) : [];
    const m: Map_ = new Map();
    // SVG wins over PNG for the same name
    for (const f of [...list].sort((a, b) => Number(/\.svg$/i.test(a.file)) - Number(/\.svg$/i.test(b.file)))) {
      const k = norm(f.file.replace(/\.[a-z]+$/i, ""));
      m.set(ALIASES[k] ?? k, `${BASE.replace(/\/api$/, "")}${f.url}?v=${f.v}`);
    }
    return m;
  } catch { return new Map(); }
}
export function refreshLogos() {
  loading = load().then((m) => { cache = m; subs.forEach((f) => f(m)); return m; });
  return loading;
}
export function useLogos() {
  const [m, setM] = useState<Map_>(() => cache ?? new Map());
  useEffect(() => {
    subs.add(setM);
    if (!cache) void (loading ?? refreshLogos());
    return () => { subs.delete(setM); };
  }, []);
  return m;
}
export const logoOf = (m: Map_, ...names: (string | undefined)[]) => {
  for (const n of names) { if (!n) continue; const k = norm(n); const hit = m.get(ALIASES[k] ?? k); if (hit) return hit; }
  return undefined;
};

/** Square app logo, or a lettered tile when there is no logo file for it. */
export function AppLogo({ name, code, size = 36, className }: { name: string; code?: string; size?: number; className?: string }) {
  const m = useLogos();
  const src = logoOf(m, name, code);
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span aria-hidden="true" className={cn("grid flex-none place-items-center overflow-hidden rounded-[28%] bg-white shadow-[inset_0_0_0_1px_var(--line)]", className)} style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" className="h-full w-full object-contain p-[12%]" draggable={false} loading="lazy" />
        : <span className="grid h-full w-full place-items-center font-semibold" style={{ background: `hsl(${h} 55% 88%)`, color: `hsl(${h} 45% 26%)`, fontSize: Math.round(size * 0.36) }}>
            {name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?"}
          </span>}
    </span>
  );
}

const IMG = /\.(png|svg|jpe?g|webp|gif)$/i;
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** Upload a .zip of logos (any folder layout) and/or image files. File name = app name. */
export async function uploadLogos(files: File[], mode: "append" | "replace" = "append") {
  const out: { name: string; data: string }[] = [];
  for (const f of files) {
    const buf = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) {
      const z = unzipSync(buf, { filter: (e) => IMG.test(e.name) && !e.name.includes("__MACOSX") });
      for (const [p, data] of Object.entries(z)) out.push({ name: p.split("/").pop()!, data: b64(data) });
    } else if (IMG.test(f.name)) out.push({ name: f.name, data: b64(buf) });
  }
  if (!out.length) throw new Error("No PNG/SVG/JPG files found");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = import.meta.env.VITE_API_KEY as string | undefined;
  if (key) headers["x-api-key"] = key;
  const r = await fetch(`${BASE}/logos`, { method: "POST", headers, body: JSON.stringify({ files: out, mode }) });
  if (!r.ok) throw new Error(r.status === 404 ? "Server not reachable: logos are saved on the server" : `Upload failed (${r.status})`);
  const { count } = (await r.json()) as { count: number };
  await refreshLogos();
  return count;
}
