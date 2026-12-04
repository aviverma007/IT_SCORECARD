/* Load backend/.env by its own path, so it works no matter which folder npm is started from.
   Also reads files saved as UTF-16 (PowerShell's default) or with a BOM, and strips stray quotes. */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

export const ENV_FILE = path.resolve(import.meta.dirname, "../.env");
export const ENV_FOUND = fs.existsSync(ENV_FILE);
export let ENV_NOTE = "";

if (ENV_FOUND) {
  const buf = fs.readFileSync(ENV_FILE);
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) { text = buf.subarray(2).toString("utf16le"); ENV_NOTE = "saved as UTF-16 (read anyway)"; }
  else if (buf[0] === 0xfe && buf[1] === 0xff) { text = Buffer.from(buf.subarray(2)).swap16().toString("utf16le"); ENV_NOTE = "saved as UTF-16 BE (read anyway)"; }
  else if (buf.length > 3 && buf[1] === 0 && buf[3] === 0) { text = buf.toString("utf16le"); ENV_NOTE = "saved as UTF-16 (read anyway)"; }
  else text = buf.toString("utf8").replace(/^﻿/, "");
  const parsed = dotenv.parse(text);
  for (const [k, v] of Object.entries(parsed)) if (process.env[k] === undefined) process.env[k] = v.trim();
}

/** Names of required keys that are missing or empty, for the startup report. */
export const missing = (keys) => keys.filter((k) => !(process.env[k] ?? "").trim());
