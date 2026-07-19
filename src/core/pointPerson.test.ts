import { describe, it, expect } from "vitest";
import { resolvePointOfContact } from "./pointPerson.ts";
import type { HouseholdConfig } from "../config.ts";
import type { HouseholdEvent } from "../types.ts";

const config: HouseholdConfig = {
  timezone: "America/New_York",
  adults: [
    { id: "thomas", name: "Thomas", phone: "+1" },
    { id: "lauren", name: "Lauren", phone: "+2" },
  ],
  kids: [],
  defaultPointPersonId: "thomas",
  skylight: { email: "", password: "", frameId: "" },
  coverage: { schedulePath: "/nope/none.ics", shiftOwnerId: "lauren", horizonDays: 21 },
};

const TODAY = "2026-07-19";

function allDayEvent(owner: string, title: string): HouseholdEvent {
  return { id: owner + title, source: "google", title, start: TODAY + "T00:00:00-04:00", allDay: true, owner };
}

describe("resolvePointOfContact", () => {
  it("defaults to Thomas when he is available", () => {
    const poc = resolvePointOfContact(config, TODAY, []);
    expect(poc.dropoff?.id).toBe("thomas");
    expect(poc.gap).toBeNull();
  });

  it("hands off to Lauren when Thomas is out of town all day", () => {
    const poc = resolvePointOfContact(config, TODAY, [allDayEvent("thomas", "Travel to Chicago")]);
    expect(poc.dropoff?.id).toBe("lauren");
    expect(poc.gap).toBeNull();
  });

  it("flags a coverage gap when both adults are unavailable", () => {
    const poc = resolvePointOfContact(config, TODAY, [
      allDayEvent("thomas", "Out of town — conference"),
      allDayEvent("lauren", "On call — nights"),
    ]);
    expect(poc.dropoff).toBeNull();
    expect(poc.gap).toMatch(/No adult on point/);
  });

  it("ignores timed events (only all-day blocks signal unavailability)", () => {
    const timed: HouseholdEvent = {
      id: "t",
      source: "google",
      title: "Travel logistics call",
      start: TODAY + "T10:00:00-04:00",
      allDay: false,
      owner: "thomas",
    };
    expect(resolvePointOfContact(config, TODAY, [timed]).dropoff?.id).toBe("thomas");
  });
});
