import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** API port: PORT from backend/.env, else 4100 (4000 is left free for IT Manager). */
const apiPort = (() => {
  try { return fs.readFileSync(path.resolve(import.meta.dirname, "../backend/.env"), "utf8").match(/^PORT=(\d+)/m)?.[1] ?? "4100"; } catch { return "4100"; }
})();

// Production builds are one self-contained index.html: it can be served by the API,
// IIS, any static host, or even opened by double-click (it then runs on sample data).
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), ...(command === "build" ? [viteSingleFile()] : [])],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: { port: 5180, host: true, proxy: { "/api": `http://localhost:${apiPort}` } },
}));
