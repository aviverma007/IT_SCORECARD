/**
 * Application logos. Kept on the server in backend/data/logos (not in git), uploaded from the
 * Application status tab (zip or images). Served at /api/logos/<file>.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "data/logos"); // uploaded from the app (wins)
const BUNDLED = path.join(ROOT, "logos"); // shipped in the repo: logos/in-house, logos/vendor
const OK = /\.(png|svg|jpe?g|webp|gif)$/i;
const safe = (n) => path.basename(String(n)).replace(/[^\w .&()+-]/g, "_").slice(0, 120);

export const logos = express.Router();

/** file name → full path; uploaded logos override bundled ones with the same name. */
function all() {
  const m = new Map();
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (OK.test(e.name)) m.set(e.name, p); } };
  walk(BUNDLED); walk(DIR);
  return m;
}

logos.get("/", (_req, res) => {
  res.json([...all()].map(([f, p]) => ({ file: f, url: `/api/logos/${encodeURIComponent(f)}`, v: Math.round(fs.statSync(p).mtimeMs) })));
});

logos.get("/:file", (req, res) => {
  const p = all().get(safe(req.params.file));
  if (!p) return res.status(404).end();
  res.setHeader("Cache-Control", "public, max-age=3600");
  if (/\.svg$/i.test(p)) res.setHeader("Content-Security-Policy", "script-src 'none'");
  res.sendFile(p);
});

/** body: { files: [{ name, data (base64) }], mode?: "replace" | "append" } */
export const uploadLogos = (req, res) => {
  const { files = [], mode = "append" } = req.body ?? {};
  if (!Array.isArray(files)) return res.status(400).json({ error: "files must be an array" });
  fs.mkdirSync(DIR, { recursive: true });
  if (mode === "replace") for (const f of fs.readdirSync(DIR)) if (OK.test(f)) fs.unlinkSync(path.join(DIR, f));
  let n = 0;
  for (const f of files) {
    const name = safe(f?.name);
    if (!OK.test(name) || typeof f?.data !== "string") continue;
    const buf = Buffer.from(f.data, "base64");
    if (buf.length > 3 * 1024 * 1024) continue;
    if (/\.svg$/i.test(name) && /<script|on\w+\s*=/i.test(buf.toString("utf8"))) continue; // no scripts in SVGs
    fs.writeFileSync(path.join(DIR, name), buf);
    n++;
  }
  res.json({ count: n });
};
