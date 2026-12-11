import type { AppSettings } from "@/lib/types";

interface ZoneParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
}

function partsInZone(date: Date, timeZone: string): ZoneParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short"
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    weekday: map.weekday
  };
}

/** Convert a wall-clock time in a timezone to a UTC timestamp. */
function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const parts = partsInZone(new Date(guess), timeZone);
    const actual = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute
    );
    guess += target - actual;
  }
  return guess;
}

export function nextScheduledRun(
  settings: AppSettings,
  now = Date.now()
): { ms: number; label: string } {
  const [hour, minute] = settings.draftTime.split(":").map(Number);
  const hh = Number.isFinite(hour) ? hour : 9;
  const mm = Number.isFinite(minute) ? minute : 30;
  const today = partsInZone(new Date(now), settings.timezone);

  for (let offset = 0; offset < 14; offset += 1) {
    const base = new Date(
      Date.UTC(today.year, today.month - 1, today.day) + offset * 86_400_000
    );
    const year = base.getUTCFullYear();
    const month = base.getUTCMonth() + 1;
    const day = base.getUTCDate();

    const noon = zonedToUtc(year, month, day, 12, 0, settings.timezone);
    const weekday = partsInZone(new Date(noon), settings.timezone).weekday;
    if (settings.cadence === "weekdays" && (weekday === "Sat" || weekday === "Sun")) {
      continue;
    }

    const ts = zonedToUtc(year, month, day, hh, mm, settings.timezone);
    if (ts > now + 2_000) {
      const label = new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: settings.timezone
      }).format(new Date(ts));
      return { ms: ts, label };
    }
  }

  return { ms: now, label: "not scheduled" };
}
