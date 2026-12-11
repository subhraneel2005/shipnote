import fs from "node:fs";

/**
 * Daily draft generator.
 *
 * Run manually:  node --import tsx scripts/draft.ts
 * Scheduled:     npm run scheduler:install (launchd, weekdays at your draft time)
 */

if (fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

async function main() {
  const { getSettings } = await import("@/lib/settings");
  const { generateDraft } = await import("@/lib/drafting");

  const settings = getSettings();
  const now = new Date();
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: settings.timezone
  }).format(now);

  if (
    settings.cadence === "weekdays" &&
    (weekday === "Sat" || weekday === "Sun")
  ) {
    console.log(
      `[${now.toISOString()}] Skipping: ${weekday} is outside the weekday cadence.`
    );
    return;
  }

  console.log(
    `[${now.toISOString()}] Generating draft with ${settings.model} (${settings.voice})…`
  );

  const started = Date.now();
  const draft = await generateDraft();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  const preview = draft.commentary.replace(/\s+/g, " ").slice(0, 180);
  console.log(`[${new Date().toISOString()}] Draft ${draft.id} ready in ${seconds}s`);
  console.log(`  angle: ${draft.angle || "(none)"}`);
  console.log(`  media: ${draft.media_kind}`);
  console.log(`  preview: ${preview}…`);
  console.log(
    `  review: ${process.env.APP_BASE_URL || "http://localhost:3210"}/compose/${draft.id}`
  );
}

main().catch((error) => {
  console.error(`[${new Date().toISOString()}] Draft generation failed:`);
  console.error(error);
  process.exit(1);
});
