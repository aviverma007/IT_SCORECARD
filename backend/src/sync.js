import * as repo from "./repo.js";
import { fetchTickets } from "./connectors/zoho.js";
import { fetchBudget, fetchVendors } from "./connectors/zalr.js";
import { fetchAssets } from "./connectors/snipeit.js";

/** Each sync replaces only the rows that came from that source, so manual rows survive. */
export const SYNCS = {
  zoho: () => repo.logSync("zoho", async () => repo.bulk("tickets", await fetchTickets(), { mode: "replace", source: "zoho", keepOthers: true })),
  "zalr-budget": () => repo.logSync("zalr-budget", async () => {
    const { lines, txns } = await fetchBudget();
    // budgets are planned manually: keep the stored budget amount when SAP doesn't send one
    const current = new Map((await repo.list("budget")).map((b) => [b.glCode, b]));
    const merged = lines.map((l) => ({ ...l, budget: l.budget || current.get(l.glCode)?.budget || 0, owner: l.owner || current.get(l.glCode)?.owner || "" }));
    await repo.bulk("budget_txn", txns, { mode: "replace", source: "zalr" });
    return repo.bulk("budget", merged, { mode: "replace", source: "zalr", keepOthers: true });
  }),
  "zalr-vendors": () => repo.logSync("zalr-vendors", async () => {
    const { vendors, pos } = await fetchVendors();
    await repo.bulk("vendors", vendors, { mode: "replace", source: "zalr" });
    return repo.bulk("vendor_pos", pos, { mode: "replace", source: "zalr" });
  }),
  assets: () => repo.logSync("snipeit", async () => repo.bulk("assets", await fetchAssets(), { mode: "replace", source: "snipeit", keepOthers: true })),
};
