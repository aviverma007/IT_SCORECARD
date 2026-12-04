/* npm start: build the screens if they're missing or older than the source, then start the server. */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const dist = "frontend/dist/index.html";
const newest = (dir) => {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return t;
};
const stale = !fs.existsSync(dist) || newest("frontend/src") > fs.statSync(dist).mtimeMs;
if (stale) {
  console.log("Building the screens (first start or code changed)…");
  execSync("npm run build --prefix frontend", { stdio: "inherit" });
}
execSync("npm start --prefix backend", { stdio: "inherit" });
