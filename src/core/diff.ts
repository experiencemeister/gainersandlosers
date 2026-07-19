import type { HouseholdEvent } from "../types.ts";

/**
 * NEW-detection for the evening look-ahead (Cron job B): anything added to
 * Skylight *today* that we hadn't seen before gets an explicit "NEW:" callout.
 * Pure set difference against the ids we've persisted so far.
 */
export function detectNewEvents(
  events: HouseholdEvent[],
  knownIds: ReadonlySet<string>,
): HouseholdEvent[] {
  return events.filter((e) => !knownIds.has(e.id));
}
