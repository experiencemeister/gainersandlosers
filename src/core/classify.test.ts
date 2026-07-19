import { describe, it, expect } from "vitest";
import { classifyPrep, classifyEvents } from "./classify.ts";
import type { HouseholdEvent } from "../types.ts";

function ev(title: string): HouseholdEvent {
  return { id: "x", source: "skylight", title, start: "2026-07-20T14:00:00-04:00", allDay: false };
}

describe("classifyPrep", () => {
  it("flags birthday parties as gift prep with T-3/T-1 leads", () => {
    const p = classifyPrep(ev("Mia's birthday party"));
    expect(p?.kind).toBe("gift");
    expect(p?.leadDays).toEqual([3, 1]);
  });

  it("flags spirit/dress-up days as outfit prep", () => {
    expect(classifyPrep(ev("Spirit Day: crazy hair"))?.kind).toBe("outfit");
    expect(classifyPrep(ev("Pajama Day"))?.kind).toBe("outfit");
    expect(classifyPrep(ev("Picture Day"))?.kind).toBe("outfit");
  });

  it("flags forms with an extra T-7 lead (sign + return round-trip)", () => {
    const p = classifyPrep(ev("Field trip permission form due"));
    expect(p?.kind).toBe("form");
    expect(p?.leadDays).toEqual([7, 3, 1]);
  });

  it("flags snack/food obligations", () => {
    expect(classifyPrep(ev("Snack day for class"))?.kind).toBe("food");
  });

  it("routes library books to supply, not the form rule's 'due' keyword", () => {
    const p = classifyPrep(ev("Library books due — return"));
    expect(p?.kind).toBe("supply");
    expect(p?.action).toMatch(/library/);
  });

  it("is case-insensitive", () => {
    expect(classifyPrep(ev("BIRTHDAY BASH"))?.kind).toBe("gift");
  });

  it("returns null when no prep is implied", () => {
    expect(classifyPrep(ev("Soccer practice"))).toBeNull();
    expect(classifyPrep(ev("Camp drop-off"))).toBeNull();
  });

  it("classifyEvents attaches prep to each event", () => {
    const out = classifyEvents([ev("Birthday party"), ev("Soccer practice")]);
    expect(out[0].prep?.kind).toBe("gift");
    expect(out[1].prep).toBeNull();
  });
});
