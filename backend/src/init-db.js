/* Runs db/schema.sql batch by batch (split on GO). Connects to master first so it can create the database. */
import fs from "node:fs";
import sql from "mssql";
import "dotenv/config";

const text = fs.readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const batches = text.split(/^\s*GO\s*$/im).map((b) => b.trim()).filter(Boolean);
const pool = await new sql.ConnectionPool({
  server: process.env.SQL_SERVER, port: Number(process.env.SQL_PORT ?? 1433), database: "master", user: process.env.SQL_USER, password: process.env.SQL_PASSWORD,
  options: { encrypt: process.env.SQL_ENCRYPT === "true", trustServerCertificate: process.env.SQL_TRUST_CERT !== "false" },
}).connect();
for (const b of batches) { await pool.request().batch(b); }
console.log(`Schema applied (${batches.length} batches).`);
await pool.close();
