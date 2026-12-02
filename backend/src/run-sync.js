import "dotenv/config";
import { SYNCS } from "./sync.js";
for (const name of process.argv.slice(2)) {
  if (!SYNCS[name]) { console.error(`Unknown sync ${name}. Use: ${Object.keys(SYNCS).join(", ")}`); process.exit(1); }
  console.log(`${name}: ${await SYNCS[name]()} records`);
}
process.exit(0);
