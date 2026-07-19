import type { HouseholdEvent, PrepImplication, PrepKind, ClassifiedEvent } from "../types.ts";

/**
 * Forget-proofing classifier (build brief, Cron job C).
 *
 * A calendar item often implies off-calendar prep: a birthday party needs a
 * gift, spirit day needs an outfit, a permission slip needs signing. Phase 0
 * uses a simple keyword heuristic — deliberately conservative, easy to audit,
 * and easy for Claude to override later (the classifier is pluggable via
 * `classifyEvents(events, classifier?)`).
 *
 * Ordering matters: the first matching rule wins, so more specific / higher
 * stakes rules come first.
 */

interface Rule {
  kind: PrepKind;
  action: string;
  leadDays: number[];
  /** Lowercased substrings; any hit matches. */
  keywords: string[];
}

// T-minus-3 and T-minus-1 nudges per the brief. Forms get an extra T-7 because
// paperwork tends to need a signature *and* a return trip.
const RULES: Rule[] = [
  {
    kind: "gift",
    action: "buy a gift",
    leadDays: [3, 1],
    keywords: ["birthday", "bday", "b-day", "party", "baby shower", "wedding"],
  },
  {
    kind: "outfit",
    action: "lay out an outfit",
    leadDays: [3, 1],
    keywords: [
      "spirit day",
      "spirit week",
      "dress up",
      "dress-up",
      "pajama",
      "pj day",
      "crazy hair",
      "crazy sock",
      "twin day",
      "costume",
      "picture day",
      "wacky",
      "color day",
      "theme day",
      "jersey day",
    ],
  },
  {
    // Before `form`: "Library books due" would otherwise hit the "due" keyword
    // and be told to sign a form.
    kind: "supply",
    action: "round up the library books",
    leadDays: [3, 1],
    keywords: ["library book", "library day", "return book"],
  },
  {
    kind: "form",
    action: "sign & return the form",
    leadDays: [7, 3, 1],
    keywords: [
      "form",
      "permission slip",
      "permission",
      "sign",
      "signature",
      "rsvp",
      "due",
      "deadline",
      "order form",
      "waiver",
      "consent",
      "registration",
      "register by",
      "turn in",
    ],
  },
  {
    kind: "food",
    action: "handle the food",
    leadDays: [3, 1],
    keywords: [
      "snack day",
      "bring a snack",
      "bring snack",
      "class party",
      "potluck",
      "bake sale",
      "treat",
      "lunch order",
    ],
  },
  {
    kind: "supply",
    action: "pack what's needed",
    leadDays: [3, 1],
    keywords: [
      "bring",
      "show and tell",
      "show-and-tell",
      "field trip",
      "supplies",
      "wear",
      "library book",
      "return book",
      "instrument",
      "cleats",
      "uniform",
    ],
  },
];

/** Classify a single event. Returns null when no prep is implied. */
export function classifyPrep(event: HouseholdEvent): PrepImplication | null {
  const hay = event.title.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((k) => hay.includes(k))) {
      return { kind: rule.kind, action: rule.action, leadDays: [...rule.leadDays] };
    }
  }
  return null;
}

/** A pluggable classifier signature — swap the keyword heuristic for Claude later. */
export type PrepClassifier = (event: HouseholdEvent) => PrepImplication | null;

export function classifyEvents(
  events: HouseholdEvent[],
  classifier: PrepClassifier = classifyPrep,
): ClassifiedEvent[] {
  return events.map((e) => ({ ...e, prep: classifier(e) }));
}

/** Exposed for tests / tuning. */
export const _rules = RULES;
