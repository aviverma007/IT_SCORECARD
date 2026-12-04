/* File record store, used when SQL Server isn't configured: one JSON file per tab in backend/data/store/.
   Every device that opens the scorecard sees the same data. Writes are atomic (temp file + rename),
   and every change is appended to _audit.jsonl. backend/data/ is git-ignored. */
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname, "../data/store");
fs.mkdirSync(DIR, { recursive: true });
const file = (m) => path.join(DIR, `${m.replace(/[^a-z0-9_-]/gi, "")}.json`);
const cache = new Map();

function read(m) {
  if (cache.has(m)) return cache.get(m);
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(file(m), "utf8")); } catch { /* not created yet */ }
  cache.set(m, rows);
  return rows;
}
function write(m, rows) {
  cache.set(m, rows);
  const f = file(m), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rows));
  fs.renameSync(tmp, f);
}
function audit(module, id, action, user, extra) {
  fs.appendFileSync(path.join(DIR, "_audit.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), module, id, action, user, ...extra })}\n`);
}

export async function list(module) { return read(module); }
export async function upsert(module, row, { user = null } = {}) {
  const rows = read(module).slice();
  const i = rows.findIndex((r) => String(r.id) === String(row.id));
  if (i < 0) rows.unshift(row); else rows[i] = row;
  write(module, rows);
  audit(module, row.id, "upsert", user);
  return row;
}
export async function remove(module, id, { user = null } = {}) {
  write(module, read(module).filter((r) => String(r.id) !== String(id)));
  audit(module, id, "delete", user);
}
export async function bulk(module, rows, { mode = "append", user = null, source = "excel" } = {}) {
  const incoming = new Map(rows.map((r) => [String(r.id), r]));
  const kept = mode === "replace" ? [] : read(module).filter((r) => !incoming.has(String(r.id)));
  write(module, [...rows, ...kept]);
  audit(module, "*", "bulk", user, { count: rows.length, mode, source });
  return rows.length;
}
export async function logSync(_source, fn) { return fn(); }
