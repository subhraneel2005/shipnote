import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

import { DB_PATH, ensureDirs } from "@/lib/paths";

type Param = string | number | bigint | null | Uint8Array;

function norm(params: unknown[]): Param[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    return p as Param;
  });
}

const globalForDb = globalThis as unknown as { __linkedinAutomationDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (globalForDb.__linkedinAutomationDb) return globalForDb.__linkedinAutomationDb;

  ensureDirs();
  const db = new DatabaseSync(DB_PATH);
  try {
    fs.chmodSync(DB_PATH, 0o600);
  } catch {
    // best effort; the data directory is already 0700
  }
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  globalForDb.__linkedinAutomationDb = db;
  return db;
}

export function all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  return getDb()
    .prepare(sql)
    .all(...(norm(params) as never[])) as T[];
}

export function get<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): T | undefined {
  return getDb()
    .prepare(sql)
    .get(...(norm(params) as never[])) as T | undefined;
}

export function run(sql: string, ...params: unknown[]) {
  return getDb()
    .prepare(sql)
    .run(...(norm(params) as never[]));
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS linkedin_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      access_token TEXT,
      refresh_token TEXT,
      expires_at INTEGER,
      scope TEXT,
      member_urn TEXT,
      member_name TEXT,
      member_picture TEXT,
      member_headline TEXT,
      connected_at INTEGER,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS oauth_states (
      state TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      commentary TEXT NOT NULL DEFAULT '',
      hashtags TEXT,
      first_comment TEXT,
      angle TEXT,
      reasoning TEXT,
      media_kind TEXT NOT NULL DEFAULT 'none',
      media_path TEXT,
      media_alt TEXT,
      media_title TEXT,
      carousel_json TEXT,
      carousel_theme TEXT DEFAULT 'desk',
      carousel_pages INTEGER DEFAULT 8,
      post_length TEXT DEFAULT 'medium',
      source_sessions TEXT,
      source_repos TEXT,
      commits_json TEXT,
      context_text TEXT,
      instructions TEXT,
      model TEXT,
      linkedin_urn TEXT,
      linkedin_url TEXT,
      published_at INTEGER,
      error TEXT,
      warnings TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_drafts_status ON drafts(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS post_history (
      id TEXT PRIMARY KEY,
      urn TEXT,
      commentary TEXT,
      kind TEXT,
      url TEXT,
      published_at INTEGER,
      raw_json TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_history_published ON post_history(published_at DESC);

    CREATE TABLE IF NOT EXISTS session_selection (
      session_id TEXT PRIMARY KEY,
      title TEXT,
      directory TEXT,
      selected_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS repo_map (
      path TEXT PRIMARY KEY,
      name TEXT,
      remote TEXT,
      owner TEXT,
      repo TEXT,
      default_branch TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      kind TEXT,
      started_at INTEGER,
      finished_at INTEGER,
      status TEXT,
      log TEXT
    );
  `);

  ensureColumn(db, "drafts", "carousel_theme", "TEXT DEFAULT 'desk'");
  ensureColumn(db, "drafts", "carousel_pages", "INTEGER DEFAULT 8");
  ensureColumn(db, "drafts", "post_length", "TEXT DEFAULT 'medium'");
}

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const columns = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
