import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Production builds are one self-contained index.html: it can be served by the API,
// IIS, any static host, or even opened by double-click (it then runs on sample data).
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), ...(command === "build" ? [viteSingleFile()] : [])],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { port: 5173, host: true, proxy: { "/api": "http://localhost:4000" } },
}));
