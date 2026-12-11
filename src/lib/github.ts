import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { get, run } from "@/lib/db";
import type { CommitInfo, RepoInfo } from "@/lib/types";
import { childEnv, resolveBinary } from "@/lib/util";

const execFileAsync = promisify(execFile);

export function ghBin(): string {
  return resolveBinary(
    "GH_BIN",
    ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"],
    "gh"
  );
}

function gitBin(): string {
  return resolveBinary("GIT_BIN", ["/usr/bin/git", "/opt/homebrew/bin/git"], "git");
}

async function runBin(bin: string, args: string[], cwd?: string): Promise<string> {
  const { stdout } = await execFileAsync(bin, args, {
    cwd,
    env: childEnv(),
    timeout: 60_000,
    maxBuffer: 16 * 1024 * 1024
  });
  return stdout;
}

let cachedLogin: string | null = null;

export async function getGhLogin(): Promise<string | null> {
  if (cachedLogin) return cachedLogin;
  try {
    const out = await runBin(ghBin(), ["api", "user", "--jq", ".login"]);
    cachedLogin = out.trim() || null;
    return cachedLogin;
  } catch {
    return null;
  }
}

export function parseGitHubRemote(remote: string | null | undefined): {
  owner: string;
  repo: string;
} | null {
  if (!remote) return null;
  const match = remote.match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2].replace(/\.git$/i, "") };
}

export async function getRepoInfo(dir: string): Promise<RepoInfo | null> {
  let root = dir;
  let remote: string | null = null;

  try {
    const toplevel = (await runBin(gitBin(), ["-C", dir, "rev-parse", "--show-toplevel"])).trim();
    if (toplevel) root = toplevel;
    remote = (await runBin(gitBin(), ["-C", root, "remote", "get-url", "origin"])).trim() || null;
  } catch {
    return null;
  }

  let parsed = parseGitHubRemote(remote);

  if (!parsed) {
    try {
      const out = await runBin(
        ghBin(),
        ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"],
        root
      );
      const [owner, repo] = out.trim().split("/");
      if (owner && repo) parsed = { owner, repo };
    } catch {
      // no remote / not a github repo
    }
  }

  const info: RepoInfo = {
    path: root,
    name: root.split("/").filter(Boolean).pop() || root,
    remote,
    owner: parsed?.owner || null,
    repo: parsed?.repo || null,
    defaultBranch: null
  };

  run(
    `INSERT INTO repo_map(path, name, remote, owner, repo, default_branch, updated_at)
     VALUES(?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(path) DO UPDATE SET
       name = excluded.name,
       remote = excluded.remote,
       owner = excluded.owner,
       repo = excluded.repo,
       updated_at = excluded.updated_at`,
    info.path,
    info.name,
    info.remote,
    info.owner,
    info.repo,
    info.defaultBranch,
    Date.now()
  );

  return info;
}

export function cachedRepoInfo(dir: string): RepoInfo | null {
  const row = get<{
    path: string;
    name: string;
    remote: string | null;
    owner: string | null;
    repo: string | null;
    default_branch: string | null;
  }>("SELECT * FROM repo_map WHERE path = ?", dir);
  if (!row) return null;
  return {
    path: row.path,
    name: row.name,
    remote: row.remote,
    owner: row.owner,
    repo: row.repo,
    defaultBranch: row.default_branch
  };
}

interface GitHubCommit {
  sha: string;
  html_url?: string;
  commit: {
    message: string;
    author?: { name?: string; date?: string };
  };
  author?: { login?: string } | null;
}

export interface CommitQuery {
  dir: string;
  repo?: RepoInfo | null;
  since: number;
  author?: string | null;
  limit?: number;
}

export async function listCommits(query: CommitQuery): Promise<CommitInfo[]> {
  const limit = query.limit ?? 40;
  const sinceIso = new Date(query.since).toISOString();
  const repo = query.repo ?? (await getRepoInfo(query.dir));
  const owner = repo?.owner;
  const name = repo?.repo;

  if (owner && name) {
    try {
      const args = [
        "api",
        `repos/${owner}/${name}/commits?since=${encodeURIComponent(sinceIso)}&per_page=${limit}`
      ];
      if (query.author) {
        args.push("--method", "GET");
      }
      const raw = await runBin(ghBin(), args, query.dir);
      const commits = JSON.parse(raw) as GitHubCommit[];
      const filtered = query.author
        ? commits.filter(
            (c) =>
              c.author?.login?.toLowerCase() === query.author!.toLowerCase() ||
              c.commit.author?.name
                ?.toLowerCase()
                .includes(query.author!.toLowerCase())
          )
        : commits;

      return filtered.map((c) => ({
        sha: c.sha.slice(0, 7),
        message: (c.commit.message || "").split("\n")[0],
        date: c.commit.author?.date || "",
        author: c.commit.author?.name,
        url: c.html_url,
        repo: `${owner}/${name}`
      }));
    } catch {
      // fall through to local git
    }
  }

  // Local fallback (also covers repos with no GitHub remote).
  try {
    const args = [
      "-C",
      repo?.path || query.dir,
      "log",
      `--since=${sinceIso}`,
      "--no-merges",
      `-n`,
      String(limit),
      "--pretty=format:%h%x09%aI%x09%s",
      "--date=iso"
    ];
    if (query.author) args.splice(3, 0, `--author=${query.author}`);
    const out = await runBin(gitBin(), args);
    return out
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [sha, date, ...rest] = line.split("\t");
        return {
          sha,
          date,
          message: rest.join(" "),
          repo: repo?.name
        } satisfies CommitInfo;
      });
  } catch {
    return [];
  }
}

export async function ghAvailable(): Promise<boolean> {
  try {
    await runBin(ghBin(), ["--version"]);
    return true;
  } catch {
    return false;
  }
}
