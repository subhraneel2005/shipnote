import fs from "node:fs";

if (fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

async function main() {
  const { getSettings } = await import("@/lib/settings");
  const { listSessions, opencodeAvailable } = await import(
    "@/lib/opencode/sessions"
  );
  const { listModels } = await import("@/lib/opencode/ai");
  const { getGhLogin, ghAvailable } = await import("@/lib/github");
  const { connectionStatus, linkedInConfigured } = await import(
    "@/lib/linkedin/oauth"
  );
  const { draftStats } = await import("@/lib/drafting");
  const { DB_PATH } = await import("@/lib/paths");

  const settings = getSettings();
  const checks: Array<[string, boolean, string]> = [];

  checks.push([
    "LinkedIn credentials",
    linkedInConfigured(),
    linkedInConfigured() ? "client id + secret present" : "add them to .env.local"
  ]);

  const connection = connectionStatus();
  checks.push([
    "LinkedIn connection",
    connection.connected,
    connection.connected
      ? connection.memberName || connection.memberUrn || "connected"
      : "run the app and click Connect LinkedIn"
  ]);

  checks.push([
    "OpenCode CLI",
    await opencodeAvailable(),
    "needed to read sessions and draft posts"
  ]);

  let sessionCount = 0;
  try {
    sessionCount = listSessions({ limit: 500 }).length;
  } catch {
    sessionCount = 0;
  }
  checks.push([
    "OpenCode sessions",
    sessionCount > 0,
    `${sessionCount} readable sessions`
  ]);

  const models = await listModels(true);
  checks.push([
    "Models",
    models.length > 0,
    `${models.length} available; default is ${settings.model}`
  ]);
  checks.push([
    "Default model",
    models.includes(settings.model),
    models.includes(settings.model) ? settings.model : "change it in Settings"
  ]);

  checks.push(["GitHub CLI", await ghAvailable(), "used for commit context"]);
  const login = await getGhLogin();
  checks.push([
    "GitHub auth",
    Boolean(login),
    login ? `@${login}` : "run `gh auth login`"
  ]);

  const stats = draftStats();

  console.log("\nShipnote smoke check\n--------------------");
  for (const [label, ok, detail] of checks) {
    console.log(`${ok ? "✓" : "✗"} ${label.padEnd(22)} ${detail}`);
  }
  console.log(`\nDatabase: ${DB_PATH}`);
  console.log(
    `Drafts: ${stats.pending} pending, ${stats.counts.published || 0} published`
  );
  console.log(
    `Schedule: ${settings.cadence} at ${settings.draftTime} (${settings.timezone})`
  );
  console.log(`Model: ${settings.model}`);
  console.log("");

  if (checks.some(([, ok]) => !ok)) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
