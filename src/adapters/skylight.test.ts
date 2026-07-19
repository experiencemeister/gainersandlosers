import { describe, it, expect } from "vitest";
import { normalizeSkylightEvent, normalizeSkylightList, SkylightClient } from "./skylight.ts";

describe("normalizeSkylightEvent (defensive)", () => {
  it("reads the JSON:API {id, attributes} shape", () => {
    const e = normalizeSkylightEvent({
      id: 42,
      attributes: { summary: "Soccer", starts_at: "2026-07-19T17:30:00-04:00", all_day: false },
    });
    expect(e).toMatchObject({ id: "sky:42", title: "Soccer", source: "skylight", allDay: false });
  });

  it("reads a flat shape with alternate field names", () => {
    const e = normalizeSkylightEvent({ uuid: "abc", title: "Dance", start_time: "2026-07-19T15:00:00-04:00" });
    expect(e?.id).toBe("sky:abc");
    expect(e?.title).toBe("Dance");
  });

  it("returns null when id or start is missing (never throws)", () => {
    expect(normalizeSkylightEvent({ attributes: { summary: "no start" } })).toBeNull();
    expect(normalizeSkylightEvent({ id: 1 })).toBeNull();
    expect(normalizeSkylightEvent(null)).toBeNull();
    expect(normalizeSkylightEvent("garbage")).toBeNull();
  });

  it("normalizes attendees from ids, strings, or objects", () => {
    const e = normalizeSkylightEvent({
      id: 1,
      starts_at: "2026-07-19T09:00:00-04:00",
      summary: "Camp",
      attendees: ["kid1", { id: "kid2" }, { name: "Kid Three" }],
    });
    expect(e?.attendees).toEqual(["kid1", "kid2", "Kid Three"]);
  });

  it("detects all-day flags in several spellings", () => {
    expect(normalizeSkylightEvent({ id: 1, start: "2026-07-19", is_all_day: true })?.allDay).toBe(true);
    expect(normalizeSkylightEvent({ id: 2, start: "2026-07-19", allDay: "true" })?.allDay).toBe(true);
  });
});

describe("normalizeSkylightList (unwrapping)", () => {
  it("handles bare arrays and {data|events|items} envelopes", () => {
    const item = { id: 1, summary: "X", starts_at: "2026-07-19T09:00:00-04:00" };
    expect(normalizeSkylightList([item])).toHaveLength(1);
    expect(normalizeSkylightList({ data: [item] })).toHaveLength(1);
    expect(normalizeSkylightList({ events: [item, item] })).toHaveLength(2);
    expect(normalizeSkylightList({ junk: true })).toHaveLength(0);
  });

  it("drops unusable items but keeps the good ones", () => {
    const good = { id: 1, summary: "X", starts_at: "2026-07-19T09:00:00-04:00" };
    const bad = { summary: "no id or start" };
    expect(normalizeSkylightList([good, bad])).toHaveLength(1);
  });
});

describe("SkylightClient", () => {
  it("degrades to an empty list when the tool call throws", async () => {
    const client = new SkylightClient(async () => {
      throw new Error("Skylight API changed again");
    }, "frame-1");
    await expect(client.getEvents("a", "b")).resolves.toEqual([]);
  });

  it("passes the frame id through and normalizes the result", async () => {
    let sawArgs: Record<string, unknown> = {};
    const client = new SkylightClient(async (_tool, args) => {
      sawArgs = args;
      return { data: [{ id: 7, summary: "Y", starts_at: "2026-07-19T09:00:00-04:00" }] };
    }, "frame-1");
    const events = await client.getEvents("2026-07-19", "2026-07-20");
    expect(sawArgs.frame_id).toBe("frame-1");
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe("sky:7");
  });
});
