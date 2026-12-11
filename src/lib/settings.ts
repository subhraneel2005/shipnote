import { all, run } from "@/lib/db";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/types";
import { toJson } from "@/lib/util";

export function getSettings(): AppSettings {
  const rows = all<{ key: string; value: string }>("SELECT key, value FROM settings");
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const out: AppSettings = { ...DEFAULT_SETTINGS };

  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
    const raw = map.get(key);
    if (raw === undefined) continue;
    try {
      (out as unknown as Record<string, unknown>)[key] = JSON.parse(raw);
    } catch {
      (out as unknown as Record<string, unknown>)[key] = raw;
    }
  }

  if (process.env.LINKEDIN_VERSION) out.linkedinVersion = process.env.LINKEDIN_VERSION;
  return out;
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    run(
      `INSERT INTO settings(key, value) VALUES(?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      key,
      toJson(value)
    );
  }
  return getSettings();
}

export function getSetting<K extends keyof AppSettings>(key: K): AppSettings[K] {
  return getSettings()[key];
}
