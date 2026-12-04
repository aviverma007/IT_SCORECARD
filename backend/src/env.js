/* Load backend/.env by its own path, so it works no matter which folder npm is started from. */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

export const ENV_FILE = path.resolve(import.meta.dirname, "../.env");
export const ENV_FOUND = fs.existsSync(ENV_FILE);
dotenv.config({ path: ENV_FILE, quiet: true });
