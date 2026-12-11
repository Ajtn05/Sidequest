import type { Place } from "./types";

export function today(value?: string) {
  const date = value ? new Date(value) : new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatDate(
  value: string,
  style: "medium" | "long" = "medium",
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  let date: Date;
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return value;
    }
  } else {
    date = new Date(value);
  }
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: style,
      timeZone: "UTC",
    }).format(date);
  } catch {
    return value;
  }
}

export function sortedPlans(places: Place[]) {
  const now = today();
  const group = (date?: string | null) => (!date ? 1 : date < now ? 2 : 0);
  return places
    .filter((place) => place.kind === "plan")
    .sort(
      (a, b) =>
        group(a.occurred_on) - group(b.occurred_on) ||
        (a.occurred_on ?? "").localeCompare(b.occurred_on ?? ""),
    );
}
