import { execFile } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";

import { all, run } from "@/lib/db";
import { opencodeDbPath, ROOT } from "@/lib/paths";
import type { RepoInfo, SessionInfo } from "@/lib/types";
import { childEnv, home, resolveBinary, truncate } from "@/lib/util";

const execFileAsync = promisify(execFile);

export function opencodeBin(): string {
  return resolveBinary(
    "OPENCODE_BIN",
    [
      "/opt/homebrew/bin/opencode",
      "/usr/local/bin/opencode",
      home(".bun", "bin", "opencode")
    ],
    "opencode"
  );
}

interface RawSessionRow {
  id: string;
  title: string;
  directory: string;
  project_id: string;
  time_created: number;
  time_updated: number;
  cost: number;
  tokens_input: number;
  tokens_output: number;
  worktree: string | null;
}

function openReadonly(): DatabaseSync {
  const path = opencodeDbPath();
  try {
    return new DatabaseSync(path, { readOnly: true } as never);
  } catch {
    return new DatabaseSync(path);
  }
}

function isAppSession(directory: string | null | undefined): boolean {
  if (!directory) return false;
  return directory === ROOT || directory.startsWith(`${ROOT}/`);
}

function isNoiseSession(directory: string | null | undefined): boolean {
  if (!directory) return true;
  const homeDir = process.env.HOME || "";
  if (directory === "/" || directory === "/tmp" || directory === homeDir) return true;
  if (directory.startsWith("/tmp/")) return true;
  if (directory.startsWith("/private/")) return true;
  if (directory.startsWith("/var/")) return true;
  return false;
}

const SESSIONS_SQL = `
  SELECT id, title, directory, project_id, time_created, time_updated,
         cost, tokens_input, tokens_output, worktree
  FROM (
    SELECT s.id AS id,
           COALESCE(NULLIF(s.title, ''), s.slug, 'Untitled') AS title,
           s.directory AS directory,
           s.project_id AS project_id,
           s.time_created AS time_created,
           s.time_updated AS time_updated,
           s.cost AS cost,
           s.tokens_input AS tokens_input,
           s.tokens_output AS tokens_output,
           p.worktree AS worktree
    FROM session_v2 s
    LEFT JOIN project p ON p.id = s.project_id
    WHERE COALESCE(s.time_archived, 0) = 0

    UNION ALL

    SELECT s.id, s.title, s.directory, s.project_id, s.time_created, s.time_updated,
           s.cost, s.tokens_input, s.tokens_output, p.worktree
    FROM session s
    LEFT JOIN project p ON p.id = s.project_id
    WHERE COALESCE(s.time_archived, 0) = 0
      AND NOT EXISTS (SELECT 1 FROM session_v2 v WHERE v.id = s.id)
  )
  ORDER BY time_updated DESC
  LIMIT ?
`;

const SESSIONS_FALLBACK_SQL = `
  SELECT s.id, s.title, s.directory, s.project_id, s.time_created, s.time_updated,
         s.cost, s.tokens_input, s.tokens_output, p.worktree
  FROM session s
  LEFT JOIN project p ON p.id = s.project_id
  WHERE COALESCE(s.time_archived, 0) = 0
  ORDER BY s.time_updated DESC
  LIMIT ?
`;

export function listSessions(options: {
  limit?: number;
  search?: string;
  since?: number;
} = {}): SessionInfo[] {
  const limit = options.limit ?? 300;
  const db = openReadonly();
  let rows: RawSessionRow[] = [];
  try {
    try {
      rows = db.prepare(SESSIONS_SQL).all(limit) as unknown as RawSessionRow[];
    } catch {
      rows = db
        .prepare(SESSIONS_FALLBACK_SQL)
        .all(limit) as unknown as RawSessionRow[];
    }
  } finally {
    db.close();
  }

  const selected = new Set(
    all<{ session_id: string }>("SELECT session_id FROM session_selection").map(
      (row) => row.session_id
    )
  );

  const search = options.search?.trim().toLowerCase();
  return rows
    .filter((row) => !isAppSession(row.directory))
    .filter((row) => !isNoiseSession(row.directory))
    .filter((row) => (options.since ? row.time_updated >= options.since : true))
    .filter((row) => {
      if (!search) return true;
      return (
        row.title.toLowerCase().includes(search) ||
        row.directory.toLowerCase().includes(search)
      );
    })
    .map((row) => ({
      id: row.id,
      title: row.title,
      directory: row.directory,
      projectId: row.project_id,
      worktree: row.worktree || row.directory,
      timeCreated: row.time_created,
      timeUpdated: row.time_updated,
      cost: row.cost || 0,
      tokensInput: row.tokens_input || 0,
      tokensOutput: row.tokens_output || 0,
      repo: null,
      selected: selected.has(row.id)
    }));
}

