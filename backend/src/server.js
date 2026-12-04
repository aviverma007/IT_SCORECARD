import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import compression from "compression";
import cron from "node-cron";
import "dotenv/config";
import { dbOk } from "./db.js";
import * as repo from "./repo.js";
import { SYNCS } from "./sync.js";
import { itManagerConfigured, state as ticketFeed, syncTickets } from "./connectors/itmanager.js";

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? true }));
app.use(compression());
app.use(express.json({ limit: "25mb" }));

const user = (req) => req.header("x-user") ?? null;
const guard = (req, res, next) => {
  if (!process.env.API_KEY || req.header("x-api-key") === process.env.API_KEY) return next();
  res.status(401).json({ error: "Missing or wrong x-api-key" });
};
const mod = (req, res, next) => (repo.MODULES.has(req.params.module) ? next() : res.status(404).json({ error: `Unknown module ${req.params.module}` }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); });

// ok = the API is up. db = SQL Server reachable. Tabs fed by an API (tickets) work even without SQL.
app.get("/api/health", wrap(async (_req, res) => res.json({ ok: true, db: await dbOk(), tickets: itManagerConfigured() || ticketFeed.tickets.length > 0, time: new Date().toISOString() })));

/* ── tickets: live from IT Manager (ServiceDesk Plus) ───────────────────── */
const ticketsLive = () => itManagerConfigured() || ticketFeed.tickets.length > 0;
app.get("/api/tickets/status", (_req, res) => res.json({
  source: "IT Manager · ServiceDesk Plus", configured: itManagerConfigured(), count: ticketFeed.tickets.length,
  lastOk: ticketFeed.lastOk, lastRun: ticketFeed.lastRun, error: ticketFeed.error, helpdesk: ticketFeed.helpdesk,
}));
app.post("/api/sync/tickets", guard, wrap(async (_req, res) => res.json({ count: await syncTickets() })));

app.get("/api/data/:module", mod, wrap(async (req, res) => {
  if (req.params.module === "tickets" && ticketsLive()) return res.json(ticketFeed.tickets);
  res.json(await repo.list(req.params.module));
}));
// tickets come from the helpdesk: edit them there, not here
const readOnly = (req, res, next) => (req.params.module === "tickets" && ticketsLive() ? res.status(409).json({ error: "Tickets come from ServiceDesk Plus via IT Manager and are read-only here." }) : next());
app.put("/api/data/:module/:id", guard, mod, readOnly, wrap(async (req, res) => {
  const row = { ...req.body, id: req.params.id };
  res.json(await repo.upsert(req.params.module, row, { user: user(req) }));
}));
app.delete("/api/data/:module/:id", guard, mod, readOnly, wrap(async (req, res) => { await repo.remove(req.params.module, req.params.id, { user: user(req) }); res.json({ ok: true }); }));
app.post("/api/data/:module/bulk", guard, mod, readOnly, wrap(async (req, res) => {
  const { rows = [], mode = "append" } = req.body ?? {};
  if (!Array.isArray(rows) || rows.some((r) => !r?.id)) return res.status(400).json({ error: "rows must be an array of objects with id" });
  res.json({ count: await repo.bulk(req.params.module, rows, { mode, source: "excel", user: user(req) }) });
}));

app.post("/api/sync/:source", guard, wrap(async (req, res) => {
  const fn = SYNCS[req.params.source];
  if (!fn) return res.status(404).json({ error: "Unknown source" });
  res.json({ count: await fn() });
}));

// Serve the built frontend from the same port in production
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/dist");
app.use(express.static(dist));
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html"), (e) => e && res.status(404).end()));

// Scheduled syncs (only for sources that are configured)
const schedule = (expr, name, enabled) => {
  if (!enabled || !expr) return;
  cron.schedule(expr, () => SYNCS[name]().then((n) => console.log(`[sync] ${name}: ${n}`)).catch((e) => console.error(`[sync] ${name} failed:`, e.message)));
  console.log(`[sync] ${name} scheduled: ${expr}`);
};
if (itManagerConfigured()) {
  const minutes = Math.max(1, Number(process.env.TICKETS_SYNC_MINUTES ?? 5));
  const tick = () => syncTickets().then((n) => console.log(`[tickets] ${n} tickets from IT Manager`)).catch((e) => console.error(`[tickets] ${e.message}`));
  setTimeout(tick, 2000);
  setInterval(tick, minutes * 60e3).unref();
  console.log(`[tickets] reading IT Manager every ${minutes} min`);
}
schedule(process.env.ZOHO_CRON, "zoho", !!process.env.ZOHO_REFRESH_TOKEN);
schedule(process.env.ZALR_CRON, "zalr-budget", !!process.env.ZALR_BASE_URL);
schedule(process.env.ZALR_CRON, "zalr-vendors", !!process.env.ZALR_BASE_URL);
schedule(process.env.ASSETS_CRON, "assets", !!process.env.SNIPEIT_TOKEN);

const port = Number(process.env.PORT ?? 4100);
const server = app.listen(port, "0.0.0.0", () => {
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => `http://${n.address}:${port}`);
  console.log(`\nIT Scorecard is running`);
  console.log(`  This computer:   http://localhost:${port}`);
  for (const u of lan) console.log(`  Other devices:   ${u}   (same Wi-Fi / network)`);
  console.log("");
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n✖ Port ${port} is already used by another app.`);
    console.error(`  Set a free port in backend/.env, e.g.  PORT=${port + 1}   then run npm start again.\n`);
    process.exit(1);
  }
  throw e;
});
