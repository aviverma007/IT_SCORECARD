/* Starts the API (:4100) and the Vite dev server (:5180) together. Works on Windows, macOS and Linux. */
import { spawn } from "node:child_process";
const run = (name, dir, color) => {
  const p = spawn("npm", ["run", "dev"], { cwd: dir, shell: true, env: process.env });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const out = (d) => process.stdout.write(d.toString().split("\n").filter(Boolean).map((l) => tag + l).join("\n") + "\n");
  p.stdout.on("data", out); p.stderr.on("data", out);
  p.on("exit", (c) => { console.log(`${tag}stopped (${c})`); process.exit(c ?? 0); });
  return p;
};
const procs = [run("api", "backend", 36), run("web", "frontend", 32)];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
import os from "node:os";
const lan = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => `http://${n.address}:5180`);
console.log(`\nOpen http://localhost:5180${lan.length ? `   ·   other devices: ${lan.join("  ")}` : ""}\n`);
