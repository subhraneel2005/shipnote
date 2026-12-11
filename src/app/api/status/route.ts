import { jsonError, jsonOk } from "@/lib/api";
import {
  draftStats,
  latestPendingDraft,
  publicDraft
} from "@/lib/drafting";
import { getGhLogin, ghAvailable } from "@/lib/github";
import { connectionStatus, linkedInConfigured } from "@/lib/linkedin/oauth";
import { listModels } from "@/lib/opencode/ai";
import {
  getSessionSelection,
  listSessions,
  opencodeAvailable
} from "@/lib/opencode/sessions";
import { nextScheduledRun } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = getSettings();
    const connection = connectionStatus();
    const stats = draftStats();
    const pending = latestPendingDraft();
    const selected = getSessionSelection();

    let sessionCount = 0;
    let sessionsError: string | null = null;
    try {
      sessionCount = listSessions({ limit: 500 }).length;
    } catch (error) {
      sessionsError = error instanceof Error ? error.message : String(error);
    }

    const [gh, ghLogin, models, opencode] = await Promise.all([
      ghAvailable(),
      getGhLogin(),
      listModels(),
      opencodeAvailable()
    ]);

    return jsonOk({
      configured: linkedInConfigured(),
      connected: connection.connected,
      connection,
      settings,
      stats,
      pendingDraft: pending ? publicDraft(pending) : null,
      selectedSessions: selected,
      sessionCount,
      sessionsError,
      deps: { gh, ghLogin, models, opencode },
      nextRun: nextScheduledRun(settings),
      redirectUri:
        process.env.LINKEDIN_REDIRECT_URI ||
        `${process.env.APP_BASE_URL || "http://localhost:3210"}/api/linkedin/callback`,
      scopes:
        process.env.LINKEDIN_SCOPES || "openid profile w_member_social",
      serverTime: Date.now()
    });
  } catch (error) {
    return jsonError(error);
  }
}
