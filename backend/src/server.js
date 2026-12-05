import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import compression from "compression";
import cron from "node-cron";
import { ENV_FILE, ENV_FOUND, ENV_NOTE, missing } from "./env.js";
import { dbOk, sqlConfigured } from "./db.js";
import * as repo from "./repo.js";
import { SYNCS } from "./sync.js";
import { logos, uploadLogos } from "./logos.js";
import { refreshFromSap, scheduleZalr, syncZalr, zalrEnabled, zalrLive, zalrMinutes, zalrState } from "./connectors/zalr-live.js";
import { scheduleTickets, state as ticketFeed, syncMinutes, syncTickets, ticketsConfigured, ticketSource } from "./connectors/tickets.js";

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
// ok = API up · store = where tab data is saved ("sql" or "file" on the server) · db = SQL reachable
app.get("/api/health", wrap(async (_req, res) => {
  const store = repo.storeKind();
  const db = store === "sql" ? await dbOk() : false;
  res.json({ ok: true, store: store === "sql" && !db ? "sql-down" : store, db, tickets: ticketsConfigured() || ticketFeed.tickets.length > 0, time: new Date().toISOString() });
}));

/* ── tickets: live from IT Manager (ServiceDesk Plus) ───────────────────── */
const ticketsLive = () => ticketsConfigured() || ticketFeed.tickets.length > 0;
app.get("/api/tickets/status", (_req, res) => res.json({
  source: ticketSource(), configured: ticketsConfigured(), everyMinutes: syncMinutes(), count: ticketFeed.tickets.length, total: ticketFeed.total,
  syncing: ticketFeed.progress, lastOk: ticketFeed.lastOk, lastFull: ticketFeed.lastFull, lastRun: ticketFeed.lastRun, error: ticketFeed.error, helpdesk: ticketFeed.helpdesk,
}));
app.post("/api/sync/tickets", guard, wrap(async (req, res) => res.json(await syncTickets({ full: req.query.full === "1" ? true : undefined }))));

/* ── IT budget: live from SAP ZALR via the VendorGlobe API ─────────────── */
app.get("/api/zalr/status", (_req, res) => {
  const { lines, txns, vendors, vendorPos, ...st } = zalrState;
  res.json({ ...st, enabled: zalrEnabled(), live: zalrLive(), everyMinutes: zalrMinutes(), count: lines.length, txns: txns.length, vendors: vendors.length, vendorPos: vendorPos.length });
});
app.post("/api/sync/zalr-live", guard, wrap(async (req, res) => res.json(await syncZalr({ force: true }))));
app.post("/api/zalr/sap-refresh", guard, wrap(async (_req, res) => res.json(await refreshFromSap())));
const FEED = { budget: () => zalrState.lines, budget_txn: () => zalrState.txns, vendors: () => zalrState.vendors, vendor_pos: () => zalrState.vendorPos };

// Starting data shipped in the repo: saved into the store the first time a module is read empty.
const SEEDS = { applications: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/src/data/applications.json") };
app.get("/api/data/:module", mod, wrap(async (req, res) => {
  if (req.params.module === "tickets" && ticketsLive()) return res.json(ticketFeed.tickets);
  if (FEED[req.params.module] && zalrLive()) return res.json(FEED[req.params.module]());
  let rows = await repo.list(req.params.module);
  const seed = SEEDS[req.params.module];
  if (!rows.length && seed && fs.existsSync(seed)) {
    const data = JSON.parse(fs.readFileSync(seed, "utf8"));
    await repo.bulk(req.params.module, data, { mode: "replace", source: "seed", user: "system" });
    rows = await repo.list(req.params.module);
  }
  res.json(rows);
}));
// tickets come from the helpdesk: edit them there, not here
const readOnly = (req, res, next) => (req.params.module === "tickets" && ticketsLive() ? res.status(409).json({ error: "Tickets come from ServiceDesk Plus via IT Manager and are read-only here." })
  : FEED[req.params.module] && zalrLive() ? res.status(409).json({ error: "The IT budget comes live from SAP (ZALR). Change it in SAP." }) : next());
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

app.post("/api/logos", guard, uploadLogos);
app.use("/api/logos", logos);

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
scheduleTickets();
scheduleZalr();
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
  console.log(`  Settings file:   ${ENV_FILE}${ENV_FOUND ? "" : "   ✖ NOT FOUND – copy .env.example to .env here"}`);
  if (ENV_NOTE) console.log(`                   (${ENV_NOTE})`);
  const sdpMissing = missing(["SDP_CLIENT_ID", "SDP_CLIENT_SECRET", "SDP_REFRESH_TOKEN"]);
  console.log(`  Tickets:         ${ticketsConfigured() ? `✔ ${ticketSource()}` : `✖ not connected – empty in the settings file: ${sdpMissing.join(", ")} (showing sample data)`}`);
  console.log(`  IT budget:       ${zalrEnabled() ? `SAP ZALR via ${process.env.ZALR_API || "http://127.0.0.1:5002"} (every ${zalrMinutes()} min)` : "manual (ZALR_LIVE=0)"}`);
  console.log(`  Data store:      ${sqlConfigured() ? `SQL Server ${process.env.SQL_SERVER} / ${process.env.SQL_DATABASE ?? "IT_SCORECARD"}` : "files on this server (backend/data/store) – set SQL_* to use SQL Server"}`);
  console.log("");
  if (sqlConfigured()) dbOk().then((ok) => console.log(ok ? "  SQL Server:      ✔ connected" : "  SQL Server:      ✖ can't log in – check SQL_* in the settings file"));
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n✖ Port ${port} is already used by another app.`);
    console.error(`  Set a free port in backend/.env, e.g.  PORT=${port + 1}   then run npm start again.\n`);
    process.exit(1);
  }
  throw e;
});
