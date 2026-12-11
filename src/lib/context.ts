import { all } from "@/lib/db";
import { getGhLogin, getRepoInfo, listCommits } from "@/lib/github";
import {
  getSessionSelection,
  listSessions,
  readSessionTranscript
} from "@/lib/opencode/sessions";
import type {
  CommitInfo,
  RepoSource,
  SessionInfo,
  SessionSource
} from "@/lib/types";
import { formatDateTime, redactSecrets, safeJsonParse } from "@/lib/util";

const DAY = 24 * 60 * 60 * 1000;

export function lastPublishedAt(): number | null {
  const row = all<{ published_at: number }>(
    "SELECT published_at FROM post_history ORDER BY published_at DESC LIMIT 1"
  )[0];
  return row?.published_at || null;
}

/** Commits/sessions to consider: since the last post, capped at 7 days. */
export function defaultSince(now = Date.now()): number {
  const last = lastPublishedAt();
  if (!last) return now - 3 * DAY;
  return Math.min(Math.max(last, now - 7 * DAY), now);
}

export interface SourceBundle {
  contextText: string;
  sessions: SessionSource[];
  sessionTranscripts: Record<string, string>;
  repos: RepoSource[];
  commits: CommitInfo[];
  window: { since: number; sinceIso: string };
  warnings: string[];
  hasContent: boolean;
}

export interface BuildSourcesOptions {
  sessionIds?: string[];
  sinceMs?: number;
  maxChars?: number;
  includeCommits?: boolean;
}

function isIgnoredRepoPath(dir: string): boolean {
  return (
    dir.startsWith("/opt/homebrew") ||
    dir.startsWith("/usr/local") ||
    dir.startsWith("/tmp") ||
    dir.includes("/.local/share/opencode") ||
    dir.includes("/node_modules/")
  );
}

function chooseSessions(
  allSessions: SessionInfo[],
  sessionIds: string[] | undefined,
  sinceMs: number
): SessionInfo[] {
  if (sessionIds && sessionIds.length > 0) {
    const byId = new Map(allSessions.map((session) => [session.id, session]));
    return sessionIds
      .map((id) => byId.get(id))
      .filter((session): session is SessionInfo => Boolean(session));
  }

  const selected = getSessionSelection();
  if (selected.length > 0) {
    const byId = new Map(allSessions.map((session) => [session.id, session]));
    return selected
      .map((session) => byId.get(session.id))
      .filter((session): session is SessionInfo => Boolean(session));
  }

  return allSessions
    .filter((session) => session.timeUpdated >= sinceMs)
    .slice(0, 5);
}

