/**
 * Domain types for the Household Manager — Phase 0 (the Skylight Watcher).
 *
 * Everything the watcher reasons about is normalized into a small, stable shape
 * here so the fragile, reverse-engineered Skylight payloads and the Google
 * Calendar payloads never leak into the core logic. Adapters normalize *into*
 * these types; the pure core (classify / compose / diff / format) only ever
 * touches these.
 */

/** A person the watcher texts and/or reasons about. */
export interface Person {
  id: string;
  name: string;
  /** E.164 phone for iMessage delivery, e.g. "+16145551234". */
  phone: string;
}

/** A child. Kept separate from Person — kids don't get texted. */
export interface Kid {
  id: string;
  name: string;
}

/** Where a normalized event came from. */
export type EventSource = "skylight" | "google";

/**
 * A single normalized calendar item. `start`/`end` are ISO-8601 strings in the
 * household timezone offset (adapters are responsible for producing them).
 */
export interface HouseholdEvent {
  /** Stable id used for NEW-detection across snapshots. */
  id: string;
  source: EventSource;
  title: string;
  /** ISO-8601 start. For all-day events this is the date at local midnight. */
  start: string;
  /** ISO-8601 end, if known. */
  end?: string;
  allDay: boolean;
  /**
   * For google events: whose calendar this came from (person id). Undefined for
   * shared Skylight items.
   */
  owner?: string;
  /** Free-text location, if any. */
  location?: string;
  /** Which household member(s) the event is tagged to, if Skylight says. */
  attendees?: string[];
}

/** Categories of prep a calendar item can imply (the forget-proofing engine). */
export type PrepKind = "gift" | "outfit" | "form" | "supply" | "food" | "other";

/** The result of classifying an event for prep implications. */
export interface PrepImplication {
  kind: PrepKind;
  /** Short imperative describing what needs doing, e.g. "buy a gift". */
  action: string;
  /** Days-before-event on which to nudge. Sorted descending. */
  leadDays: number[];
}

/** An event that has been run through the forget-proofing classifier. */
export interface ClassifiedEvent extends HouseholdEvent {
  prep: PrepImplication | null;
}

/** Who is on point for the daily hand-offs. */
export interface PointOfContact {
  dropoff: Person | null;
  pickup: Person | null;
  /** Set when the day has a coverage gap the humans must resolve. */
  gap: string | null;
}

/**
 * A composed, ready-to-send message. `lines` is capped by the formatter so it
 * stays scannable on a lock screen. `text` is the joined rendering.
 */
export interface Brief {
  kind: "morning" | "evening" | "forgetproof" | "coverage" | "sitter";
  lines: string[];
  text: string;
}

/**
 * One shift from Lauren's residency schedule (Phase 1). Sourced from an ICS
 * export (Amion/QGenda) or a Claude-parsed JSON file when only a forwarded
 * PDF/email is available. `start`/`end` may be date-only ("YYYY-MM-DD") for
 * all-day entries or floating local timestamps ("YYYY-MM-DDTHH:MM:SS") —
 * hospital-local is household-local for us.
 */
export interface CallShift {
  id: string;
  /** Raw schedule label, e.g. "Call", "Nights", "MICU". */
  label: string;
  start: string;
  end?: string;
  allDay: boolean;
}

/** Coverage analysis for one future day (the Phase 1 conflict engine). */
export interface DayCoverage {
  dayKey: string;
  /** Adults unavailable that day, with the human-readable reason. */
  out: { personId: string; name: string; reason: string }[];
  /** Adults with no known all-day commitment. */
  available: Person[];
  /** Skylight events that day — context for what the on-point adult must cover. */
  kidEvents: HouseholdEvent[];
  /** True when no adult is available: someone must be lined up. */
  conflict: boolean;
}
