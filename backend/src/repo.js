/* Picks the record store: SQL Server when SQL_SERVER and SQL_USER are set, otherwise files on the server. */
import { sqlConfigured } from "./db.js";
import * as sqlStore from "./repo-sql.js";
import * as fileStore from "./repo-file.js";

export const MODULES = new Set([
  "tickets", "projects", "compliance", "budget", "budget_txn", "renewals", "assets", "maintenance",
  "risks", "apps", "applications", "app_users", "vendors", "vendor_pos", "meetings", "requirements", "team",
]);
export const storeKind = () => (sqlConfigured() ? "sql" : "file");
const s = () => (sqlConfigured() ? sqlStore : fileStore);
export const list = (...a) => s().list(...a);
export const upsert = (...a) => s().upsert(...a);
export const remove = (...a) => s().remove(...a);
export const bulk = (...a) => s().bulk(...a);
export const logSync = (...a) => s().logSync(...a);
