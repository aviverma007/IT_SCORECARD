/* Fails fast with a clear message instead of a cryptic Vite/TypeScript error. */
import fs from "node:fs";
const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 20 || (maj === 20 && min < 19) || (maj === 22 && min < 12)) {
  console.error(`\n✖ Node ${process.versions.node} is too old. Install Node 22 LTS from https://nodejs.org and reopen the terminal.\n`);
  process.exit(1);
}
const needs = ["frontend", "backend"].filter((d) => !fs.existsSync(`${d}/node_modules`));
if (needs.length && !process.argv.includes("--no-modules-check") && process.env.npm_lifecycle_event !== "setup") {
  console.error(`\n✖ Dependencies missing in: ${needs.join(", ")}. Run:  npm run setup\n`);
  process.exit(1);
}
