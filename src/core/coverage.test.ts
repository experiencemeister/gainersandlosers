import { describe, it, expect } from "vitest";
import { shiftUnavailability, unavailableReason, analyzeCoverage, findConflicts } from "./coverage.ts";
import { composeCoverageBrief, composeSitterDraft } from "./compose.ts";
import type { CallShift, HouseholdEvent, Person } from "../types.ts";

const TZ = "America/New_York";
const thomas: Person = { id: "thomas", name: "Thomas", phone: "+1" };
const lauren: Person = { id: "lauren", name: "Lauren", phone: "+2" };
// Sunday evening scan clock.
const NOW = new Date("2026-07-19T17:00:00-04:00");

function allDayShift(day: string, label = "Call"): CallShift {
  return { id: day, label, start: day, allDay: true };
}

describe("shiftUnavailability", () => {
  it("marks the single day of an all-day shift (exclusive DTEND)", () => {
    const days = shiftUnavailability(
      [{ id: "s", label: "Call — MICU", start: "2026-07-28", end: "2026-07-29", allDay: true }],
      TZ,
    );
    expect(days.get("2026-07-28")).toBe("Call — MICU");
    expect(days.has("2026-07-29")).toBe(false);
  });

  it("marks every day an overnight timed shift touches (post-call counts as out)", () => {
    const days = shiftUnavailability(
      [{ id: "n", label: "Nights", start: "2026-07-28T17:00:00", end: "2026-07-29T08:00:00", allDay: false }],
      TZ,
    );
    expect(days.get("2026-07-28")).toBe("Nights");
    expect(days.get("2026-07-29")).toBe("Nights");
  });
});

describe("unavailableReason", () => {
  const travel: HouseholdEvent = {
    id: "t", source: "google", title: "Travel — Nashville", start: "2026-07-28", allDay: true, owner: "thomas",
  };

  it("matches an all-day keyword block on the right day and owner", () => {
    expect(unavailableReason(thomas, [travel], TZ, "2026-07-28")).toBe("Travel — Nashville");
    expect(unavailableReason(thomas, [travel], TZ, "2026-07-27")).toBeNull();
    expect(unavailableReason(lauren, [travel], TZ, "2026-07-28")).toBeNull();
  });

  it("ignores timed events and non-keyword all-day events", () => {
    const timed = { ...travel, id: "x", allDay: false, start: "2026-07-28T09:00:00-04:00" };
    const benign = { ...travel, id: "y", title: "Anniversary" };
    expect(unavailableReason(thomas, [timed], TZ, "2026-07-28")).toBeNull();
    expect(unavailableReason(thomas, [benign], TZ, "2026-07-28")).toBeNull();
  });
});

describe("analyzeCoverage / findConflicts", () => {
  const base = {
    now: NOW,
    tz: TZ,
    horizonDays: 21,
    adults: [thomas, lauren],
    shiftOwnerId: "lauren",
  };
  const thomasTravel: HouseholdEvent = {
    id: "trip", source: "google", title: "Travel — Nashville", start: "2026-07-28", allDay: true, owner: "thomas",
  };
  const kidEvent: HouseholdEvent = {
    id: "fair", source: "skylight", title: "Science fair", start: "2026-07-28T18:00:00-04:00", allDay: false,
  };

  it("flags a conflict only when no adult is available, and attaches kid events", () => {
    const conflicts = findConflicts({
      ...base,
      shifts: [allDayShift("2026-07-28"), allDayShift("2026-08-01")],
      googleEvents: [thomasTravel],
      skylightEvents: [kidEvent],
    });
    // Jul 28: both out → conflict. Aug 1: only Lauren out → Thomas covers.
    expect(conflicts.map((c) => c.dayKey)).toEqual(["2026-07-28"]);
    expect(conflicts[0].kidEvents.map((e) => e.id)).toEqual(["fair"]);
    expect(conflicts[0].out.map((o) => o.name).sort()).toEqual(["Lauren", "Thomas"]);
  });

  it("reports availability day by day across the horizon", () => {
    const days = analyzeCoverage({ ...base, shifts: [allDayShift("2026-08-01")], googleEvents: [], skylightEvents: [] });
    expect(days).toHaveLength(21);
    const aug1 = days.find((d) => d.dayKey === "2026-08-01")!;
    expect(aug1.available.map((p) => p.id)).toEqual(["thomas"]);
    expect(aug1.conflict).toBe(false);
  });

  it("ignores shifts beyond the horizon", () => {
    const conflicts = findConflicts({
      ...base,
      horizonDays: 5,
      shifts: [allDayShift("2026-07-28")],
      googleEvents: [thomasTravel],
      skylightEvents: [],
    });
    expect(conflicts).toEqual([]);
  });
});

describe("coverage composition", () => {
  const conflict = {
    dayKey: "2026-07-28",
    out: [
      { personId: "thomas", name: "Thomas", reason: "Travel — Nashville" },
      { personId: "lauren", name: "Lauren", reason: "Call — MICU" },
    ],
    available: [],
    kidEvents: [
      { id: "fair", source: "skylight" as const, title: "Science fair", start: "2026-07-28T18:00:00-04:00", allDay: false, attendees: ["kid2"] },
    ],
    conflict: true,
  };

  it("coverage brief lists conflict days with reasons", () => {
    const brief = composeCoverageBrief([conflict], 21, TZ);
    expect(brief.text).toMatch(/Tue Jul 28: no adult/);
    expect(brief.text).toMatch(/Thomas: Travel/);
    expect(brief.text).toMatch(/Lauren: Call/);
  });

  it("coverage brief sends a clear all-clear when nothing conflicts", () => {
    const brief = composeCoverageBrief([], 21, TZ);
    expect(brief.text).toMatch(/✅/);
  });

  it("sitter draft is a forwardable message with day, reasons, and kid schedule", () => {
    const brief = composeSitterDraft(conflict, TZ, (id) => (id === "kid2" ? "Ben" : undefined), "Grandma");
    expect(brief.text).toMatch(/Hi Grandma!/);
    expect(brief.text).toMatch(/Tue Jul 28/);
    expect(brief.text).toMatch(/6p Science fair \(Ben\)/);
  });
});