export async function buildSources(
  options: BuildSourcesOptions = {}
): Promise<SourceBundle> {
  const settings = (await import("@/lib/settings")).getSettings();
  const maxChars = options.maxChars ?? settings.maxContextChars;
  const sinceMs = options.sinceMs ?? defaultSince();
  const warnings: string[] = [];

  const allSessions = listSessions({ limit: 400 });
  const chosen = chooseSessions(allSessions, options.sessionIds, sinceMs);

  if (chosen.length === 0) {
    warnings.push(
      "No OpenCode sessions matched the window. Pick sessions manually on the Sessions page."
    );
  }

  const sessionBudget = Math.floor(maxChars * 0.7);
  const perSession = chosen.length
    ? Math.min(9_000, Math.max(2_500, Math.floor(sessionBudget / chosen.length)))
    : 0;

  const sessionSources: SessionSource[] = [];
  const transcripts: Record<string, string> = {};
  const sessionTextBlocks: string[] = [];
  let contentChars = 0;

  for (const session of chosen) {
    try {
      const transcript = readSessionTranscript(session.id, {
        sinceMs,
        maxChars: perSession
      });

      if (transcript.includedMessages === 0 || !transcript.text.trim()) {
        warnings.push(`Session "${session.title}" had no readable messages.`);
        continue;
      }

      if (transcript.usedFallback) {
        warnings.push(
          `Session "${session.title}" had no messages in the window; used a recent excerpt.`
        );
      }

      transcripts[session.id] = transcript.text;
      contentChars += transcript.text.length;
      sessionSources.push({
        id: session.id,
        title: session.title,
        directory: session.directory,
        worktree: session.worktree,
        messageCount: transcript.messageCount
      });

      sessionTextBlocks.push(
        [
          `### ${session.title}`,
          `session: ${session.id}`,
          `repo path: ${session.worktree || session.directory}`,
          `messages included: ${transcript.includedMessages}/${transcript.messageCount}`,
          transcript.filesTouched.length
            ? `files touched: ${transcript.filesTouched.slice(0, 12).join(", ")}`
            : "",
          "",
          transcript.text
        ]
          .filter(Boolean)
          .join("\n")
      );
    } catch (error) {
      warnings.push(
        `Could not read session "${session.title}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  const repos: RepoSource[] = [];
  const commits: CommitInfo[] = [];
  const commitTextBlocks: string[] = [];

  if (options.includeCommits !== false) {
    const dirs = new Map<string, string>();
    for (const session of chosen) {
      const dir = session.directory || session.worktree;
      if (dir && !isIgnoredRepoPath(dir)) dirs.set(dir, session.title);
    }

    const author = await getGhLogin();
    const perRepoLimit = 30;

    for (const [dir] of dirs) {
      try {
        const info = await getRepoInfo(dir);
        if (!info) continue;
        const isGitHub = Boolean(info.owner && info.repo);
        const repoSource: RepoSource = {
          path: info.path,
          name: info.name,
          owner: info.owner,
          repo: info.repo,
          commitCount: 0
        };

        const repoCommits = await listCommits({
          dir: info.path,
          repo: info,
          since: sinceMs,
          author,
          limit: perRepoLimit
        });

        repoSource.commitCount = repoCommits.length;
        repos.push(repoSource);

        if (repoCommits.length > 0) {
          commitTextBlocks.push(
            [
              `### ${isGitHub ? `${info.owner}/${info.repo}` : info.name}`,
              `path: ${info.path}`,
              isGitHub ? `github: https://github.com/${info.owner}/${info.repo}` : "",
              ...repoCommits.map(
                (commit) =>
                  `- ${commit.sha} — ${commit.message}${
                    commit.date ? ` (${commit.date.slice(0, 10)})` : ""
                  }`
              )
            ]
              .filter(Boolean)
              .join("\n")
          );
          commits.push(...repoCommits);
        }
      } catch (error) {
        warnings.push(
          `Could not read commits for ${dir}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  const header = [
    `DATE: ${formatDateTime(Date.now(), settings.timezone)}`,
    `WINDOW START: ${new Date(sinceMs).toISOString()}`,
    `SESSIONS: ${sessionSources.length}`,
    `REPOS: ${repos.length}`,
    `COMMITS: ${commits.length}`
  ].join("\n");

  const contextText = redactSecrets(
    [
      header,
      "",
      "## WHAT ACTUALLY HAPPENED (session transcripts)",
      sessionTextBlocks.join("\n\n---\n\n") || "(no sessions)",
      "",
      "## GITHUB COMMITS IN WINDOW",
      commitTextBlocks.join("\n\n---\n\n") || "(no commits)"
    ].join("\n")
  ).slice(0, maxChars);

  return {
    contextText,
    sessions: sessionSources,
    sessionTranscripts: transcripts,
    repos,
    commits,
    window: { since: sinceMs, sinceIso: new Date(sinceMs).toISOString() },
    warnings,
    hasContent: contentChars >= 200 || commits.length > 0
  };
}

export function recentPublishedPosts(limit = 6): string[] {
  return all<{ commentary: string }>(
    "SELECT commentary FROM post_history ORDER BY published_at DESC LIMIT ?",
    limit
  ).map((row) => row.commentary);
}

export function bestSourceUrl(repos: RepoSource[]): string | null {
  const github = repos.find((repo) => repo.owner && repo.repo);
  if (!github?.owner || !github.repo) return null;
  return `https://github.com/${github.owner}/${github.repo}`;
}

export function parseJsonArray<T>(value: string | null | undefined, fallback: T[]): T[] {
  return safeJsonParse<T[]>(value, fallback);
}
