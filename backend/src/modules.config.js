/**
 * Point a tab at an EXISTING SQL Server table or view instead of the JSON store.
 * The tab then becomes read-only from SQL (edits in the UI are ignored for it).
 * `map` turns one SQL row into the shape the frontend expects (see frontend/src/data/*.ts).
 *
 * Example – application status from an existing table:
 *
 * apps: {
 *   query: "SELECT AppCode, AppName, Status, UptimePct, ActiveUsers FROM dbo.AppRegister",
 *   idColumn: "AppCode",
 *   map: (r) => ({ name: r.AppName, status: r.Status, uptime: r.UptimePct, users: r.ActiveUsers,
 *                  category: "In-house", owner: "", department: "", stack: "", environment: "Production",
 *                  version: "", lastRelease: "", openIssues: 0, url: "", notes: "" }),
 * },
 */
export const SQL_SOURCES = {};
