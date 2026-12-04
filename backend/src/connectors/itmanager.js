/* Optional: IT Manager's ticket list (it also syncs ServiceDesk Plus). Used for its application tags,
   or as the whole ticket source when SDP_* keys are not set.
     IT_MANAGER_URL=http://localhost:4000   IT_MANAGER_USER=scorecard (Editor or Admin)   IT_MANAGER_PASSWORD=… */
const env = (k, d = "") => (process.env[k] ?? d).trim();
export const itManagerConfigured = () => !!(env("IT_MANAGER_URL") && env("IT_MANAGER_USER") && env("IT_MANAGER_PASSWORD"));

let token = "";
async function rpc(method, body = {}, retry = true) {
  if (!token && method !== "login") token = (await rpc("login", { username: env("IT_MANAGER_USER"), password: env("IT_MANAGER_PASSWORD") }, false)).token;
  const r = await fetch(`${env("IT_MANAGER_URL").replace(/\/+$/, "")}/api/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token && method !== "login" ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (r.status === 401 && retry && method !== "login") { token = ""; return rpc(method, body, false); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`IT Manager ${method}: ${j?.error ?? `HTTP ${r.status}`}`);
  return j;
}

/** IT Manager ticket rows (same shape as ServiceDesk tickets, plus appName) and its own sync info. */
export async function fetchItManager() {
  const [rows, status] = await Promise.all([rpc("tickets.list"), rpc("tickets.status").catch(() => null)]);
  return { rows, helpdesk: status?.sync ?? null };
}
