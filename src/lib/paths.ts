import fs from "node:fs";
import path from "node:path";

/** Project root. Under `next dev`/`next start` this is the repo root; scripts run from there too. */
export const ROOT = process.cwd();

/** Everything user-generated lives here and is gitignored. */
export const DATA_DIR =
  process.env.LINKEDIN_AUTOMATION_DATA_DIR || path.join(ROOT, "data");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const CAROUSELS_DIR = path.join(DATA_DIR, "carousels");
export const LOGS_DIR = path.join(DATA_DIR, "logs");
export const DB_PATH = path.join(DATA_DIR, "app.db");

export function ensureDirs(): void {
  for (const dir of [DATA_DIR, UPLOADS_DIR, CAROUSELS_DIR, LOGS_DIR]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

/** Where the OpenCode SQLite database lives. */
export function opencodeDbPath(): string {
  if (process.env.OPENCODE_DB) return process.env.OPENCODE_DB;
  const home = process.env.HOME || "";
  return path.join(home, ".local", "share", "opencode", "opencode.db");
}
