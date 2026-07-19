/**
 * Timezone-aware date helpers. The household runs on one timezone
 * (America/New_York by default) and the watcher only ever cares about *local*
 * calendar days — "is this today", "how many days until", "what does the
 * lock-screen header say". We deliberately reduce everything to a local
 * `YYYY-MM-DD` day key and do integer day math on that, which sidesteps DST.
 */

const dayKeyFmtCache = new Map<string, Intl.DateTimeFormat>();

function fmt(tz: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(options);
  let f = dayKeyFmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, ...options });
    dayKeyFmtCache.set(key, f);
  }
  return f;
}

/** Local calendar day of an instant, as "YYYY-MM-DD". */
export function dayKey(date: Date, tz: string): string {
  const parts = fmt(tz, { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The local day key of an event's start. */
export function eventDayKey(startIso: string, tz: string): string {
  // Date-only starts (Google all-day events, Skylight `date` fields) already
  // ARE the local day. Running them through Date() would parse as UTC midnight
  // — 8 PM the *previous* day in New York — and shift the event a day early.
  const dateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(startIso);
  if (dateOnly) return dateOnly[1];
  return dayKey(new Date(startIso), tz);
}

/** Lock-screen header label, e.g. "Sat Jul 19" (no comma). */
export function dayLabel(date: Date, tz: string): string {
  const parts = fmt(tz, { weekday: "short", month: "short", day: "numeric" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("month")} ${get("day")}`;
}

/** Short weekday for a "YYYY-MM-DD" day key, e.g. "Sun". */
export function weekdayShort(dayKeyStr: string, tz: string): string {
  return fmt(tz, { weekday: "short" }).format(new Date(dayKeyStr + "T12:00:00Z"));
}

/** "Jul 30" label for a "YYYY-MM-DD" day key — used when a weekday alone is ambiguous. */
export function monthDay(dayKeyStr: string, tz: string): string {
  return fmt(tz, { month: "short", day: "numeric" }).format(new Date(dayKeyStr + "T12:00:00Z"));
}

/** Time-of-day label, e.g. "3:30 PM". */
export function timeLabel(startIso: string, tz: string): string {
  return fmt(tz, { hour: "numeric", minute: "2-digit" }).format(new Date(startIso));
}

/** Compact lock-screen time, e.g. "3:30p", "8a". */
export function compactTime(startIso: string, tz: string): string {
  const parts = fmt(tz, { hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(startIso));
  const hour = parts.find((p) => p.type === "hour")?.value ?? "";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const ampm = (parts.find((p) => p.type === "dayPeriod")?.value ?? "").toLowerCase().charAt(0);
  return minute === "00" ? `${hour}${ampm}` : `${hour}:${minute}${ampm}`;
}

/** Whole days from day key `a` to day key `b` (b - a). Negative if b precedes a. */
export function daysBetweenKeys(a: string, b: string): number {
  // Anchor both at UTC noon so DST shifts can never flip the day count.
  const da = Date.parse(a + "T12:00:00Z");
  const db = Date.parse(b + "T12:00:00Z");
  return Math.round((db - da) / 86_400_000);
}

/** A new Date shifted by `days` local days, preserving the instant's clock. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}
