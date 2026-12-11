export function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function dateTime(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone
  }).format(new Date(ms));
}

export function shortDate(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    day: "numeric",
    timeZone
  }).format(new Date(ms));
}

export function compact(number: number): string {
  return new Intl.NumberFormat("en", { notation: "compact" }).format(number);
}

export function basename(path: string): string {
  return path.split("/").filter(Boolean).pop() || path;
}
