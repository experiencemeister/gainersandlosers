import type { CallShift, DayCoverage, HouseholdEvent, Person } from "../types.ts";
import { addDays, dayKey, daysBetweenKeys, eventDayKey } from "./time.ts";

/**
 * Coverage-conflict engine (Phase 1).
 *
 * Cross-references Lauren's call shifts × each adult's all-day calendar
 * commitments × kid events, over a 2–3 week horizon, and flags any day where
 * NO adult is on point — weeks ahead, not the night before.
 *
 * Deliberately conservative: a day counts as "out" for Lauren on every day a
 * shift touches (a 24h call ending 7 AM Tuesday still writes off Tuesday —
 * post-call is not reliable childcare). False positives cost a glance at a
 * text; false negatives cost a scramble for a sitter at 9 PM.
 */

/** All-day calendar titles that mean "this adult can't cover the kids". */
export const UNAVAILABLE_KEYWORDS = [
  "travel",
  "out of town",
  "flight",
  "flying",
  "conference",
  "ooo",
  "out of office",
  "away",
  "vacation",
  "on call",
  "on-call",
  "nights",
  "post-call",
  "night shift",
];

/**
 * Why `person` is unavailable on `dayKeyStr` according to their own calendar,
 * or null if nothing marks them out. Only all-day events count — a timed
 * meeting doesn't write off a whole day.
 */
export function unavailableReason(
  person: Person,
  events: HouseholdEvent[],
  tz: string,
  dayKeyStr: string,
): string | null {
  for (const e of events) {
    if (e.owner !== person.id || !e.allDay) continue;
    if (eventDayKey(e.start, tz) !== dayKeyStr) continue;
    const t = e.title.toLowerCase();
    if (UNAVAILABLE_KEYWORDS.some((k) => t.includes(k))) return e.title;
  }
  return null;
}

/**
 * Expand call shifts into a per-day map: dayKey → shift label. Every local day
 * a shift touches is marked. DTEND is exclusive for date-only shifts (RFC 5545)
 * but inclusive for timed ones (a shift ending 07:00 Tuesday touches Tuesday).
 */
/** Day key `days` after a "YYYY-MM-DD" key (UTC-noon-anchored, DST-proof). */
function addDayKey(key: string, days: number): string {
  return new Date(Date.parse(key + "T12:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}

export function shiftUnavailability(shifts: CallShift[], tz: string): Map<string, string> {
  const days = new Map<string, string>();
  for (const shift of shifts) {
    const startKey = eventDayKey(shift.start, tz);
    const endKey = shift.end ? eventDayKey(shift.end, tz) : startKey;
    let span = Math.max(0, daysBetweenKeys(startKey, endKey));
    // Date-only DTEND names the day *after* the last day (RFC 5545 exclusive).
    if (shift.end && shift.allDay && span > 0) span -= 1;
    for (let i = 0; i <= span; i++) {
      const k = addDayKey(startKey, i);
      if (!days.has(k)) days.set(k, shift.label);
    }
  }
  return days;
}

export interface CoverageInput {
  now: Date;
  tz: string;
  /** How many days ahead to scan (default 21 — "2–3 weeks ahead"). */
  horizonDays: number;
  adults: Person[];
  /** Whose schedule the shifts belong to (person id, i.e. "lauren"). */
  shiftOwnerId: string;
  shifts: CallShift[];
  /** All adults' Google events across the horizon (owner-tagged). */
  googleEvents: HouseholdEvent[];
  /** Skylight events across the horizon — the kid stuff needing an adult. */
  skylightEvents: HouseholdEvent[];
}

/** Analyze each day in the horizon. Returns one DayCoverage per day, in order. */
export function analyzeCoverage(input: CoverageInput): DayCoverage[] {
  const { now, tz, horizonDays, adults, shiftOwnerId, shifts, googleEvents, skylightEvents } = input;
  const shiftDays = shiftUnavailability(shifts, tz);

  const results: DayCoverage[] = [];
  for (let d = 1; d <= horizonDays; d++) {
    const k = dayKey(addDays(now, d), tz);
    const out: DayCoverage["out"] = [];

    for (const adult of adults) {
      const calendarReason = unavailableReason(adult, googleEvents, tz, k);
      const shiftReason = adult.id === shiftOwnerId ? shiftDays.get(k) : undefined;
      const reason = calendarReason ?? shiftReason;
      if (reason) out.push({ personId: adult.id, name: adult.name, reason });
    }

    const outIds = new Set(out.map((o) => o.personId));
    const available = adults.filter((a) => !outIds.has(a.id));
    const kidEvents = skylightEvents.filter((e) => eventDayKey(e.start, tz) === k);

    results.push({ dayKey: k, out, available, kidEvents, conflict: available.length === 0 });
  }
  return results;
}

/** Just the conflict days — what the weekly scan reports and drafts sitters for. */
export function findConflicts(input: CoverageInput): DayCoverage[] {
  return analyzeCoverage(input).filter((c) => c.conflict);
}
