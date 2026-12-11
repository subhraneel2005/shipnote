import { jsonError, jsonOk } from "@/lib/api";
import { cachedRepoInfo, getRepoInfo } from "@/lib/github";
import { getSessionSelection, listSessions } from "@/lib/opencode/sessions";
import type { RepoInfo } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const search = url.searchParams.get("search") || "";
    const limit = Math.min(
      1000,
      Math.max(10, Number(url.searchParams.get("limit") || 250))
    );

    const sessions = listSessions({ search, limit });

    // Resolve repo metadata for the projects on screen (cached after the first read).
    const uniqueDirs = [
      ...new Set(sessions.map((session) => session.worktree || session.directory))
    ]
      .filter(Boolean)
      .slice(0, 40);

    const repoCache = new Map<string, RepoInfo | null>();
    let cursor = 0;
    const worker = async () => {
      while (cursor < uniqueDirs.length) {
        const dir = uniqueDirs[cursor];
        cursor += 1;
        let info = cachedRepoInfo(dir);
        if (!info) {
          try {
            info = await getRepoInfo(dir);
          } catch {
            info = null;
          }
        }
        repoCache.set(dir, info);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);

    for (const session of sessions) {
      const key = session.worktree || session.directory;
      session.repo = repoCache.get(key) || null;
    }

    return jsonOk({
      sessions,
      selected: getSessionSelection()
    });
  } catch (error) {
    return jsonError(error);
  }
}
