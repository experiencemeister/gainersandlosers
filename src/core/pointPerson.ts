import type { HouseholdConfig } from "../config.ts";
import { personById } from "../config.ts";
import type { HouseholdEvent, Person, PointOfContact } from "../types.ts";
import { eventDayKey } from "./time.ts";

/**
 * Who's on point for today's drop-off and pickup.
 *
 * Phase 0 is intentionally a heuristic, not the Phase 1 coverage-conflict
 * engine. Thomas is the default (he runs most mornings). We only override /
 * flag when an adult's own Google Calendar says they're unavailable all day —
 * travel, a conference, or an all-day "on call" block (a cheap early proxy for
 * Lauren's residency schedule until the real Amion/QGenda feed lands in
 * Phase 1). If nobody is available, we surface a gap rather than guessing.
 */

const UNAVAILABLE_KEYWORDS = [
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

function isUnavailableAllDay(person: Person, dayEvents: HouseholdEvent[], tz: string, todayKey: string): boolean {
  return dayEvents.some((e) => {
    if (e.owner !== person.id) return false;
    if (!e.allDay) return false;
    if (eventDayKey(e.start, tz) !== todayKey) return false;
    const t = e.title.toLowerCase();
    return UNAVAILABLE_KEYWORDS.some((k) => t.includes(k));
  });
}

export function resolvePointOfContact(
  config: HouseholdConfig,
  todayKey: string,
  googleEvents: HouseholdEvent[],
): PointOfContact {
  const primary = personById(config, config.defaultPointPersonId) ?? config.adults[0];
  const other = config.adults.find((p) => p.id !== primary.id) ?? null;

  const primaryOut = isUnavailableAllDay(primary, googleEvents, config.timezone, todayKey);
  const otherOut = other ? isUnavailableAllDay(other, googleEvents, config.timezone, todayKey) : true;

  let onPoint: Person | null;
  let gap: string | null = null;

  if (!primaryOut) {
    onPoint = primary;
  } else if (other && !otherOut) {
    onPoint = other;
  } else {
    onPoint = null;
    gap = "No adult on point — both calendars show all-day commitments. Line up backup.";
  }

  return { dropoff: onPoint, pickup: onPoint, gap };
}