// ---------------------------------------------------------------------------
// Transcript reading
// ---------------------------------------------------------------------------

export interface TranscriptOptions {
  sinceMs?: number;
  maxChars?: number;
  maxMessageChars?: number;
}

export interface Transcript {
  text: string;
  messageCount: number;
  includedMessages: number;
  firstAt: number | null;
  lastAt: number | null;
  filesTouched: string[];
  usedFallback: boolean;
}

interface TranscriptEntry {
  role: string;
  time: number;
  text: string;
  tools: string[];
  files: string[];
}

interface SessionMessageRow {
  type: string;
  time_created: number;
  data: string;
}

interface PartRow {
  message_id: string;
  time_created: number;
  part_data: string;
  message_data: string;
}

function safeParse(value: string): Record<string, unknown> | null {
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function toolSummary(
  name: string | undefined,
  input: Record<string, unknown> | undefined
): { hint: string; file: string | null } {
  const data = input || {};
  const filePath =
    (data.filePath as string) ||
    (data.path as string) ||
    (data.file_path as string) ||
    "";
  const command = (data.command as string) || "";
  const pattern = (data.pattern as string) || "";
  const bits = [name, filePath, command, pattern].filter(Boolean);
  return {
    hint: bits.join(" · "),
    file: filePath && !filePath.includes("node_modules") ? filePath : null
  };
}

function assemble(
  entries: TranscriptEntry[],
  totalMessages: number,
  options: TranscriptOptions,
  usedFallback: boolean
): Transcript {
  const maxChars = options.maxChars ?? 12_000;
  const maxMessageChars = options.maxMessageChars ?? 1_800;
  const ordered = [...entries].sort((a, b) => a.time - b.time);
  const blocks: string[] = [];
  let total = 0;
  let included = 0;
  const files = new Set<string>();

  const times = ordered.map((entry) => entry.time).filter(Boolean);
  const firstAt = times.length ? Math.min(...times) : null;
  const lastAt = times.length ? Math.max(...times) : null;

  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const entry = ordered[i];
    const text = entry.text.trim();
    if (!text && entry.tools.length === 0) continue;

    const tools = entry.tools.length
      ? `\n[tools: ${truncate([...new Set(entry.tools)].join(" | "), 500)}]`
      : "";
    const body = truncate(text, maxMessageChars);
    const block = `--- ${entry.role} ---\n${body}${tools}`;

    if (total + block.length > maxChars && included > 0) break;
    blocks.unshift(block);
    total += block.length;
    included += 1;
    for (const file of entry.files) files.add(file);
  }

  return {
    text: blocks.join("\n\n"),
    messageCount: totalMessages,
    includedMessages: included,
    firstAt,
    lastAt,
    filesTouched: [...files].slice(0, 40),
    usedFallback
  };
}

function readV2Transcript(
  db: DatabaseSync,
  sessionId: string,
  options: TranscriptOptions
): Transcript | null {
  const totalRow = db
    .prepare("SELECT COUNT(*) AS c FROM session_message WHERE session_id = ?")
    .get(sessionId) as { c: number } | undefined;
  const total = totalRow?.c || 0;
  if (!total) return null;

  const sinceMs = options.sinceMs ?? 0;
  let rows: SessionMessageRow[] = [];
  let usedFallback = false;

  try {
    rows = db
      .prepare(
        `SELECT type, time_created, data FROM session_message
         WHERE session_id = ? AND time_created >= ?
         ORDER BY time_created DESC LIMIT 400`
      )
      .all(sessionId, sinceMs) as unknown as SessionMessageRow[];
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    rows = db
      .prepare(
        `SELECT type, time_created, data FROM session_message
         WHERE session_id = ?
         ORDER BY time_created DESC LIMIT 140`
      )
      .all(sessionId) as unknown as SessionMessageRow[];
    usedFallback = rows.length > 0;
  }

  const entries: TranscriptEntry[] = [];
  for (const row of rows) {
    const data = safeParse(row.data);
    if (!data) continue;

    if (row.type === "user") {
      const metadata = (data.metadata || {}) as Record<string, unknown>;
      const text = String(data.text || metadata.displayText || "");
      entries.push({
        role: "USER",
        time: row.time_created,
        text,
        tools: [],
        files: []
      });
      continue;
    }

    if (row.type === "assistant") {
      const content = Array.isArray(data.content)
        ? (data.content as Array<Record<string, unknown>>)
        : [];
      const texts: string[] = [];
      const tools: string[] = [];
      const files: string[] = [];

      for (const part of content) {
        if (part.type === "text" && part.text) {
          texts.push(String(part.text));
        } else if (part.type === "tool") {
          const state = (part.state || {}) as Record<string, unknown>;
          const summary = toolSummary(
            (part.name as string) || (part.tool as string),
            (state.input || {}) as Record<string, unknown>
          );
          if (summary.hint) tools.push(summary.hint);
          if (summary.file) files.push(summary.file);
        }
      }

      if (texts.length || tools.length) {
        entries.push({
          role: "ASSISTANT",
          time: row.time_created,
          text: texts.join("\n"),
          tools,
          files
        });
      }
      continue;
    }

    if (row.type === "shell") {
      const text = String(data.command || data.text || "");
      if (text) {
        entries.push({
          role: "SHELL",
          time: row.time_created,
          text,
          tools: [],
          files: []
        });
      }
    }
  }

  return assemble(entries, total, options, usedFallback);
}

