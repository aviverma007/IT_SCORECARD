/* Record store over dbo.ScorecardRecords: one JSON document per row. */
import { pool, sql } from "./db.js";
import { SQL_SOURCES } from "./modules.config.js";

export const MODULES = new Set([
  "tickets", "projects", "compliance", "budget", "budget_txn", "renewals", "assets", "maintenance",
  "risks", "apps", "vendors", "vendor_pos", "meetings", "requirements",
]);

export async function list(module) {
  const p = await pool();
  const src = SQL_SOURCES[module];
  if (src) {
    // module mapped to an existing table / view: read it directly
    const r = await p.request().query(src.query);
    return r.recordset.map((row, i) => ({ id: String(row[src.idColumn] ?? i), ...src.map(row) }));
  }
  const r = await p.request().input("m", sql.NVarChar(64), module)
    .query("SELECT Data FROM dbo.ScorecardRecords WHERE Module = @m ORDER BY UpdatedAt DESC");
  return r.recordset.map((x) => JSON.parse(x.Data));
}

async function audit(tx, module, id, action, oldData, newData, user) {
  await new sql.Request(tx).input("m", module).input("i", id).input("a", action).input("o", oldData).input("n", newData).input("u", user)
    .query("INSERT dbo.ScorecardAudit (Module, Id, Action, OldData, NewData, ChangedBy) VALUES (@m, @i, @a, @o, @n, @u)");
}

async function merge(tx, module, row, source, user) {
  const data = JSON.stringify(row);
  const prev = await new sql.Request(tx).input("m", module).input("i", String(row.id))
    .query("SELECT Data FROM dbo.ScorecardRecords WITH (UPDLOCK, HOLDLOCK) WHERE Module = @m AND Id = @i");
  const old = prev.recordset[0]?.Data ?? null;
  await new sql.Request(tx).input("m", module).input("i", String(row.id)).input("d", sql.NVarChar(sql.MAX), data).input("s", source).input("u", user).query(`
    MERGE dbo.ScorecardRecords AS t
    USING (SELECT @m AS Module, @i AS Id) AS s ON t.Module = s.Module AND t.Id = s.Id
    WHEN MATCHED THEN UPDATE SET Data = @d, Source = @s, UpdatedAt = SYSDATETIME(), UpdatedBy = @u
    WHEN NOT MATCHED THEN INSERT (Module, Id, Data, Source, UpdatedBy) VALUES (@m, @i, @d, @s, @u);`);
  return old;
}

export async function upsert(module, row, { source = "manual", user = null } = {}) {
  const p = await pool();
  const tx = new sql.Transaction(p);
  await tx.begin();
  try {
    const old = await merge(tx, module, row, source, user);
    await audit(tx, module, String(row.id), "upsert", old, JSON.stringify(row), user);
    await tx.commit();
    return row;
  } catch (e) { await tx.rollback(); throw e; }
}

export async function remove(module, id, { user = null } = {}) {
  const p = await pool();
  const tx = new sql.Transaction(p);
  await tx.begin();
  try {
    const prev = await new sql.Request(tx).input("m", module).input("i", id).query("SELECT Data FROM dbo.ScorecardRecords WHERE Module = @m AND Id = @i");
    await new sql.Request(tx).input("m", module).input("i", id).query("DELETE dbo.ScorecardRecords WHERE Module = @m AND Id = @i");
    await audit(tx, module, id, "delete", prev.recordset[0]?.Data ?? null, null, user);
    await tx.commit();
  } catch (e) { await tx.rollback(); throw e; }
}

/** Excel import or API sync. "replace" swaps the module's records (or only those from `source` when keepOthers is set). */
export async function bulk(module, rows, { mode = "append", source = "excel", user = null, keepOthers = false } = {}) {
  const p = await pool();
  const tx = new sql.Transaction(p);
  await tx.begin();
  try {
    if (mode === "replace") {
      const r = new sql.Request(tx).input("m", module);
      if (keepOthers) r.input("s", source);
      await r.query(`DELETE dbo.ScorecardRecords WHERE Module = @m${keepOthers ? " AND Source = @s" : ""}`);
    }
    for (const row of rows) await merge(tx, module, row, source, user);
    await audit(tx, module, "*", "bulk", null, JSON.stringify({ count: rows.length, mode, source }), user);
    await tx.commit();
    return rows.length;
  } catch (e) { await tx.rollback(); throw e; }
}

export async function logSync(source, fn) {
  const p = await pool();
  const r = await p.request().input("s", source).query("INSERT dbo.SyncLog (Source) OUTPUT inserted.SyncId VALUES (@s)");
  const id = r.recordset[0].SyncId;
  try {
    const count = await fn();
    await p.request().input("id", id).input("n", count).query("UPDATE dbo.SyncLog SET FinishedAt = SYSDATETIME(), Records = @n, Status = 'ok' WHERE SyncId = @id");
    return count;
  } catch (e) {
    await p.request().input("id", id).input("msg", String(e?.message ?? e)).query("UPDATE dbo.SyncLog SET FinishedAt = SYSDATETIME(), Status = 'error', Message = @msg WHERE SyncId = @id");
    throw e;
  }
}
