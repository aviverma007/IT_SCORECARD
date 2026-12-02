import sql from "mssql";
import "dotenv/config";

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

let poolPromise = null;
export function pool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config).connect().catch((e) => { poolPromise = null; throw e; });
  }
  return poolPromise;
}
export async function dbOk() {
  try { const p = await pool(); await p.request().query("SELECT 1 AS ok"); return true; } catch { return false; }
}
export { sql };
