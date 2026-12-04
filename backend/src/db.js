import sql from "mssql";
import "./env.js";

const config = {
  server: process.env.SQL_SERVER ?? "localhost",
  port: Number(process.env.SQL_PORT ?? 1433),
  database: process.env.SQL_DATABASE ?? "IT_SCORECARD",
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  options: { encrypt: process.env.SQL_ENCRYPT === "true", trustServerCertificate: process.env.SQL_TRUST_CERT !== "false" },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 8000,
};

/** SQL is optional: with no SQL_USER set the app runs without it (tickets still work). */
export const sqlConfigured = () => !!(process.env.SQL_SERVER && process.env.SQL_USER);

let poolPromise = null;
let lastFail = 0;
export function pool() {
  if (!sqlConfigured()) return Promise.reject(new Error("SQL Server not configured (SQL_SERVER / SQL_USER in backend/.env)"));
  if (!poolPromise) {
    const p = new sql.ConnectionPool(config);
    p.on("error", (e) => console.error(`[sql] ${e.message}`));
    poolPromise = p.connect().catch((e) => { poolPromise = null; lastFail = Date.now(); throw e; });
  }
  return poolPromise;
}
let okCache = { at: 0, ok: false };
export async function dbOk() {
  if (!sqlConfigured()) return false;
  if (Date.now() - okCache.at < 30_000) return okCache.ok; // don't hammer a down server
  try { const p = await pool(); await p.request().query("SELECT 1 AS ok"); okCache = { at: Date.now(), ok: true }; }
  catch { okCache = { at: Date.now(), ok: false }; }
  return okCache.ok;
}
export const sqlLastFail = () => lastFail;
export { sql };
