import { describe, it, expect } from "vitest";
import { dayKey, eventDayKey, daysBetweenKeys, compactTime, weekdayShort, monthDay } from "./time.ts";

const TZ = "America/New_York";

describe("time helpers", () => {
  it("dayKey reports the local calendar day", () => {
    // 11pm ET on the 19th is still the 19th locally...
    expect(dayKey(new Date("2026-07-19T23:00:00-04:00"), TZ)).toBe("2026-07-19");
    // ...but 1am UTC on the 20th is 9pm ET on the 19th.
    expect(dayKey(new Date("2026-07-20T01:00:00Z"), TZ)).toBe("2026-07-19");
  });

  it("eventDayKey handles offset timestamps", () => {
    expect(eventDayKey("2026-07-20T00:30:00-04:00", TZ)).toBe("2026-07-20");
  });

  it("eventDayKey keeps date-only starts on their own day (Google all-day shape)", () => {
    // Naive Date parsing would treat this as UTC midnight = 8 PM the previous
    // day in New York, shifting the event a day early.
    expect(eventDayKey("2026-07-19", TZ)).toBe("2026-07-19");
  });

  it("daysBetweenKeys is DST-proof integer day math", () => {
    expect(daysBetweenKeys("2026-07-19", "2026-07-22")).toBe(3);
    expect(daysBetweenKeys("2026-07-22", "2026-07-19")).toBe(-3);
    // Spans the Nov 2026 DST fall-back.
    expect(daysBetweenKeys("2026-11-01", "2026-11-02")).toBe(1);
  });

  it("compactTime drops :00 and lowercases the meridiem", () => {
    expect(compactTime("2026-07-19T08:00:00-04:00", TZ)).toBe("8a");
    expect(compactTime("2026-07-19T17:30:00-04:00", TZ)).toBe("5:30p");
  });

  it("weekdayShort maps a day key to a weekday", () => {
    expect(weekdayShort("2026-07-19", TZ)).toBe("Sun");
  });

  it("monthDay renders an explicit short date", () => {
    expect(monthDay("2026-07-30", TZ)).toBe("Jul 30");
  });
});