function readV1Transcript(
  db: DatabaseSync,
  sessionId: string,
  options: TranscriptOptions
): Transcript | null {
  const totalRow = db
    .prepare("SELECT COUNT(*) AS c FROM message WHERE session_id = ?")
    .get(sessionId) as { c: number } | undefined;
  const total = totalRow?.c || 0;
  if (!total) return null;

  const sinceMs = options.sinceMs ?? 0;
  let rows: PartRow[] = [];
  let usedFallback = false;

  try {
    rows = db
      .prepare(
        `SELECT p.message_id, p.time_created, p.data AS part_data, m.data AS message_data
         FROM part p JOIN message m ON m.id = p.message_id
         WHERE p.session_id = ? AND p.time_created >= ?
         ORDER BY p.time_created DESC LIMIT 800`
      )
      .all(sessionId, sinceMs) as unknown as PartRow[];
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    rows = db
      .prepare(
        `SELECT p.message_id, p.time_created, p.data AS part_data, m.data AS message_data
         FROM part p JOIN message m ON m.id = p.message_id
         WHERE p.session_id = ?
         ORDER BY p.time_created DESC LIMIT 400`
      )
      .all(sessionId) as unknown as PartRow[];
    usedFallback = rows.length > 0;
  }

  const byMessage = new Map<string, TranscriptEntry>();
  for (const row of rows) {
    const part = safeParse(row.part_data);
    const message = safeParse(row.message_data);
    if (!part) continue;
    const role = message?.role === "user" ? "USER" : "ASSISTANT";
    const entry =
      byMessage.get(row.message_id) ||
      ({ role, time: row.time_created, text: "", tools: [], files: [] } as TranscriptEntry);

    if (part.type === "text" && part.text) {
      entry.text = entry.text ? `${entry.text}\n${part.text}` : String(part.text);
    } else if (part.type === "tool") {
      const state = (part.state || {}) as Record<string, unknown>;
      const summary = toolSummary(
        (part.tool as string) || (part.name as string),
        (state.input || {}) as Record<string, unknown>
      );
      if (summary.hint) entry.tools.push(summary.hint);
      if (summary.file) entry.files.push(summary.file);
    } else if (part.type === "file" && part.filename) {
      entry.files.push(String(part.filename));
    }

    byMessage.set(row.message_id, entry);
  }

  return assemble([...byMessage.values()], total, options, usedFallback);
}

/** Read a session transcript directly from the local OpenCode database. */
export function readSessionTranscript(
  sessionId: string,
  options: TranscriptOptions = {}
): Transcript {
  const db = openReadonly();
  try {
    return (
      readV2Transcript(db, sessionId, options) ||
      readV1Transcript(db, sessionId, options) || {
        text: "",
        messageCount: 0,
        includedMessages: 0,
        firstAt: null,
        lastAt: null,
        filesTouched: [],
        usedFallback: false
      }
    );
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

export function setSessionSelection(
  sessions: Array<{ id: string; title: string; directory: string }>
): void {
  run("DELETE FROM session_selection");
  const now = Date.now();
  for (const session of sessions) {
    run(
      "INSERT INTO session_selection(session_id, title, directory, selected_at) VALUES(?, ?, ?, ?)",
      session.id,
      session.title,
      session.directory,
      now
    );
  }
}

export function getSessionSelection(): Array<{
  id: string;
  title: string;
  directory: string;
  selectedAt: number;
}> {
  return all<{
    session_id: string;
    title: string;
    directory: string;
    selected_at: number;
  }>("SELECT * FROM session_selection ORDER BY selected_at DESC").map((row) => ({
    id: row.session_id,
    title: row.title,
    directory: row.directory,
    selectedAt: row.selected_at
  }));
}

export function resolveRepoForSession(
  session: { directory: string; worktree?: string }
): RepoInfo | null {
  void session;
  return null;
}

export async function opencodeAvailable(): Promise<boolean> {
  try {
    await execFileAsync(opencodeBin(), ["--version"], {
      cwd: ROOT,
      env: childEnv(),
      timeout: 20_000
    });
    return true;
  } catch {
    return false;
  }
}
