import type { HouseholdConfig } from "../config.ts";
import { personById } from "../config.ts";
import type { HouseholdEvent, Person, PointOfContact } from "../types.ts";
import { unavailableReason } from "./coverage.ts";

/**
 * Who's on point for today's drop-off and pickup.
 *
 * Thomas is the default (he runs most mornings). We only override / flag when
 * an adult is unavailable all day — an all-day travel/on-call block on their
 * own calendar (see `unavailableReason` in coverage.ts, shared with the Phase 1
 * conflict engine), or a call shift from Lauren's ingested schedule (the job
 * layer injects those as synthetic all-day events). If nobody is available, we
 * surface a gap rather than guessing.
 */
export function resolvePointOfContact(
  config: HouseholdConfig,
  todayKey: string,
  googleEvents: HouseholdEvent[],
): PointOfContact {
  const primary = personById(config, config.defaultPointPersonId) ?? config.adults[0];
  const other = config.adults.find((p) => p.id !== primary.id) ?? null;
  const tz = config.timezone;

  const isOut = (p: Person | null) =>
    p === null || unavailableReason(p, googleEvents, tz, todayKey) !== null;

  let onPoint: Person | null;
  let gap: string | null = null;

  if (!isOut(primary)) {
    onPoint = primary;
  } else if (other && !isOut(other)) {
    onPoint = other;
  } else {
    onPoint = null;
    gap = "No adult on point — both calendars show all-day commitments. Line up backup.";
  }

  return { dropoff: onPoint, pickup: onPoint, gap };
}
