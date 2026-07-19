import { describe, it, expect } from "vitest";
import {
  composeMorningBrief,
  composeEveningLookahead,
  buildNudges,
  composeForgetProof,
} from "./compose.ts";
import { classifyEvents } from "./classify.ts";
import { MAX_BRIEF_LINES } from "./format.ts";
import type { HouseholdEvent, Person, PointOfContact } from "../types.ts";

const TZ = "America/New_York";
const NOW = new Date("2026-07-19T06:00:00-04:00");
const thomas: Person = { id: "thomas", name: "Thomas", phone: "+1" };
const lauren: Person = { id: "lauren", name: "Lauren", phone: "+2" };
const nameOf = (id: string) => ({ thomas: "Thomas", lauren: "Lauren", kid1: "Ava" })[id];

function sky(id: string, title: string, start: string, extra: Partial<HouseholdEvent> = {}): HouseholdEvent {
  return { id, source: "skylight", title, start, allDay: false, ...extra };
}

describe("composeMorningBrief", () => {
  const poc: PointOfContact = { dropoff: thomas, pickup: thomas, gap: null };
  const brief = composeMorningBrief({
    now: NOW,
    tz: TZ,
    adults: [thomas, lauren],
    skylightToday: [
      sky("a", "Soccer practice", "2026-07-19T17:30:00-04:00", { attendees: ["kid1"] }),
      sky("d", "Dinner: tacos", "2026-07-19T18:30:00-04:00"),
    ],
    googleToday: [
      { id: "g1", source: "google", title: "Investor call", start: "2026-07-19T09:00:00-04:00", allDay: false, owner: "thomas" },
    ],
    poc,
    nameOf,
  });

  it("stays within the lock-screen line budget", () => {
    expect(brief.lines.length).toBeLessThanOrEqual(MAX_BRIEF_LINES);
  });

  it("surfaces the on-point person and the dinner plan", () => {
    expect(brief.text).toMatch(/On point: Thomas/);
    expect(brief.text).toMatch(/tacos/);
  });

  it("resolves a kid attendee to a name", () => {
    expect(brief.text).toMatch(/Soccer practice \(Ava\)/);
  });

  it("shows 'clear' for an adult with no events", () => {
    expect(brief.text).toMatch(/Lauren: clear/);
  });

  it("renders a coverage gap as a warning line instead of a name", () => {
    const gap: PointOfContact = { dropoff: null, pickup: null, gap: "No adult on point — line up backup." };
    const b = composeMorningBrief({
      now: NOW, tz: TZ, adults: [thomas, lauren], skylightToday: [], googleToday: [], poc: gap, nameOf,
    });
    expect(b.text).toMatch(/⚠️/);
    expect(b.text).not.toMatch(/On point:/);
  });
});

describe("composeEveningLookahead", () => {
  it("groups by day and calls out NEW additions", () => {
    const upcoming = [
      sky("p", "Mia's party", "2026-07-22T14:00:00-04:00"),
      sky("l", "Library due", "2026-07-20T09:00:00-04:00"),
    ];
    const brief = composeEveningLookahead({
      now: NOW, tz: TZ, upcoming, newEvents: [upcoming[0]], nameOf,
    });
    expect(brief.text).toMatch(/🌙 Next 72h/);
    expect(brief.text).toMatch(/🆕 NEW: Mia's party \(Wed\)/);
    // Earlier day should be listed before the later day.
    expect(brief.text.indexOf("Library due")).toBeLessThan(brief.text.indexOf("Mia's party"));
  });

  it("labels far-out NEW events with an explicit date, not a bare weekday", () => {
    const far = sky("f", "Dentist", "2026-07-31T10:00:00-04:00"); // 12 days out
    const brief = composeEveningLookahead({ now: NOW, tz: TZ, upcoming: [], newEvents: [far], nameOf });
    expect(brief.text).toMatch(/🆕 NEW: Dentist \(Jul 31\)/);
  });

  it("says so when nothing is upcoming", () => {
    const brief = composeEveningLookahead({ now: NOW, tz: TZ, upcoming: [], newEvents: [], nameOf });
    expect(brief.text).toMatch(/Nothing on the Skylight/);
  });
});

describe("buildNudges + composeForgetProof", () => {
  const events = classifyEvents([
    sky("party", "Birthday party", "2026-07-22T14:00:00-04:00"), // T-3 gift
    sky("spirit", "Spirit day", "2026-07-20T09:00:00-04:00"), // T-1 outfit
    sky("far", "Birthday party far off", "2026-07-30T14:00:00-04:00"), // out of window
    sky("plain", "Soccer practice", "2026-07-20T09:00:00-04:00"), // no prep
  ]);

  it("selects only events whose lead-day matches today", () => {
    const nudges = buildNudges(events, NOW, TZ);
    const ids = nudges.map((n) => n.eventId);
    expect(ids).toContain("party");
    expect(ids).toContain("spirit");
    expect(ids).not.toContain("far");
    expect(ids).not.toContain("plain");
  });

  it("orders the most urgent nudge first", () => {
    const nudges = buildNudges(events, NOW, TZ);
    expect(nudges[0].tMinus).toBeLessThanOrEqual(nudges[1].tMinus);
  });

  it("composes nothing on a quiet day", () => {
    expect(composeForgetProof([])).toBeNull();
  });
});
